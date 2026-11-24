# Data model — ISF Startup Jathara 2026

Source of truth: *Application Architecture & Event Operations Specification*
v1.0 (25 Oct 2026). Section references (§) point at that document.

The backend is Supabase (free plan): Postgres with row-level security (RLS),
Supabase Auth, Storage, Realtime, pg_cron and Edge Functions. The schema lives
in [`supabase/migrations`](../supabase/migrations); this document describes
it. API request schemas (zod) live once in `packages/shared/src/schemas`,
response types in `packages/shared/src/types` and state machines in
`packages/shared/src/stateMachines`.

## Conventions

| Topic | Rule |
| --- | --- |
| IDs | Random UUIDs (`gen_random_uuid()`) for every operational row and every account, so IDs cannot be guessed (§13.5). Teams, sessions, announcements, venues and FAQs use text IDs (slugs or client-generated UUIDs). A check-in is keyed by its registration (one row per registration). |
| Time | Every timestamp is `timestamptz` (UTC). The app formats in `Asia/Kolkata` via `src/lib/time.ts` (§15.4). Server-authored times use `now()`. |
| Naming | `snake_case` tables and columns; the app maps rows to camelCase models in each feature repository. |
| Writes | Clients write directly only to: their own device tokens, their inbox read-markers, and (Super Admin only) session and announcement drafts — each validated by CHECK constraints and RLS. Venues, FAQs, event info and AI Help Desk items are written only through the api (`saveVenue`, `saveFaq`, `updateEventInfo`, `saveHelpdeskItem`), which keeps their history and rebuilds the Help Desk pack (docs/helpdesk HDP-06). Everything else goes through the `api` Edge Function (§6.2). Table privileges are revoked for the rest, so even a mistaken policy could not open them. |
| History | Nothing operational is hard-deleted. Reassignments set `status = 'ended'`, `ended_at`, `ended_by`, `end_reason` on the previous row and insert a new one (§6.3, §9.4). |
| Audit | High-impact actions insert into `audit_logs` inside the same transaction as the change (§13.4). |
| Versions | Mutable operational rows carry `version` (int). Callers may send `expectedVersion`; a mismatch fails with `failed-precondition` (conflict policy §7.3, §12.3). |
| Region | Choose the region closest to the event when creating the project (Mumbai, `ap-south-1`). |

## Roles, capabilities and profiles

Roles: `visitor`, `volunteer`, `faculty`, `desk`, `lead`, `super_admin`.

The role, capabilities, account status and team scope live in the caller's
`profiles` row. They are changed **only** by `setUserRole`, `inviteUser`,
`setAccountStatus` and the team operations (Super Admin), never by a client
(the table is not writable by clients at all). Every backend operation and
every RLS policy reads the live row, so a role change or suspension applies to
the very next request — there is no token claim that could go stale.

| Capability | Who can hold it | Grants (§4 "if authorised") |
| --- | --- | --- |
| `assignVisitors` | none | No longer granted: every `desk` account creates and updates visitor–volunteer assignments (owner decision, 24 Nov 2026). Kept so stored profiles stay valid. |
| `approveTasks` | `lead` | Approve/reject submitted tasks of the lead's teams. |

A sign-up trigger on `auth.users` creates every new account as an active
`visitor` (any role in the sign-up metadata is ignored). A suspended account
resolves to no role in the RLS helpers (fail closed), is refused by the `api`
function, and is banned from signing in.

RLS helpers (schema `app`, `security definer`): `active_role()`,
`is_super_admin()`, `is_staff()`, `has_role(r)`, `lead_of(team)`,
`faculty_of(team)`, `member_of(team)`, `supervises(team)`, `in_scope(teams[])`,
`can_read_task(...)`, `can_read_assistance(...)`, `owns_registration(id)`.

## Tables

