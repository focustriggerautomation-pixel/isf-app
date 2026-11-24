# Frontend handoff: ISFApp end to end

Reference for building a new frontend on the existing backend. Written from the code at `main`
(`dcde381`, 11 Nov 2026). Where the code and the older planning docs disagree, the code wins and
the conflict is listed in [section 13](#13-docs-vs-code-conflicts-and-gotchas).

## 1. What the system is

ISF Startup Jathara 2026 event operations platform. One app, nine roles, one **Supabase** backend
(free plan: Postgres + RLS, Auth, Storage, Realtime, pg_cron, Edge Functions). The current frontend
is an Expo / React Native app (`apps/mobile`, Expo Router, React 19.3, RN 0.88) for Android, iOS and
(partly) web.

| Workspace | What it is | Reuse in a new frontend |
| --- | --- | --- |
| `packages/shared` | Roles, constants, zod request schemas, response types, state machines, permission matrix, IST time helpers, jury maths | **Reuse as-is.** It is the API contract and the button logic. |
| `apps/mobile` | Current app. `app/` = thin routes; `src/features/*` = screens, hooks, `repository.ts` per domain; `src/lib` = Supabase client, errors, offline | Repositories and `lib/` are framework-light TypeScript and worth porting; screens are RN-specific |
| `functions` | Trusted backend logic, bundled into the `api` Edge Function | Do not touch for a frontend rewrite |
| `functions/src/helpdesk` | AI Help Desk engine (own bundle, own Edge Functions) | Call it; never change it from frontend work |
| `apps/helpdesk-web` | Standalone static public help page (Turnstile, anonymous) | Separate product; keep |
| `supabase/migrations` | 23 migrations: schema, RLS, triggers, cron | Source of truth for what each role can read |

## 2. Rules the new frontend must keep

These are fixed architecture (CLAUDE.md: "do not change without asking").

1. **Reads go straight to Postgres through supabase-js; RLS decides what each row returns.** The UI
   hides things for clarity only; it never authorises anything.
2. **The client writes business data only through the `api` Edge Function** (`POST /functions/v1/api`).
   The only direct table writes allowed are: own `devices` rows, own `inbox.read_at`, and Super
   Admin's `session_drafts` / `announcement_drafts` (plus deleting a draft).
3. **No service-role key or other secret in the frontend.** Only `SUPABASE_URL` + anon key. CI's
   `bundle:check` fails the build if demo logins (`demo.isf.local`, `Jathara@2026`) or a
   service-role/secret key appear in a production bundle; keep an equivalent check.
4. **Role, caps and team scope come from the live `profiles` row**, never from the JWT. A suspended
   profile must sign the user out.
5. **All times are stored UTC and shown in IST** (`Asia/Kolkata`, fixed +05:30) whatever the
   device time zone. Use `toIstParts` / `fromIst` from `@isf/shared`.
6. **Help Desk:** the app talks to it only through `POST /functions/v1/helpdesk`. English only.
   Never log message text, phone numbers or lookup results.
7. Retryable writes carry a client `operationId` (8–64 chars, `[A-Za-z0-9_-]`); retry only with
   the same id.

## 3. Configuration

| Variable | Where | Notes |
| --- | --- | --- |
| `EXPO_PUBLIC_SUPABASE_URL` | client | `https://<ref>.supabase.co` |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | client | anon / publishable key only |
| `EXPO_PUBLIC_APP_ENV` | client | `production` switches bundle ids and drops the mock auth |
| `EXPO_PUBLIC_AUTH_MODE=mock` | client, dev only | in-memory auth for UI work, no backend |
| `HELPDESK_APP_ORIGINS` | **server** (Edge Function secret) | **Required if the new frontend runs in a browser.** Comma-separated exact origins. Without it the `helpdesk` function refuses any browser `Origin` (`ORIGIN_DENIED`). The `api` function already sends `access-control-allow-origin: *`. |

Seeded test logins (dev project only, password `Jathara@2026`): `visitor@`, `volunteer@`,
`faculty@`, `desk@`, `lead@`, `super-admin@`, `jury@`, `speaker@`, `startup@` — all
`@demo.isf.local`.

## 4. Authentication and session

Supabase Auth, e-mail + password, **6-digit codes** (not magic links). Implementation:
`apps/mobile/src/features/auth/supabaseRepository.ts`.

| Flow | Calls |
| --- | --- |
| Sign in | `auth.signInWithPassword({ email, password })` |
| Sign up (always creates a `visitor`) | Leaked-password check (HIBP range API, k-anonymity, fails open), then `auth.signUp({ email, password, options: { data: { display_name } } })`. If no session comes back, confirmation is required. |
| Confirm e-mail | `auth.verifyOtp({ email, token, type: 'email' })`; resend with `auth.resend({ type: 'signup', email })` |
| Forgot / first password for invited staff | `auth.resetPasswordForEmail(email)` → `auth.verifyOtp({ email, token, type: 'recovery' })` → `auth.updateUser({ password })` (HIBP check first) |
| Sign out | Clear offline cache and write queue, then `auth.signOut()`. Warn if queued changes would be lost. |

**Session model** (`AuthSession`): `uid, email, emailVerified, displayName, role, caps, phone,
scope { memberTeamIds, leadTeamIds, facultyTeamIds }, preferences { notifications,
shareContactWithVisitors }`. Built from the auth user plus `select * from profiles where id = uid`.

- Until the profile loads, treat the user as a least-privileged visitor.
- Cache the last profile so the app can start offline.
- `account_status = 'suspended'` → sign out immediately.
- Token storage: OS keystore (SecureStore, chunked under 2 KB) on phones, local storage on web.
- Validation schemas for every form: `loginInput`, `registerAccountInput`, `forgotPasswordInput`,
  `confirmEmailInput`, `resetPasswordInput` in `packages/shared/src/schemas/auth.ts`.

## 5. Roles, navigation and screens

Nine roles (`ROLES`), seven route groups. Staff = `volunteer, faculty, desk, lead, super_admin`.
Capabilities: `assignVisitors` (desk), `approveTasks` (lead), `approveHelpdeskContent`
(faculty, desk, lead).

Entry: signed out → `/login`. Signed in → `/onboarding` once per device (6-step walkthrough with
the Jatha mascot), then the role's first tab (`roleHome(role)`).

### Tabs per role (`apps/mobile/src/navigation/roles.ts`)

| Role | Group | Tabs |
| --- | --- | --- |
| visitor | `(visitor)` | Home · Pass · Schedule · Help · Profile |
| startup | `(visitor)` | same as visitor |
| speaker | `(visitor)` | Schedule · Help · Profile |
| volunteer | `(volunteer)` | Tasks · Shifts · Visitors · Profile |
| faculty | `(faculty)` | Teams · Reviews · Escalations · Profile |
| desk | `(desk)` | Scan · Search · Helpdesk · Profile |
| lead | `(lead)` | Team · Tasks · Shifts · Profile |
| super_admin | `(admin)` | Dashboard · People · Tasks · Content · More |
| jury | `(jury)` | Evaluate · Schedule · Profile |

**Shared screens every group has:** announcements, inbox (notification bell), info (event info,
venues, helpdesk contacts, FAQs), ask (AI Help Desk), privacy, profile, and schedule (pushed or as a
tab). **Profile** shows: role badge, permissions, Ask, Notifications, plus *AI Help Desk answers*
(holders of `approveHelpdeskContent`), *Help Desk health*, *WhatsApp conversations*
(desk / helpdesk-team leads / admin), *My shifts* (desk), Privacy, appearance (light / dark /
system), reset tips, replay tour, sign out.

### Screen inventory by role

**Visitor / startup**
- **Home:** greeting; registration status card with a 4-step tracker (Register → Staff review →
  Approved → Check in) and one next action. Without a registration it offers *Complete
  registration* or *Registered on the ISF website? Link it*. When approved, it also shows the
  assigned volunteer card. Then the event summary card (→ info) and the latest announcements.
- **register-event:** create or edit own registration (`createRegistration` /
  `updateMyRegistration`); cancel.
- **link-registration:** `linkRegistration` with an `ISF26-XXXXXXXX` code. The account's
  confirmed e-mail must match the registration.
- **Pass:** QR of the opaque token from `registration_passes`, shown only when approved; woven
  "ikat" frame.
- **Help:** raise an assistance request (queueable) and see own requests.

**Volunteer**
- **Tasks:** own tasks.
- **Task detail:** actions from the state machine; evidence photo upload; notes.
- **Shifts:** own shifts, self check-in and check-out (queueable).
- **Visitors:** assigned visitors and their contact phones.

**Faculty**
- **Teams:** supervised teams → team tasks.
- **Reviews:** submitted tasks to approve or send back.
- **Escalations:** assistance requests escalated to them, plus blocked tasks.

**Desk**
- **Scan:** camera QR → `checkIn({ token })`.
- **Search:** `searchRegistrations` → check-in detail → `checkIn({ registrationId })`, assign
  volunteer.
- **Helpdesk:** requests routed to the Registration & Helpdesk team.
- **My shifts.**
- WhatsApp takeover queue and chat.
- Help Desk content (with the capability) and health.

**Lead**
- **Team:** members and settings.
- **Tasks:** team tasks, plus task form (create / edit / assign).
- **Shifts:** team shifts, plus shift form.
- WhatsApp takeover (Registration & Helpdesk leads).
- Help Desk content and health.

**Jury**
- **Evaluate:** rounds they judge, with progress.
- **round/[id]:** startups and what is left to score.
- **score/[entryId]:** marks per criterion, live weighted total out of 100, save a draft or
  submit, or declare a conflict.

**Super Admin**
- **Dashboard:** `getDashboardStats`, with definitions shown.
- **People:** search by role or exact e-mail → user detail (change role or caps, suspend or
  reactivate, team membership); Invite.
- **Tasks:** all tasks, plus task form and detail.
- **Content:** sessions (drafts → publish / withdraw; speakers), announcements (drafts → publish /
  withdraw), venues, FAQs, event info, AI Help Desk items, pack rebuild, CSV imports (answers,
  golden set), readiness.
- **More:**
  - Events (create or clone, update, set current, choose the working event)
  - Registrations (list by status → detail with status change, contact, history, assignment; CSV
    import)
  - Jury (rounds, criteria, entries, panel, import from registrations, leaderboard, export)
  - Teams (settings, leads, members, faculty coordinator)
  - Reports & exports (CSV)
  - Help Desk health (scan, failures, pack, running mode, incident log, event review)
  - Data requests
  - Audit history
  - My account

## 6. Reading data (tables, RLS, liveness)

Every read is `supabase.from(table).select(...)`. RLS scopes it; the app adds filters only to
narrow it to one relationship. Rows are `snake_case`; repositories map them to camelCase models.
Copy the mappers from `apps/mobile/src/features/*/repository.ts`.

**Liveness.** Only these tables are subscribed via Realtime (`REALTIME_TABLES` in
`src/lib/supabase.ts`, the R-09 free-plan budget):

- `registrations`
- `registration_passes`
- `checkins`
- `assistance_requests`
- `assistance_updates`
- `assignments`
- `inbox`

Everything else reloads **every 60 s, when the app returns to the foreground, and immediately
after any successful non-read `api` call** (`refreshAfterChange`). Keep this budget: about 200
concurrent Realtime connections on the free plan.

| Table / view | Who reads (RLS) | Used for |
| --- | --- | --- |
| `profiles` | own row; Super Admin all | session; People; jurors (`role=jury`) |
| `staff_directory` | active staff (listed rows), own row, admin | host picker (volunteer / lead), team members, faculty list |
| `teams` | admin; members, leads and faculty of the team | team screens |
| `registrations` | owner; desk; admin; active volunteer; leads / faculty in scope | home, admin list, jury import (`status=approved`) |
| `registration_contacts` | owner, desk, admin | contact and arrival on the registration detail |
| `registration_passes` | **owner only** | QR token (`token, active`) |
| `registration_history` | desk, admin | status history |
| `checkins`, `checkin_events` | owner (own status), desk, admin, scope | check-in state |
| `assignments` | visitor, volunteer, desk, admin, scope | my volunteer / my visitors / per registration |
| `tasks`, `task_history` | assignees, responsible faculty, team faculty and leads, admin | task lists (`assignee_ids @> {uid}`, `team_id`, `responsible_faculty_id`, all) |
| `shifts`, `attendance` | assignee / user, team leads and faculty, admin | shift screens |
| `assistance_requests` | requester, assigned volunteer, escalated faculty, team scope, desk for `registration`, admin | Help, desk Helpdesk, escalations |
| `sessions` (+ embed `session_speakers(role, sort_order, speakers(...))`) | **anon too**: published, current event | Schedule |
| `venues`, `faqs`, `event_info`, `events`, `speakers`, `session_speakers`, `helpdesk_fallback` | **anon too** (published, current event; FAQs also filtered by Help Desk audience) | info screens, schedule, Help Desk fallback |
| `announcements` | published and role in `audience_roles` | feed; app filters `.contains('audience_roles', [role])` |
| `inbox` | owner | notifications; owner may set only `read_at` |
| `consents`, `data_requests` | own; admin all requests | privacy |
| `jury_rounds`, `jury_criteria`, `jury_entries`, `jury_scores` | juror: open / closed rounds they are on, own scores only; admin all | jury |
| `session_drafts`, `announcement_drafts`, `helpdesk_answers`, `audit_logs`, `export_jobs` | Super Admin only | content admin, audit, reports |

**Event scoping.** Content rows carry `event_id`. RLS returns the **current event**
(`events.is_current`). For a Super Admin it returns their **working event**
(`profiles.working_event_id`, set with `setWorkingEvent`). Never filter on event yourself. Do
reload content when `events` or `profiles` change.

**Storage.** Private bucket `evidence`, path `taskEvidence/{taskId}/{uid}/{file}`. Upload is
assignee-only into their own folder: images only (JPEG / PNG / WebP / HEIC), 10 MB maximum, no
SVG. Read via `createSignedUrl(path, 3600)`. Uploads are never queued offline.

## 7. Writing data: the `api` Edge Function

```
POST {SUPABASE_URL}/functions/v1/api
apikey: <anon key>
authorization: Bearer <access token>
content-type: application/json
x-trace-id: <optional, 8–64 chars [A-Za-z0-9._-]>

{ "name": "<operation>", "data": { ... } }
```

- **200** `{ "data": <result>, "traceId": "..." }`
- **error** `{ "error": { "code", "message", "details": { "reason"?, "field"? } | null }, "traceId" }`

| code | HTTP | Show to user |
| --- | --- | --- |
| `invalid-argument` | 400 | server message (`details.field` names the field) |
| `unauthenticated` | 401 | "session expired, sign in again" |
| `permission-denied` | 403 | server message |
| `not-found` | 404 | server message (also for an unknown operation name) |
| `failed-precondition` | 409 | server message (state-machine rejections, version conflicts; `details.reason`) |
| `unavailable` | 503 | generic, retryable |
| `internal` | 500 | generic, retryable |

Error messages are written for end users. `apps/mobile/src/lib/errors.ts` maps every code
(including Supabase Auth and PostgREST errors) to a message plus a `retryable` flag. Port it. Use a
30 s client timeout and treat a timeout as "may still complete — refresh before retrying".

**Validation:** every `data` is parsed with the zod schema from `@isf/shared` on the server.
Validate with the same schema in the form so errors appear inline. Drop `undefined` keys before
sending.

### Operation catalogue (77)

Input schemas live in `packages/shared/src/schemas/*.ts`, and most response types in
`packages/shared/src/types/api.ts`. The rest are inline in the mobile repositories.

| Module | Operation → response | Caller |
| --- | --- | --- |
| roles | `setUserRole` → `{uid, role}`; `inviteUser` → `{uid, created}`; `setAccountStatus` → `{ok}` | Super Admin |
| roles | `updateMyProfile` → `{ok}` *(queueable)* | anyone (name, phone, preferences) |
| registrations | `createRegistration` → `{registrationId, referenceCode, status, existing}` | visitor / startup self; admin manual |
| registrations | `updateMyRegistration` → `{ok, status}` | owner (permitted fields only) |
| registrations | `linkRegistration` → `{registrationId, referenceCode}` | visitor |
| registrations | `changeRegistrationStatus` → `{registrationId, status, version, passIssued}` | admin; owner may cancel |
| registrations | `importRegistrationsCsv` → `ImportResponse` | admin (≤ 500 rows, ≤ 2 MB) |
| checkin | `checkIn` (`token` xor `registrationId`) → `{outcome: checked_in \| already_checked_in, checkedInAt, checkedInByName, registration: DeskRegistrationView}` | desk, admin |
| checkin | `reverseCheckIn` → `{ok}`; `searchRegistrations` (≥ 2 chars) → `{results: DeskRegistrationView[]}` | admin; desk + admin |
| assignments | `assignVolunteer` / `reassignVolunteer` → `{assignmentId, previousAssignmentId}`; `endAssignment` → `{ok}` | admin; desk + `assignVisitors` |
| assistance | `createAssistanceRequest` *(queueable)* → `{requestId, status}`; `updateAssistanceRequest` (`acknowledge` / `start` / `escalate` / `resolve` / `cancel` / `comment`) | per state machine; max 5 per 10 min and 10 open per person |
| tasks | `createTask` / `updateTask` / `assignTask` → `{taskId, status, version}` | admin, lead (own team) |
| tasks | `transitionTask` *(queueable for assignee actions)*; `approveTask` (`approve` / `request_changes`); `addTaskNote` *(queueable)* | per state machine |
| tasks | `reassignCoordinator` → `{ok, tasksMoved}`; `updateTeam`; `setTeamMembership` → `{ok, changed}`; `importTeamsCsv` → `{teamsCreated, totals, rows}` | admin |
| tasks | `upsertShift` → `{shiftId}`; `recordAttendance` *(queueable for self)* | admin, lead; self / supervisor |
| content | `publishSession`, `withdrawSession`, `publishAnnouncement`, `withdrawAnnouncement` → `{id, version}` | admin |
| content | `saveVenue`, `saveFaq`, `updateEventInfo`, `saveSpeaker`, `withdrawSpeaker`, `setSessionSpeakers` | admin (FAQs also for content approvers) |
| helpdesk content | `saveHelpdeskItem`, `withdrawHelpdeskItem`, `rebuildHelpdeskPack` → `{packVersion, sizeBytes}`, `importHelpdeskAnswers`, `importGoldenQuestions`, `requestHelpdeskScan`, `getHelpdeskReadiness` | admin / content approvers |
| helpdesk ops | `getHelpdeskHealth`, `setHelpdeskMode` (`normal` / `predefined_only` / `contacts_only`), `saveHelpdeskIncident`, `listHelpdeskIncidents`, `getEventReview` | admin; health also faculty, desk, lead |
| whatsapp | `listWhatsAppTakeovers`, `getWhatsAppTakeover`, `claimWhatsAppTakeover`, `replyWhatsAppTakeover`, `closeWhatsAppTakeover` | desk, helpdesk-team leads, admin. **Never cache conversation content.** |
| events | `createEvent` (optional `cloneFrom`), `updateEvent`, `setCurrentEvent`, `setWorkingEvent` | admin |
| privacy | `setMyConsent`, `createDataRequest` → `{id, existing}`; `updateDataRequest` | self; admin |
| reports | `getDashboardStats` → `DashboardStats`; `exportReport` → `{jobId, fileName, csv, rowCount, truncated}` | admin. `travel` and `assistance` exports need a reason. |
| jury | `upsertJuryRound`, `setJuryRoundStatus`, `setJuryPanel`, `upsertJuryCriterion` → `{criterionId, weightTotal}`, `deleteJuryCriterion`, `upsertJuryEntry`, `deleteJuryEntry`, `importJuryEntries`, `reopenJuryScore`, `exportJuryResults` | admin |
| jury | `saveJuryScore` → `{scoreId, status, version, total}`; `declareJuryConflict` | juror |

**Direct writes (not via `api`):**
- `devices` upsert / delete: Expo push token.
- `inbox.update({ read_at })`.
- Admin `session_drafts` / `announcement_drafts` upsert (`status: 'draft'`, `updated_by: uid`,
  client-generated UUID ids) and delete.

**Concurrency:** `expectedVersion` (tasks, registration status, jury scores), `expectedStatus`
(task transitions) and `expectedAssignmentId` (reassign) return `failed-precondition` on conflict.
Show "someone else changed this" and reload.

## 8. AI Help Desk endpoint

```
POST {SUPABASE_URL}/functions/v1/helpdesk
apikey, x-trace-id, authorization: Bearer <token>   (token optional: signed out gets public answers only)
body: { eventId, type: 'start' }
    | { eventId, type: 'ask', message (≤1000 chars), misses }
    | { eventId, type: 'choose', answerId, misses }
    | { eventId, type: 'handover', description, confirm, operationId }   // confirm needs ≥5 chars + operationId
    | { eventId, type: 'feedback', answerId, reason: wrong|out_of_date|unclear|missing|other }
```

- `eventId` is `event_info.id`.
- `misses` counts consecutive unanswered questions. After two, the reply offers a human (`handover`).
- Reply: `{ traceId, outcome, text, safety {route, guidance, contacts[]} | null, secretWarning,
  answerId, source {asOf, updatedAt} | null, choices[], suggestions[], handover {available,
  suggested}, handoverText }`.
- `outcome` is one of: `greeting`, `answer`, `choose`, `not_found`, `refusal`, `off_topic`,
  `sign_in`, `unavailable`, `no_record`, `handover_preview`, `handover_sent`, `handover_failed`,
  `feedback_recorded`, `error`.
- **Render `safety` first** when present.
- Refusals arrive as HTTP 400 / 405 / 413 / 429 with codes `BAD_REQUEST`, `TOO_LONG`,
  `RATE_LIMITED`, `METHOD`, `ORIGIN_DENIED`.
- 15 s client timeout. Every failure becomes a friendly reply that shows the trace ID.
- **Fallback when the Help Desk is unreachable:** show `helpdesk_fallback.body` (public table,
  cached offline), or the build-time copy `apps/mobile/src/features/helpdesk/bundledFallback.json`.
- The mascot (Jatha) reacts to send / typing / answered states. Success animation only on
  answer-like outcomes (`isCelebratoryReply` allowlist).

Not frontend endpoints: `import-api` (website → registrations, `x-api-key`), `push` (database
webhook → Expo), `helpdesk-ops`, `helpdesk-whatsapp` (Meta webhook).

## 9. Offline behaviour

- **Cache** (AsyncStorage, `isf.cache.v1.<scope>.<name>`): published sessions, venues, FAQs, event
  info, announcements and fallback (`public` scope); own tasks, shifts, inbox and profile (uid
  scope). Show a "last updated" stale banner while not confirmed by the server. Clear it all on
  sign-out.
- **QR token**: keystore only, never on web.
- **Write queue** (per user, AsyncStorage `isf.queue.v1.<uid>`): only `transitionTask`
  (`acknowledge`, `start`, `block`, `submit`, `complete`), `addTaskNote`, `recordAttendance`
  (self), `createAssistanceRequest` and `updateMyProfile`.
  - `submit()` tries online first and queues only on a *retryable* error.
  - Items show as *Pending sync*. Rejected items show as *Failed* with the server message and offer
    retry or discard.
  - The queue flushes on reconnect, in order, and stops at the first connectivity failure.
  - Nothing else may be queued: check-in, approvals, roles, publishing and exports stay online only.

## 10. State machines drive the buttons

Do not hand-code which actions to show. Call the shared functions with the row and the actor
(`{uid, role, caps, scope}`):

- `availableTaskActions(task, actor)`, `taskActionRequiresReason(action)`
- `availableAssistanceActions(req, actor)`
- `allowedRegistrationTargets(...)`, `checkRegistrationTransition(...)`
- `evaluateCheckIn(...)`, `evaluateReverseCheckIn(...)`
- Permission predicates: `canManageTeamTasks`, `canReviewTask`, `canAssignVisitors`,
  `canPublishHelpdeskContent`, `canHandleWhatsAppTakeovers`, `canManageJury`, and others
  (`permissions.ts`)
- Jury maths: `juryTotal`, `missingMarks`, `juryWeightsComplete`, `computeJuryResults`

The status flows are documented in `docs/data-model.md` (state machines section). The task flow:

```
draft → assigned → (accepted) → in_progress ⇄ blocked → submitted → completed
                                               └─ request_changes ─┘
cancel from any non-terminal state
```

## 11. Notifications

Business operations insert into `notification_outbox`, and a trigger fans each item out to every
recipient's `inbox` in the same transaction. The inbox is live through Realtime.

Push is optional: an Expo push token goes in `devices`, and the `push` function forwards outbox
items. Push text is always generic; a tap opens `/<group>/inbox`, and the details are read under
RLS.

Notification types are listed in `NOTIFICATION_TYPES`; `entity_type` / `entity_id` let a tap
deep-link to the record.

## 12. Design system (current)

Tokens live in `apps/mobile/src/theme` and the kit in `src/components/ui`.

- **Palette:** taken from the event website — forest green, terracotta, gold — on light neutral
  surfaces. Light and dark palettes are both tested for WCAG AA. Components use semantic tokens
  (`background`, `surface`, `primary`, `cta`, `accent`, `hero*`, `tabBar*`, `success` / `warning`
  / `danger` / `info`) and never hex values.
- **Type:** Inter for the UI; Libre Baskerville for the event name and edition only. Variants:
  `display`, `title`, `heading`, `subtitle`, `eyebrow`, `body`, `bodyStrong`, `label`, `button`,
  `badge`, `caption`, `figure`.
- **Spacing and shape:** spacing 2–48; radii 8 / 12 / 16 / 24 / pill; minimum touch target 48.
- **Motifs:**
  - `WovenBand` / `weaveBars`: a deterministic "ikat" weave seeded from the name and reference
    code; must stay byte-identical to the canvas.
  - `KonarkWheel`, `SauraFigures`, `TempleBorder`.
  - The `JathaMascot` SVG with Reanimated.
- **Reduced motion:** every animation honours `useReducedMotion`.
- **Kit:** `Screen`, `FormScreen`, `Card` (`tone`: `default` / `hero` / `highlight`), `ListRow`,
  `Button`, `TextField`, `ChipGroup`, `Toggle`, `Badge` and the status badges, `StepTracker`,
  `ReasonDialog` (every "needs a reason" action), `StaleBanner`, `SyncStatusCard`, `StateView` /
  `ResourceView` (loading / error / empty / ready), `GuideCard` (dismissible role tips).
- **Event-driven branding:** `event_info.edition` and `tagline` feed the hero, e.g. "Startup
  Jathara @ Dandakaranya — The Future Grows from the Roots". Never hard-code event facts.
- **Approved redesign canvas:** `docs/superpowers/plans/2026-11-11-ikat-weave-and-hero-polish.md`
  refers to an approved design canvas (claude.ai/artifact/3qvpZxsi4F1NAipUwupx2j). Some of it is
  ported (tab bar, sign-in hero, pass frame, mascot, onboarding). Still to do: the distinct
  investor home, the "Loom" reveal, and the motion rollout across the other screens.

## 13. Docs-vs-code conflicts and gotchas

1. **The operation tables in `docs/data-model.md` are out of date.** They list about 31
   operations; the router has 77 (events, privacy, jury, speakers, Help Desk, WhatsApp). Use
   `FUNCTION_NAMES` in `packages/shared/src/constants.ts`.
2. **The role tables in `docs/permissions.md` and the README list 6–7 roles;** the code has 9
   (`startup`, `speaker`). Startups share the visitor screens and get a pass. Speakers get only
   Schedule, Help and Profile, and Schedule marks "your session" through `speakers.user_id`.
3. **"Role change applies immediately on the person's device" (README) is only true server-side.**
   `profiles` is not in `REALTIME_TABLES`, so the app picks up a role change or suspension on the
   next 60 s timer, on returning to the foreground, or after the user's own `api` call. The server
   still enforces the change on the very next request.
4. **A stale comment in `contentRepository.ts`** says venues, FAQs and event info are written
   directly. They now go through the `api` (`saveVenue`, `saveFaq`, `updateEventInfo`), which keeps
   history and rebuilds the Help Desk pack. Only session and announcement drafts are direct writes.
5. **Browser builds need `HELPDESK_APP_ORIGINS`** on the server, or the Ask screen fails with
   `ORIGIN_DENIED`. On web there is no keystore, so the session lives in local storage and the QR
   token is not cached.
6. **Event facts are not constants.** Dates, name and host come from `events` / `event_info` (one
   current event). Publishing validates session dates against the event window (17–20 Dec 2026 for
   the seeded event, welcome dinner 17 Dec).
7. **Nothing published is deleted.** It is withdrawn with a reason; history rows are kept. No
   retention or purge jobs exist on purpose (owner decision HQ-11 pending), except the WhatsApp
   takeover purge.
8. **Exports:** CSV strings come back in the response body (≤ 5,000 rows, `truncated` flag) and
   the client saves or shares the file. `exportFile.ts` uses expo-file-system + expo-sharing; web
   needs a Blob download instead.

## 14. Checklist for the new frontend

- [ ] Depends on `@isf/shared` and uses its schemas, state machines, permissions and IST helpers.
- [ ] One `callFunction(name, data)` client with the envelope, the trace ID, a 30 s timeout and the
      error mapping from section 7, plus `refreshAfterChange` after every non-read call.
- [ ] One `watchTable` primitive: Realtime only for the seven live tables, a 60 s timer plus
      foreground refresh for everything else, coalesced reloads, and a reload on reconnect.
- [ ] Auth with 6-digit codes, the HIBP check, a live profile that drives the role, and a forced sign-out
      when suspended.
- [ ] A role → route-group gate. Hidden screens are UX only.
- [ ] An offline cache and a write queue limited to the five queueable operations, with *Pending*
      and *Failed* states.
- [ ] Every "reason required" action collects a reason (3–500 characters).
- [ ] The Help Desk client with the safety-first rendering, the fallback content and the trace ID
      on errors.
- [ ] IST everywhere; no device-time-zone formatting.
- [ ] A bundle check that no demo logins or privileged keys ship.
- [ ] Before cut-over, run the manual per-role script in `docs/testing-checklist.md`.
