# Permissions — ISF Startup Jathara 2026

Implements the role and permission matrix in §4 of the specification. The
matrix is encoded once in `packages/shared/src/permissions.ts` and enforced by
**Postgres row-level security** (`supabase/migrations`) for reads and the few
direct writes, and by the **`api` Edge Function** for every privileged or
multi-step write. The app uses the same matrix only to decide what to show (§4: "UI
visibility alone cannot authorise a read or write").

## Roles → dashboards

| Role (`profiles.role`) | Route group | Bottom tabs |
| --- | --- | --- |
| `visitor` | `(visitor)` | Home · Pass · Schedule · Help · Profile |
| `volunteer` | `(volunteer)` | Tasks · Shifts · Visitors · Profile |
| `faculty` | `(faculty)` | Teams · Reviews · Escalations · Profile |
| `desk` | `(desk)` | Scan · Search · Assist · Profile |
| `lead` | `(lead)` | Team · Tasks · Shifts · Profile |
| `super_admin` | `(admin)` | Dashboard · People · Tasks · Content · More |
| `jury` | `(jury)` | Evaluate · Schedule · Profile |

Every role also reaches the shared screens for schedule, announcements and
inbox. Mapping lives in `apps/mobile/src/navigation/roles.ts`.

## Scope definitions

RLS policies call `security definer` helpers in the `app` schema that read the
caller's live `profiles` row (`auth.uid()`):

| Helper | Meaning |
| --- | --- |
| `app.active_role()` | the caller's role, or nothing when the account is suspended (fail closed) |
| `app.is_super_admin()`, `app.is_staff()`, `app.has_role(r)` | role checks on the active role |
| `app.lead_of(team)` | role `lead` and `team` in `lead_team_ids` |
| `app.faculty_of(team)` | role `faculty` and `team` in `faculty_team_ids` |
| `app.member_of(team)` | a staff role and `team` in `member_team_ids` or `lead_team_ids` |
| `app.supervises(team)` | `lead_of(team)` or `faculty_of(team)` |
| `app.in_scope(teams)` | `teams` intersects the lead's or faculty member's teams |

Role, capabilities and scope are written only by the `api` function (role
changes, memberships, coordinator assignments). Because both RLS and the
function read them live on every request, a role change or suspension takes
effect immediately — there is no token to refresh. Suspension also bans the
account from signing in.

## Matrix → enforcement

`R` read · `C` create · `U` update · `A` approve · — none. "fn" means the
write happens only inside the `api` Edge Function, which re-checks the
condition; "rules" means row-level security (and column privileges).

| Data / operation | Visitor | Volunteer | Faculty | Desk | Lead | Super Admin | Enforced in |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Public event info (`sessions`, `venues`, `faqs`, `event_info`, `announcements`) | R (published, audience) | R | R | R | R | R/U | rules; publish via fn |
| Draft sessions / announcements | — | — | — | — | — | R/C/U | rules (`super_admin` only) |
| Own profile (`profiles`) | R/U | R/U | R/U | R/U | R/U | R/U | rules (R); fn `updateMyProfile` (U, permitted fields) |
| Own registration | R/U\* | R | R | R/U\* | R | R/U | rules (R), fn `updateMyRegistration` (U) |
| All registrations | — | assigned visitors | assigned scope | R | assigned scope | R/U | rules (R); fn (U) |
| Registration contact details | own | — | — | R | — | R | rules (`registration_contacts`) |
| QR pass token | own | — | — | — | — | — | rules (`registration_passes` owner only) |
| Check-in records | own status | — | assigned scope | R/C | assigned scope | R/C/U | rules (R); fn `checkIn` (C), `reverseCheckIn` (U, admin) |
| Visitor–volunteer assignment | own | assigned visitors | supervised scope | C/U (every desk account, owner decision 24 Nov 2026) | assigned scope | R/C/U | rules (R); fn `assignVolunteer`/`reassignVolunteer`/`endAssignment` |
| Task definitions | — | assigned tasks | supervised scope | — | team scope (C/U) | R/C/U | rules (R); fn `createTask`/`updateTask`/`assignTask` |
| Task progress | — | assigned tasks | supervised scope | — | team scope | R/C/U | fn `transitionTask`, `addTaskNote` |
| Task approval | — | submit for review | tasks they coordinate or supervise | — | with `approveTasks` | R/A/U | fn `approveTask` (`approve`, `request_changes`) |
| Team membership | — | own team | supervised teams | — | assigned teams | R/C/U | rules (R); fn `setTeamMembership`, `importTeamsCsv` (Super Admin) |
| Faculty assignments | — | task contact (on the task) | own | — | assigned scope | R/C/U | rules (R); fn `reassignCoordinator` |
| Shifts and attendance | — (own schedule = published sessions) | own | supervised scope | own duty shifts | team scope | R/C/U | rules (R); fn `upsertShift`, `recordAttendance` |
| Schedule publication | R | R | R | R | R | R/C/U | fn `publishSession`/`withdrawSession` |
| Announcements | R | R | R | R | R | R/C/U | fn `publishAnnouncement`/`withdrawAnnouncement` |
| Assistance requests | own | assigned | escalated to them / team | helpdesk team | team scope | R/C/U | rules (R); fn `createAssistanceRequest`/`updateAssistanceRequest` |
| Roles and permissions | — | — | — | — | — | R/C/U | fn `setUserRole`, `inviteUser`, `setAccountStatus` |
| Audit history | — | — | — | — | — | R | rules (read `super_admin`); no client writes at all |
| Dashboard | — | — | — | — | — | R | fn `getDashboardStats` (server-side counts; definitions in `DASHBOARD_DEFINITIONS`) |
| Reports and exports | — | — | — | — | — | R | fn `exportReport`; every export writes `export_jobs` + audit; travel and assistance exports require a reason |

**Jury evaluation.** Jury Members (`jury`) are not event staff: they hold
no team, task, registration or helpdesk access and are kept out of the staff
directory. They read a round, its criteria and startups only while it is open
or closed *and* they are on its panel (`app.on_jury_panel`), and only their
own scores. They write only through fn `saveJuryScore` (round open, on the
panel, every mark a whole number within its criterion's maximum, all
criteria marked to submit; a submitted evaluation is final) and
`declareJuryConflict`. Super Admins manage rounds, criteria, startups and
panels (`upsertJuryRound`, `setJuryRoundStatus`, `setJuryPanel`,
`upsertJuryCriterion`, `deleteJuryCriterion`, `upsertJuryEntry`,
`deleteJuryEntry`, `importJuryEntries`), reopen evaluations
(`reopenJuryScore`, with a reason) and export results (`exportJuryResults`,
recorded in `export_jobs`). Criteria are fixed once a round leaves set-up;
it returns to set-up only while nobody has scored.

\* Visitors (and desk staff for their own registration) change only permitted
personal fields (`organisation`, `phone`, arrival details, accessibility
needs) through `updateMyRegistration`. They can never set `status`,
`checkInStatus`, `ownerUid`, assignment or source fields.

Audit history is not exposed to non-admin roles in this release ("if
exposed" in §4); task and registration history tables give each role the
operational history it needs.

## Things nobody can do from a client

- Write `audit_logs`, `idempotency_keys`, `registration_passes`,
  `notification_outbox`, `integration_jobs`, `export_jobs` (table privileges
  are revoked, not just filtered by policy).
- Read `notification_outbox` or `idempotency_keys` at all.
- Change a role, capability, account status or team scope (`profiles` is not
  writable by clients).
- Run the scheduled scans (`execute` revoked from client roles).
- Delete any operational record (registrations, check-ins, assignments,
  tasks, history, assistance requests, attendance, audit).
- Read another user's private profile, contact details or QR token.
- Upload task evidence outside their own folder of a task assigned to them, or
  in any format other than a photo (JPEG, PNG, WebP, HEIC/HEIF; never SVG).
- Record shift attendance for themselves after losing their staff role, even
  if an old shift still lists them.
- Raise more than 5 help requests in 10 minutes, or keep more than 10 open
  (each request alerts staff, often by push).
- Read drafts unless Super Admin.
- Write any jury table, or read another juror's marks, a draft round or a
  round they are not on the panel of.
- As a juror (or visitor): raise an incident or staffing request, route a
  help request to a chosen team, or be assigned team tasks — even with team
  ids left over from a former staff role.

## Security test coverage (§13.5, §17)

RLS tests run as real `anon` / `authenticated` clients against the actual
migrations (in-process Postgres, see `functions/test/support`).

| Requirement | Test |
| --- | --- |
| Cross-visitor access | `functions/test/rls.test.ts` (registrations, contacts, passes) |
| Unrelated task modification | `functions/test/rls.test.ts`, `functions/test/tasks.test.ts` |
| Client-side role elevation | `functions/test/rls.test.ts` (identity), `functions/test/roles.test.ts` |
| Replayed check-ins / duplicate QR scans / concurrent check-ins | `functions/test/checkin.test.ts` |
| Duplicate registrations / retries | `functions/test/registrations.test.ts` |
| Guessed IDs | `functions/test/rls.test.ts`, `functions/test/checkin.test.ts`, `functions/test/registrations.test.ts` |
| Unauthorised assignment changes | `functions/test/rls.test.ts`, `functions/test/assignments.test.ts` |
| Bypass of UI restrictions (direct writes) | every write case in `functions/test/rls.test.ts` |
| Visitor sees assigned volunteer | `functions/test/rls.test.ts` (assignments) |
| Volunteer cannot read unrelated visitors | `functions/test/rls.test.ts` (registrations) |
| Faculty reviews assigned tasks | `functions/test/tasks.test.ts` |
| Desk checks in an eligible visitor | `functions/test/checkin.test.ts` |
| Lead manages only own team's tasks | `functions/test/rls.test.ts`, `functions/test/tasks.test.ts` |
| Super Admin assigns roles via workflow | `functions/test/roles.test.ts` |
| Role change / suspension applies immediately | `functions/test/roles.test.ts`, `functions/test/rls.test.ts` |
| Invalid task transitions rejected | `packages/shared` state machine tests, `functions/test/tasks.test.ts` |
| Reassignment preserves history | `functions/test/assignments.test.ts`, `functions/test/tasks.test.ts` |
| Coordinator replacement while task active | `functions/test/tasks.test.ts` |
| Volunteer losing assignment permissions | `functions/test/rls.test.ts`, `functions/test/assignments.test.ts` |
| Drafts never visible to visitors | `functions/test/rls.test.ts` (event content) |
| Evidence uploads only into one's own task folder | `functions/test/rls.test.ts` (storage) |
| Schedule update while offline | `apps/mobile` cache tests |
| Publishing validates dates/venue, keeps history, notifies on change | `functions/test/content.test.ts` |
| Publication history, export records and audit log are server-only | `functions/test/rls.test.ts` (trusted records) |
| Exports are admin-only, data-minimised, audited; restricted ones need a reason | `functions/test/reports.test.ts` |
| CSV formula injection neutralised | `functions/test/reports.unit.test.ts` |
| Evidence accepts photo formats only (no SVG) | `functions/test/rls.test.ts` (storage) |
| Former staff cannot self-record attendance | `functions/test/tasks.test.ts`, `packages/shared` permission tests |
| Help-request flooding is limited per person | `functions/test/assignments.test.ts` |
| Forged/malformed tokens and odd operation names rejected | `functions/test/edge.test.ts` |
| Import API rate limit and batched denial audit | `functions/test/registrations.test.ts` |
| Production bundles carry no demo logins or privileged keys | `apps/mobile` `npm run bundle:check` (`scripts/check-release-bundle.mjs`) |

## Export data minimisation (§10.6)

| Export | Personal data included | Left out |
| --- | --- | --- |
| Registration list | name, organisation, category, status | e-mail, phone, arrival |
| Check-in report | visitor name, checking staff name | contact data |
| Volunteer roster | staff name, role, teams, phone | e-mail |
| Team and task report | assignee and coordinator names | contact data |
| Shift attendance | staff names, times | contact data |
| Travel and pickup list (restricted) | approved visitors' name, phone, arrival, pickup | e-mail, other statuses |
| Assistance and incidents (restricted) | request text, requester role | requester name or ID |
| Category summary | counts only | everything personal |

Every cell is written as text with spreadsheet formulas neutralised, times
are shown in IST, and an export over 5 000 rows is truncated and flagged.