`R` = who may read (RLS). `W` = how it is written. "api" = the `api` Edge
Function only (database owner connection, explicit permission checks). Scope
helpers are defined in [permissions.md](permissions.md#scope-definitions).

### Identity and organisation

#### `profiles` — private profile (one per `auth.users` row)
| Column | Type | Notes |
| --- | --- | --- |
| `id` | uuid | = `auth.users.id` |
| `display_name`, `email`, `phone` | text | name and phone editable through `updateMyProfile` |
| `role` | text | see above |
| `caps` | text[] | capabilities |
| `account_status` | `active` \| `suspended` | |
| `member_team_ids`, `lead_team_ids`, `faculty_team_ids` | text[] | team scope, maintained by the team operations; RLS uses it |
| `pref_notifications`, `pref_share_contact` | boolean | owner preferences |
| `created_at`, `updated_at` | timestamptz | |

R: owner, `super_admin`. W: api (owners use `updateMyProfile`, queueable offline).

- `devices` — `(user_id, device_id) → { token, platform }`: Expo push tokens. R/W: owner (not business records, so the owner may delete them).
- `inbox` — `{ user_id, outbox_id, type, title, body, entity_type, entity_id, created_at, read_at }`. R: owner. W: the outbox trigger creates; the owner may set only `read_at` (column privilege).

#### `staff_directory` — staff projection
`{ user_id, display_name, role, team_ids, contact_phone, account_status, listed }`, kept in step with `profiles` by a trigger. Accounts moved back to `visitor` are delisted (`listed = false`), never deleted. `contact_phone` is filled only when the staff member opted in (`pref_share_contact`) or holds a role whose contact is operationally required (lead, faculty, desk).
R: own row; any active staff role (listed rows); `super_admin`. W: trigger.

#### `teams`
Slug IDs seeded from §9.2:

| id | Name |
| --- | --- |
| `management` | Management & Coordination |
| `registration` | Registration & Helpdesk |
| `hospitality` | Hospitality & Accommodation |
| `transport` | Transport & Logistics |
| `food` | Food & Facilities |
| `programme` | Programme & Event Operations |
| `media` | Media, Social Media & Design |
| `safety` | Volunteer & Safety |

Columns: `name`, `description`, `status` (`active`/`inactive`), `lead_user_ids[]`, `faculty_coordinator_ids[]`, `member_user_ids[]`, `leads_can_approve_tasks` (informational; approval also requires the `approveTasks` cap).
R: `super_admin`; members, leads and faculty of that team. W: api.

#### `team_memberships`
`{ team_id, user_id, membership_role: member|lead, status: active|ended, started_at, started_by, ended_at, ended_by, end_reason }`.
R: `super_admin`; the user; leads/faculty of `team_id`. W: api.

#### `coordinator_assignments` — faculty supervision (§9.1, §9.4)
One active team-level coordinator per team; replacing them ends the previous
row. Task-level coordinators are recorded with `scope_type = 'task'`.
`{ scope_type: team|task, scope_id, team_id, faculty_user_id, status: active|ended, assigned_at, assigned_by, reason, ended_at, ended_by, end_reason }`.
R: `super_admin`; the faculty member; leads of `team_id`. W: api.

### Registrations and arrival

#### `registrations` — canonical record (§7)
| Column | Type | Notes |
| --- | --- | --- |
| `reference_code` | text, unique | `ISF26-` + 8 random Crockford-base32 chars; shown to visitors, searchable at the desk |
| `source_system`, `source_record_id` | text | **unique together**: one registration per source record (§7.3); mobile uses the owner's uid |
| `source_updated_at` | timestamptz | older payloads are ignored (`stale`) |
| `owner_uid` | uuid | linked app account |
| `full_name`, `full_name_lower`, `organisation` | text | |
| `category`, `source_category` | text | see decisions |
| `status`, `status_source`, `status_reason`, `status_updated_at`, `status_updated_by` | | state machine below; `status_source = 'app'` once the app decided |
| `check_in_status`, `checked_in_at` | | mirror of `checkins` |
| `active_assignment_id`, `active_volunteer_id` | uuid | mirror of the active assignment |
| `scope_team_ids` | text[] | teams of the active volunteer (drives faculty/lead scope) |
| `sync_status` | `synced` \| `conflict` \| `error` | integration state |
| `version`, `created_by`, `created_at`, `updated_at` | | |

R: owner; `desk`; `super_admin`; the active volunteer; leads/faculty whose teams intersect `scope_team_ids`. W: api.

- `registration_contacts` — `{ email, email_lower, phone, arrival jsonb { mode, expectedAt, pickupRequired, pickupPoint, notes }, accommodation_notes, accessibility_needs }`. R: owner, `desk`, `super_admin`.
- `registration_passes` — `{ token, token_hash (unique), active, issued_at }`. The QR shows only the opaque token (32 random bytes, base64url); the desk looks it up by its SHA-256 hash. R: **owner only**. Issued when the registration is first approved.
- `registration_history` — `{ from_status, to_status, actor_uid, actor_role, reason, at }`. R: `desk`, `super_admin`.

#### `checkins` (§8.2)
`{ registration_id (PK), owner_uid, status: checked_in|reversed, method: qr|manual, checked_in_at, checked_in_by, reversed_at, reversed_by, reversal_reason, check_in_count, scope_team_ids }`.
`checkin_events`: append-only `{ type: check_in|duplicate_scan|reversal, actor_uid, method, reason, at }`.
R: owner (own status), `desk`, `super_admin`, leads/faculty in scope (events: desk, admin). W: api — the registration row is locked (`for update`), so concurrent scans of one pass produce one check-in.

#### `assignments` — visitor ↔ volunteer (§6.3)
`{ registration_id, visitor_uid, visitor_name, visitor_contact_phone, volunteer_user_id, volunteer_name, volunteer_contact_phone, volunteer_team_ids, status: active|ended, assigned_at, assigned_by, reason, ended_at, ended_by, end_reason }`.
At most one `active` assignment per registration (enforced in a transaction via `registrations.active_assignment_id`).
R: `super_admin`, `desk`, the visitor, the volunteer (while they still hold a volunteer/lead role), leads/faculty whose teams intersect `volunteer_team_ids`. W: api.

### Work management

#### `tasks` (§9)
| Column | Type | Notes |
| --- | --- | --- |
| `title`, `description` | text | |
| `team_id` | text | |
| `venue_id` / `location_text` | text | |
| `priority` | `low` \| `medium` \| `high` \| `urgent` | |
| `status` | TaskStatus | state machine below |
| `requires_acknowledgement` | boolean | adds the `accepted` step |
| `requires_review` | boolean | `submitted` → approval, otherwise straight to `completed` |
| `start_at`, `due_at` | timestamptz | |
| `responsible_faculty_id`, `responsible_faculty_name` | | required before leaving `draft` |
| `assignee_ids` | uuid[] | mirror of active `task_assignments` |
| `blocked_reason`, `review_note` | text | |
| `submission` | jsonb `{ note, evidencePaths[], submittedAt, submittedBy }` | |
| `overdue_notified_at` | timestamptz | set once by the overdue scan |
| `created_by`, `created_at`, `updated_at`, `completed_at`, `version` | | |

R: `super_admin`; assignees; the responsible faculty; faculty and leads of `team_id`. W: api.
`task_history`: append-only `{ action, previous_status, new_status, actor_uid, actor_role, comment, at }`, same readers.

#### `task_assignments`
`{ task_id, team_id, volunteer_user_id, assigned_by, status: active|ended, assigned_at, ended_at, ended_by, end_reason }`. R: `super_admin`, the volunteer, leads/faculty of `team_id`. W: api.

#### `shifts` and `attendance`
Shift: `{ team_id, title, venue_id, location_text, start_at, end_at, assignee_ids, status: scheduled|cancelled, notes, reminder_sent_at, created_by }`.
Attendance (PK `shift_id, user_id`): `{ team_id, status: checked_in|checked_out|absent, check_in_at, check_out_at, recorded_by, method: self|staff, operation_id, client_recorded_at }`.
R: `super_admin`; assignee / the user; leads and faculty of `team_id`. W: api.

#### `assistance_requests` (§3.1, §3.2, §11)
`{ kind: assistance|incident|staffing, requester_uid, requester_role, requester_name, registration_id, team_id, for_team_id, category, description, priority, status, assigned_volunteer_id, escalated_to_faculty_id, escalation_reason, resolution, operation_id, created_at, updated_at, resolved_at, resolved_by }`.
`assistance_updates`: append-only notes and status changes.
Routing on create: a visitor request goes to their active volunteer (team of that volunteer); without one it goes to `registration` (helpdesk). Staff incidents go to the reporter's team. `staffing` requests go to `management`, with `for_team_id` naming the team that is short of people (it drives the dashboard's staffing indicator).
R: requester; assigned volunteer; `escalated_to_faculty_id`; faculty/leads of `team_id`; `desk` for `team_id = 'registration'`; `super_admin`. W: api.

### Event content (§10.5, §15)

| Table | Visible to non-admins (even signed out) when | W |
| --- | --- | --- |
| `sessions` | `publication_status = 'published'` | api (`publishSession`, `withdrawSession`) |
| `session_drafts` | never | `super_admin` (CHECK-validated, `status` pinned to `draft`) |
| `announcements` | `publication_status = 'published'` and the caller's role (or `visitor`) in `audience_roles` | api (`publishAnnouncement`, `withdrawAnnouncement`) |
| `announcement_drafts` | never | `super_admin` (CHECK-validated) |
| `venues` | `published` | api (`saveVenue`) |
| `faqs` | `published` and the caller's Help Desk audience (or `public`) in `audience` | api (`saveFaq`) |
| `event_info` (`id = 'main'`) | always | api (`updateEventInfo`) |
| `helpdesk_answers` | never (Super Admin only) | api (`saveHelpdeskItem`, `withdrawHelpdeskItem`) |

Session columns: `title`, `description`, `start_at`, `end_at`, `time_confirmed` (false ⇒ app shows "Time TBA"), `venue_id`, `venue_name`, `track`, `is_tentative` (TENTATIVE badge), `publication_status`, `version`, `published_at`, `published_by`. Every publish writes `session_history (session_id, version, action, snapshot jsonb, reason)` (§15.2); announcements likewise into `announcement_history`.

Publishing validates: dates inside 17–20 Dec 2026 (IST), `end_at > start_at`, venue exists and is published, required text present.

### Jury evaluation

| Table | Purpose | Key columns |
| --- | --- | --- |
| `jury_rounds` | an evaluation round (for example "Pitch round 1") | `name`, `description`, `status` (`draft` → `open` ⇄ `closed`), `juror_ids` (the panel), `opened_at`, `closed_at` |
| `jury_criteria` | weighted scoring criteria of a round | `round_id`, `name`, `description`, `max_score` (1–100, default 10), `weight` (%, the round's weights add up to 100 before it opens), `sort_order` |
| `jury_entries` | the startups judged in a round | `round_id`, `name`, `team_names`, `sector`, `summary`, `pitch_order`, `registration_ids` (when added from registrations) |
| `jury_scores` | one juror's evaluation of one startup | `entry_id`, `juror_id` (unique together), `marks` (criterion id → whole-number mark), `comment`, `status` (`draft`, `submitted`, `conflict`), `conflict_reason`, `version` |

A juror's total is Σ (mark ÷ max mark) × weight, out of 100; a startup's
result is the average of its submitted totals from current panel members
(`packages/shared/src/jury.ts`).

### Trusted-service tables

| Table | Purpose |
| --- | --- |
| `audit_logs` | `{ actor_uid, actor_role, action, entity_type, entity_id, result: success\|denied\|error, correlation_id, details jsonb, at }`. Append-only; `super_admin` read; no client writes. |
| `idempotency_keys` | `sha256(uid:op:operationId) → result`. Claimed first inside the operation's transaction, so a concurrent retry waits and then replays the stored result. Purged daily after 7 days (pg_cron). No client access. |
| `notification_outbox` | `{ recipient_uids, type, title, body, entity_type, entity_id, status, sent, failed }`, inserted inside business transactions. A trigger copies each item into the recipients' `inbox` in the same transaction; the `push` Edge Function delivers pending items through Expo. No client access. |
| `integration_jobs` | CSV/API import runs: totals, per-row errors, status. `super_admin` read. |
| `export_jobs` | Export metadata (type, row count, requester, reason). `super_admin` read. |

## State machines

Defined once in `packages/shared/src/stateMachines`; the `api` function rejects
any transition not listed (`failed-precondition`). The app uses the same
tables only to decide which buttons to show.

### Registration (§8.1)

| From | To | Who | Reason required |
| --- | --- | --- | --- |
| `draft` | `submitted` | owner, trusted import | – |
| `submitted` | `under_review`, `approved`, `waitlisted` | super_admin | – |
| `submitted` | `rejected` | super_admin | yes |
| `under_review` | `approved`, `waitlisted` | super_admin | – |
| `under_review` | `rejected` | super_admin | yes |
| `waitlisted` | `approved` | super_admin | – |
| `waitlisted` | `rejected` | super_admin | yes |
| `approved` | `under_review` | super_admin | yes (blocked while checked in) |
| `rejected` | `under_review` | super_admin | yes |
| `submitted`, `under_review`, `waitlisted`, `approved` | `cancelled` | super_admin (reason), owner | admin: yes. Blocked while checked in. |

`cancelled` is terminal. Approval never checks anyone in.

### Check-in (§8.2)

| From | To | Who | Notes |
| --- | --- | --- | --- |
| `not_checked_in` | `checked_in` | desk, super_admin | registration must be `approved` |
| `checked_in` | `checked_in` | desk, super_admin | duplicate scan: **no new record**, returns the existing check-in |
| `checked_in` | `reversed` | super_admin | reason required |
| `reversed` | `checked_in` | desk, super_admin | |

### Task (§9.3)

| Action | From | To | Who | Notes |
| --- | --- | --- | --- | --- |
| `publish` | `draft` | `assigned` | super_admin, lead (own team) | needs ≥1 assignee and a responsible coordinator |
| `acknowledge` | `assigned` | `accepted` | assignee | only if `requiresAcknowledgement` |
| `start` | `assigned` (no ack needed), `accepted` | `in_progress` | assignee | |
| `block` | `in_progress` | `blocked` | assignee | reason required; notifies coordinator + leads |
| `unblock` | `blocked` | `in_progress` | assignee, lead, faculty, super_admin | |
| `submit` | `in_progress` | `submitted` | assignee | `requiresReview`; note required |
| `complete` | `in_progress` | `completed` | assignee | only if `!requiresReview` |
| `approve` | `submitted` | `completed` | responsible faculty, faculty of team, lead with `approveTasks`, super_admin | |
| `request_changes` | `submitted` | `in_progress` | same as approve | reason required |
| `cancel` | any non-terminal | `cancelled` | super_admin, lead (own team) | reason required |

`completed` and `cancelled` are terminal. Assignee and coordinator changes are not status transitions; they are history-preserving reassignments.

### Assistance request

`open → acknowledged → in_progress → resolved`; `open|acknowledged|in_progress → escalated → in_progress|resolved`; requester may `cancel` while `open`.

## Backend operations (`api` Edge Function)

The app calls `POST /functions/v1/api` with `{ name, data }` and the user's
access token. The function verifies the token with Supabase Auth, loads the
caller's live profile (`account_status` must be `active`), validates `data`
with the shared zod schema, runs the change in **one Postgres transaction**
together with its audit row, history rows and notifications, and answers
`{ data }` or `{ error: { code, message, details } }`. Mutations that can be
retried accept an `operationId` (idempotency). The handlers live in
`functions/src` (Node-tested) and are bundled into the Deno function.

| Module | Operation | Caller |
| --- | --- | --- |
| roles | `setUserRole` | super_admin |
| roles | `inviteUser` | super_admin (creates a confirmed account; the person sets a password with *Forgot password*) |
| roles | `setAccountStatus` | super_admin (also bans/unbans sign-in) |
| roles | `updateMyProfile` | owner (permitted fields only) |
| registrations | `createRegistration` | visitor (self), super_admin (manual) |
| registrations | `updateMyRegistration` | owner (permitted fields only) |
| registrations | `linkRegistration` | visitor (reference code + confirmed matching e-mail) |
| registrations | `changeRegistrationStatus` | super_admin (owner may cancel) |
| registrations | `importRegistrationsCsv` | super_admin |
| checkin | `checkIn` | desk, super_admin |
| checkin | `reverseCheckIn` | super_admin |
| checkin | `searchRegistrations` | desk, super_admin (minimised results) |
| assignments | `assignVolunteer` | super_admin, desk (no active assignment yet) |
| assignments | `reassignVolunteer` | same (ends the active assignment, creates a new one, one transaction) |
| assignments | `endAssignment` | same |
| assignments | `createAssistanceRequest` / `updateAssistanceRequest` | per routing above |
| tasks | `createTask` / `updateTask` / `assignTask` | super_admin, lead (own team) |
| tasks | `transitionTask` | per state machine (all actions except review) |
| tasks | `approveTask` | reviewers: `approve` / `request_changes` |
| tasks | `addTaskNote` | anyone who can read the task |
| tasks | `reassignCoordinator` | super_admin |
| tasks | `updateTeam`, `setTeamMembership` | super_admin |
| tasks | `importTeamsCsv` (creates the eight teams and places members, leads and coordinators from a CSV) | super_admin |
| tasks | `upsertShift` | super_admin, lead (own team) |
| tasks | `recordAttendance` | self (own shift), lead/faculty/super_admin (team) |
| content | `publishSession` / `withdrawSession` | super_admin |
| content | `publishAnnouncement` / `withdrawAnnouncement` | super_admin |
| reports | `getDashboardStats` | super_admin |
| reports | `exportReport` | super_admin |

Other server-side pieces:

| Piece | Kind | What it does |
| --- | --- | --- |
| `import-api` | Edge Function (`x-api-key`) | registration import for a future website integration |
| `push` | Edge Function (Database Webhook, `x-push-secret`) | delivers pending outbox items via Expo push; drops tokens Expo reports as gone |
| `on_auth_user_created` | trigger on `auth.users` | creates the visitor profile |
| `notification_outbox_fan_out` | trigger | outbox → inbox, same transaction |
| `app.scan_overdue_tasks()` | pg_cron, every 30 min | notifies coordinator + leads (and Super Admins for high/urgent) once per overdue task |
| `app.remind_upcoming_shifts()` | pg_cron, every 15 min | reminds assignees once, within the hour before a shift |
| `app.purge_expired_idempotency_keys()` | pg_cron, daily | removes idempotency records older than 7 days |

To stay inside the agreed folder layout, team and shift operations live in
`functions/src/tasks/` (workforce operations) and assistance requests in
`functions/src/assignments/` (visitor support).

### Task evidence (Storage)

Photos attached when submitting a task go to the private `evidence` bucket at
`taskEvidence/{taskId}/{uid}/{file}`. Storage policies allow an upload only by
an assignee of that task into their own folder (images, 10 MB max) and reads
only by people who can read the task (the app shows them through short-lived
signed URLs); `transitionTask` accepts only paths in the caller's own folder
of that task. Uploads need a connection and are never queued.

## Offline (§12)

| Data | Cache | Notes |
| --- | --- | --- |
| Published sessions, venues, FAQs, event info, announcements | AsyncStorage | shows "Last updated" and a stale banner |
| Own tasks, own shifts, inbox | AsyncStorage | cleared on sign-out |
| Own profile (role, scope) | AsyncStorage | lets the app start offline; refreshed live from `profiles` |
| QR pass token | SecureStore | encrypted at rest |

Write queue (`src/lib/offline/queue.ts`): only these operations are queueable
— `transitionTask` (assignee actions `acknowledge`, `start`, `block`, `submit`,
`complete`), `addTaskNote`, `recordAttendance` (self), `createAssistanceRequest`,
`updateMyProfile`. Each has an `operationId`; the server de-duplicates. Items
show as *Pending sync* until the server confirms, and as *Failed* with the
server's error when it rejects (permissions are re-checked on sync). Role
changes, registration status, check-in, assignments, approvals, coordinator
reassignment, publishing and exports are never queued.

## Spec decisions (please confirm or override)

1. **Platforms.** The spec describes a native Android (Compose) app; per your
   instructions this is an Expo/React Native app for Android **and** iOS. The
   spec's ViewModel/repository layering maps to feature hooks + repositories.
2. **One role per account.** The spec lists `roleIds` (plural). Each account
   has exactly one role (`profiles.role`); team leads and desk staff can still
   be assigned tasks. Changing role is a `setUserRole` call.
3. **"If authorised" in §4** is modelled as capabilities (`profiles.caps`):
   `approveTasks` (lead), off by default. Assigning volunteers to visitors is part of the desk role
   (owner decision, 24 Nov 2026); the old `assignVisitors` capability is no longer granted.
4. **Registration lifecycle** uses the proposed set (Draft, Submitted, Under
   Review, Approved, Rejected, Waitlisted, Cancelled). The historical
   "Registered" status from the website maps to `submitted` on import.
   Visitors may cancel their own registration while not checked in.
5. **Registration categories** are not defined in the spec. Defaults:
   `delegate`, `student`, `startup_founder`, `investor`, `mentor`, `faculty_guest`,
   `media`, `other`. Website/CSV values that do not match map to `other` with the
   raw value preserved in `sourceCategory`.
6. **Linking a website registration to an app account** needs the reference
   code **and** a confirmed account e-mail that matches the registration's
   e-mail. Names are never used for matching (§7.3). Keep e-mail confirmation
   on (Supabase Auth → *Confirm email*) so this stays meaningful.
7. **Conflict policy for imports.** Source fields (`fullName`, `organisation`,
   `category`, contact) follow the source system; app-owned operational fields
   (`checkInStatus`, assignments, mobile-made status decisions) are never
   overwritten by an import. Payloads with an older `sourceUpdatedAt` than the
   stored one are ignored and reported as `stale`.
8. **Check-in reversal** is Super Admin only (matrix: Desk R/C, Admin R/C/U).
9. **Faculty and lead "assigned scope" over registrations** = registrations
   whose active volunteer belongs to one of their teams.
10. **Desk "relevant" assistance requests** = requests routed to the
    Registration & Helpdesk team (visitors without a volunteer).
11. **Seed content.** Only facts from the spec are seeded: event dates,
    welcome dinner date and host institution (GIET University, Gunupur,
    Odisha). Sessions are marked TENTATIVE with times TBA. No speakers,
    sponsors, rooms or transport claims.
12. **Supabase projects.** Two free-plan projects — one for development and
    testing, one for the event — set up as described in the README. The free
    plan pauses a project after a week without activity; resume it from the
    dashboard (data is kept).
13. **Notifications for content.** Changing a published session's time or
    venue, withdrawing it or republishing a withdrawn one notifies every
    active account (`schedule_changed`); wording-only edits do not. Only
    announcements marked *Important* are pushed; normal ones appear in the
    feed (§11.1 "important announcements").
14. **Management alerts (§11.4)** are defined as: role and account-status
    changes (to the other Super Admins), incidents raised as *urgent* and
    escalations of urgent requests, imports that conflict with a decision made
    in the app or reject rows, and overdue tasks of *high*/*urgent* priority.
15. **Staffing shortages (§11.3).** Staffing requests are handled by the
    Management team; `forTeamId` records the team that is short of people, and
    that team's faculty coordinator is notified too.
16. **Exports (§10.6)** are Super Admin only. Travel/pickup and
    assistance/incident exports are "restricted": they require a reason, which
    is audited. Columns per export are listed in
    [permissions.md](permissions.md#export-data-minimisation-106).
17. **Dashboard definitions (§10.1)** live in `DASHBOARD_DEFINITIONS`
    (`packages/shared`) and are shown next to each figure.
