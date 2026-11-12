# ISF Startup Jathara 2026 — Event Operations App

One mobile app (Android + iOS) with six role-based dashboards — Visitor,
Volunteer, Faculty Coordinator, Registration Desk, Team Lead and Super Admin —
built with Expo (React Native, TypeScript, Expo Router) on a **Supabase**
backend that runs entirely on Supabase's **free plan** (Postgres with
row-level security, Auth, Storage, Realtime, pg_cron and Edge Functions).

Source of truth: *ISF Startup Jathara 2026 – Application Architecture & Event
Operations Specification* v1.0 (25 October 2026). Planning documents:

- [docs/data-model.md](docs/data-model.md) — tables, columns, state machines, backend operations, spec decisions
- [docs/permissions.md](docs/permissions.md) — role matrix and where each rule is enforced
- [docs/testing-checklist.md](docs/testing-checklist.md) — manual test per role and release sign-off
- [docs/helpdesk/README.md](docs/helpdesk/README.md) — AI Help Desk document pack (v0.3 draft, not yet built): index and reading guide

## Repository layout

```
apps/mobile/          Expo app (Android + iOS); app/ holds thin Expo Router screens
  src/features/       one folder per domain: components/, hooks/, repository.ts
  src/components/ui   shared design system
  src/lib/            supabase client + realtime helper, offline cache + write queue, notifications, time
  src/navigation/     role → route group mapping
packages/shared/      types, zod schemas, state machines, permission matrix (app + backend)
supabase/
  migrations/         schema, row-level security, triggers, storage policies, pg_cron jobs
  functions/          Edge Function entry points: api, import-api, push (Deno)
  templates/          e-mail templates (6-digit codes for sign-up and password reset)
  config.toml         Supabase CLI configuration
functions/            trusted backend logic (TypeScript): roles, registrations, check-in,
                      assignments, tasks, content, reports, notifications, core (guards,
                      audit, idempotency); bundled into supabase/functions/_shared/isf.js
scripts/seed.ts       seeds a dev project or the local stack (refuses production)
.github/workflows/    CI
docs/                 planning and testing documents
```

## Architecture in one paragraph

The app reads data directly from Postgres through Supabase's API; **row-level
security** decides, per row, what each role may see (published content is
public, everything else is scoped to the caller's role, teams and
assignments). The app never writes business data directly: every privileged or
multi-step change (role changes, registration decisions, check-in, task
transitions, publishing, exports …) is a call to the **`api` Edge Function**,
which verifies the caller's token, re-checks permissions against the caller's
live profile with the shared rules in `packages/shared`, and runs the change in
**one Postgres transaction** together with its audit entry and notifications.
Screens stay live through **Realtime** (changes are delivered under the same
RLS rules). Notifications land in an in-app inbox in the same transaction; the
optional `push` function forwards them through Expo's free push service.
pg_cron runs the overdue-task and shift-reminder scans. No service-role key
or other secret ever ships in the app.

## Prerequisites

- Node.js 22 (`.nvmrc`) and npm 10
- A free [Supabase](https://supabase.com) account (or Docker for a fully local stack)
- For device builds: an [Expo](https://expo.dev) account and EAS CLI (`npm i -g eas-cli`)

The Supabase CLI is used through `npx supabase …`; nothing to install globally.

## Getting started

```bash
npm install                     # installs every workspace
cp apps/mobile/.env.example apps/mobile/.env   # then fill in the two Supabase values
npm run start -w @isf/mobile    # Expo dev server (press a / i / w)
```

For UI work without any backend, set `EXPO_PUBLIC_AUTH_MODE=mock` in
`apps/mobile/.env` (development builds only) and sign in with the test e-mails
below against an in-memory store.

## Supabase setup (free plan)

Use **two projects**: one for development and testing, one for the event
(the free plan allows two active projects). Repeat these steps for each.

### 1. Create the project

1. [supabase.com/dashboard](https://supabase.com/dashboard) → **New project**,
   plan **Free**, region **South Asia (Mumbai)**. Save the database password in
   your password manager.
2. **Project Settings → API**: note the **Project URL**, the **anon / publishable
   key** (goes into the app) and the **service_role / secret key** (server-side
   only — never in the app, never committed).
3. **Project Settings → Database → Connection string → Session pooler**: copy
   the URI (IPv4-compatible) and put your password in it. Used only by the seed
   script on your machine.

### 2. Apply the migrations

```bash
npx supabase login
npx supabase link --project-ref <project-ref>   # the ref is in the project URL
npx supabase db push                            # applies supabase/migrations in order
```

This creates the schema, row-level security, triggers, the private `evidence`
storage bucket, the Realtime publication and the pg_cron jobs. (Without the
CLI you can paste each file of `supabase/migrations` into **SQL Editor**, in
file-name order.) Check **Database → Cron jobs** shows `overdue-task-scan`,
`shift-reminders` and `purge-idempotency-keys`.

### 3. Configure Auth

**Authentication → Sign In / Providers → Email**:

- Enable **Email** sign-in, keep **Confirm email** on (linking a website
  registration relies on a confirmed e-mail), set the **OTP length** to 6.

**Authentication → Providers → Email → Password security** (Pro plan and
above): turn on **Prevent use of leaked passwords**. On the Free plan the
setting does not exist; the app runs the same Have I Been Pwned check itself
when a password is chosen (sign-up and reset), sending only the first five
characters of the password's SHA-1 hash, so only accounts created outside the
app can skip it.

**Authentication → Emails → Templates**: the app asks for a 6-digit code
instead of opening links, so paste
[`supabase/templates/confirmation.html`](supabase/templates/confirmation.html)
into **Confirm signup** and
[`supabase/templates/recovery.html`](supabase/templates/recovery.html) into
**Reset password** (they use `{{ .Token }}`).

**Authentication → Emails → SMTP Settings**: Supabase's built-in mailer is for
testing only (a few e-mails per hour, and only to your team's addresses). For
real visitors configure a custom SMTP sender — free tiers such as Resend,
Brevo or Amazon SES are enough for an event of this size.

### 4. Deploy the Edge Functions

```bash
npx supabase secrets set IMPORT_API_KEY="$(openssl rand -hex 32)" PUSH_WEBHOOK_SECRET="$(openssl rand -hex 32)"
npm run functions:deploy        # bundles functions/ and deploys api, import-api, push
```

Or deploy `api` from GitHub Actions: add the repository secrets
`SUPABASE_ACCESS_TOKEN` (a personal access token from
supabase.com/dashboard/account/tokens) and `SUPABASE_PROJECT_REF`, then run
**Actions → Deploy Edge Functions → Run workflow**. It runs the backend tests,
builds the bundles and deploys `api`, `helpdesk` and `helpdesk-ops`; it also runs
by itself when backend code changes on `main` or a `claude/*` branch (without the
secrets it only warns). `helpdesk-whatsapp` is not deployed until the WhatsApp
channel has a number.

#### AI Help Desk (in the app)

The Help Desk needs its own secrets, the `helpdesk` and `helpdesk_api` schemas
exposed to the data API, and two Vault entries. One workflow does all of it
without any secret value leaving GitHub and Supabase:

1. Add the repository secret `SUPABASE_JWT_SECRET` (Supabase dashboard →
   Project Settings → JWT Keys → Legacy JWT secret).
2. Run **Actions → Set up AI Help Desk → Run workflow**. The access token needs
   permission to write Edge Function secrets and project settings and to run
   database queries.
3. In the app, as Super Admin: **Content → AI Help Desk → Rebuild Help Desk pack**.
   Ask a question on **Ask the help desk** to check.

Run the workflow again within 90 days to renew `HELPDESK_SERVICE_KEY`.

#### WhatsApp channel

`helpdesk-whatsapp` is deployed with the others and answers 503 until its secrets
exist. To connect a WhatsApp Business number on Meta's Cloud API:

1. In Meta, put the number on the WhatsApp Cloud API, create a permanent System
   User token (`whatsapp_business_messaging`), and get an **Authentication**
   template with a copy-code button approved (for example `isf_login_code`).
2. Add the repository secrets `WHATSAPP_APP_SECRET` (Meta app → App settings →
   Basic), `WHATSAPP_ACCESS_TOKEN` (the System User token) and
   `WHATSAPP_VERIFY_TOKEN` (any long random text you choose).
3. Run **Actions → Set up WhatsApp Help Desk** with the Phone number ID and the
   template's name and language. It also generates `HELPDESK_NUMBER_SECRET` and
   `HELPDESK_WA_KEY` once (never replaced afterwards) and redeploys the functions.
4. In Meta → WhatsApp → Configuration → Webhook, set the callback URL
   `https://<project-ref>.supabase.co/functions/v1/helpdesk-whatsapp` and the same
   verify token, then subscribe to `messages`.

`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` and `SUPABASE_DB_URL` are provided
to Edge Functions by Supabase automatically. Keep a copy of `IMPORT_API_KEY`
for the website integration and of `PUSH_WEBHOOK_SECRET` for the next step.

### 5. Turn on push delivery (optional)

Notifications always reach the in-app inbox (live, through Realtime). To also
send phone pushes: **Database → Webhooks → Create a new hook** — table
`notification_outbox`, event **Insert**, type **HTTP Request**, method POST,
URL `https://<project-ref>.supabase.co/functions/v1/push`, header
`x-push-secret: <PUSH_WEBHOOK_SECRET>`. Pushes also need push credentials in
the app build (see *Device builds*).

### 6. Point the app at the project

`apps/mobile/.env` (and the matching EAS environment):

```bash
EXPO_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=<anon / publishable key>
```

These two values identify the project; they grant nothing beyond what
row-level security allows.

### 7. Seed (dev project only) and create the first Super Admin

Create a git-ignored `.env` at the repository root:

```bash
SUPABASE_URL=https://<project-ref>.supabase.co
SUPABASE_SERVICE_ROLE_KEY=<service_role key>
SUPABASE_DB_URL=postgresql://postgres.<project-ref>:<password>@aws-0-ap-south-1.pooler.supabase.com:5432/postgres
# Optional safety net: seeding this project ref is refused
SUPABASE_PROD_PROJECT_REF=<your production project ref>
```

```bash
npm run seed                                     # dev: teams, test logins, sample data
npm run seed -- --bootstrap-admin you@example.org  # any project: make an existing account Super Admin
```

On the production project, sign up in the app first, then run only the
`--bootstrap-admin` command with that project's values: it grants the role
(audited) and seeds nothing. Every later role change goes through **People →
Change role** in the app (`setUserRole`).

### Free-plan limits worth knowing

| Resource | Free plan (check [supabase.com/pricing](https://supabase.com/pricing)) | This app |
| --- | --- | --- |
| Database | 500 MB | registrations, tasks and logs for a few thousand people use a few MB |
| Storage | 1 GB | task evidence photos (10 MB max each) |
| Edge Function calls | 500 000 / month | one call per user action |
| Realtime | 200 concurrent connections | one per open app |
| Auth | 50 000 monthly active users | |
| Inactivity | projects pause after 7 days without activity | resume from the dashboard; data is kept |

Daily backups are not included on the free plan: export the important tables
(**More → Reports & exports** in the app, or `npx supabase db dump`) before
and after the event.

## Local development (optional, Docker)

```bash
npm run db:start          # local Supabase stack; applies the migrations and prints URL + keys
npm run functions:serve   # builds the bundle and serves the Edge Functions locally
```

Use the printed API URL (`http://127.0.0.1:54321`, or your computer's LAN IP on
a phone) and anon key in `apps/mobile/.env`, and for `npm run seed`:
`SUPABASE_DB_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres`.
Confirmation and reset codes appear in the local mail catcher at
<http://127.0.0.1:54324>. `npm run db:reset` re-applies the migrations from
scratch.

### Scripts (repo root)

| Script | What it does |
| --- | --- |
| `npm run lint` | ESLint in every workspace |
| `npm run typecheck` | `tsc --noEmit` in every workspace and the seed script |
| `npm test` | Unit tests (Vitest for shared and the backend — including RLS tests against the real migrations in in-process Postgres — and Jest for the app) |
| `npm run build:functions` | Bundle the backend into `supabase/functions/_shared/isf.js` |
| `npm run functions:deploy` | Build and deploy the `api`, `import-api` and `push` Edge Functions |
| `npm run db:start` / `db:reset` / `functions:serve` | Local Supabase stack (Docker) |
| `npm run seed` | Seed data / bootstrap the first Super Admin |
| `npm run format` / `format:check` | Prettier |
| `npm run bundle:check -w @isf/mobile` | Bundle the app for Android and iOS (catches broken imports) |

## Test logins

`npm run seed` creates one account per role. Password for all of them:
`Jathara@2026`. Never seed the production project (the script refuses the ref
in `SUPABASE_PROD_PROJECT_REF`). The app does not list these logins; type
them on the sign-in screen. `bundle:check` fails if a demo login ever appears in
a production bundle.

| Role | E-mail | Scope |
| --- | --- | --- |
| Visitor | `visitor@demo.isf.local` | approved registration, volunteer assigned |
| Volunteer | `volunteer@demo.isf.local` | member of Food & Facilities |
| Faculty Coordinator | `faculty@demo.isf.local` | supervises Food & Facilities, Registration & Helpdesk |
| Registration Desk | `desk@demo.isf.local` | Registration & Helpdesk, may assign volunteers |
| Team Lead | `lead@demo.isf.local` | leads Food & Facilities, may approve tasks |
| Super Admin | `super-admin@demo.isf.local` | everything |
| Jury Member | `jury@demo.isf.local` | jury screens; scores the rounds a Super Admin puts them on |
| Speaker | `speaker@demo.isf.local` | visitor screens with the speaker tabs |
| Startup | `startup@demo.isf.local` | visitor screens with the startup tabs |

Sample staff (`faculty2@`, `lead2@`, `volunteer2@`–`volunteer4@demo.isf.local`)
use the same password.

## Device builds (EAS)

The app is linked to the EAS project **@zeny2labs/isf-app**. Push
notifications, the camera scanner and secure storage need a development build
or store build (not Expo Go).

1. In the EAS dashboard (or `eas env:create`), for each environment —
   `development`, `preview` (both use the dev Supabase project) and
   `production` — add `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`,
   `EXPO_PUBLIC_APP_ENV` and `EAS_PROJECT_ID`. Nothing privileged goes into
   these.
2. Push credentials (optional, for phone pushes): Android delivery goes
   through Firebase Cloud Messaging even with Expo push, so create a free
   Firebase project used **only** for FCM, upload its FCM V1 service-account
   key with `eas credentials` (stored by Expo, not in this repo) and add its
   `google-services.json` as the EAS *file* variable `GOOGLE_SERVICES_JSON`.
   iOS needs an APNs key, which `eas credentials` creates. Without these the
   app works normally and the inbox still updates live.
3. Build:

   ```bash
   eas build --profile development --platform android    # dev client APK
   eas build --profile preview --platform all            # internal testers
   eas build --profile production-apk --platform android # installable APK on the production backend
   eas build --profile production --platform all         # store builds (auto-increments)
   eas submit --profile production --platform android    # Play internal track
   ```

Development and preview builds use the bundle IDs `org.isf.jathara.dev`;
production uses `org.isf.jathara`, so both can be installed side by side.

### Installable APK from GitHub Actions (no EAS queue)

`.github/workflows/android-apk.yml` builds a release APK of the development
app (`org.isf.jathara.dev`) on GitHub's runners and attaches it to the run as
the artifact **isf-jathara-dev-apk** (kept 14 days). It runs when app code
changes on `main` or a `claude/*` work branch, or on demand from
**Actions → Android APK → Run workflow**. It needs the repository secrets
`EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` (see
[Required secrets](#required-secrets)). Install it directly on Android
(allow unknown apps); store builds still go through EAS. Each build uses
roughly 20–30 Actions minutes.

#### Android signing key

The APK is signed with the project's own private key, kept in three
repository secrets: `ANDROID_KEYSTORE_BASE64` (the PKCS12 keystore, base64),
`ANDROID_KEYSTORE_PASSWORD` and `ANDROID_KEY_ALIAS`. The build verifies the
signature and prints the certificate's SHA-256 in the run summary. Without the
secrets it falls back to React Native's public test key with a warning: anyone
could sign a look-alike "update" with that key, so do not hand such APKs to
real users. Phones that installed a test-key build must uninstall it once
before installing a privately signed one. To make a new key:

```bash
keytool -genkeypair -storetype PKCS12 -keystore isf-jathara-release.p12 -alias isf-jathara \
  -keyalg RSA -keysize 4096 -validity 10000 -dname "CN=ISF Startup Jathara, O=International Startup Foundation, C=IN"
base64 -w0 isf-jathara-release.p12   # → ANDROID_KEYSTORE_BASE64 (macOS: base64 -i …)
```

Keep the keystore and its password backed up privately: every later update of
the app must be signed with the same key. Never commit it.

## Releasing

1. Merge to `main` with green CI.
2. Apply the migrations and deploy the functions to the **dev** project, seed
   it, and run [docs/testing-checklist.md](docs/testing-checklist.md) on real
   devices.
3. Apply the migrations and deploy the functions to **production**, confirm the
   *Release sign-off* items, then build and submit the production apps.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| "Supabase is not configured" on start | Fill `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` in `apps/mobile/.env` and restart Expo with `--clear`. |
| Phone cannot reach the local stack | Use your computer's LAN IP (`http://192.168.x.x:54321`), not `127.0.0.1`; Android emulator: `http://10.0.2.2:54321`. |
| Sign-up code never arrives | Configure custom SMTP (step 3); the built-in mailer only sends a few e-mails per hour, to team members. Locally, read codes at <http://127.0.0.1:54324>. |
| The e-mail contains a link instead of a code | Paste the templates from `supabase/templates` (step 3). |
| Every action fails with "The service is unreachable" | Deploy the Edge Functions (`npm run functions:deploy`); check **Edge Functions → api → Logs**. |
| Lists stay empty for a staff role | Check the person's role and teams in **People**; row-level security only returns rows in their scope. |
| No push notifications | Use a development/store build with push credentials, create the `push` Database Webhook with the right secret, allow notifications on the device, and check *Profile → Notifications*. Details are always in the in-app inbox. |
| Project paused | Free projects pause after a week of inactivity: **Dashboard → Restore project**. |

## Running the event (Super Admin)

- **Content → Schedule / Announcements**: drafts are private to Super Admins.
  *Publish* validates the event window (17–20 December 2026, IST) and the
  venue, bumps the version and keeps a history entry. Changing a published
  session's time or venue, or withdrawing it, notifies every active account.
  Only *important* announcements are pushed; push text is always generic.
  Nothing published is deleted — it is withdrawn with a reason.
- **Content → Venues / FAQs / Event info**: publish only verified details;
  unconfirmed venues show as "to be confirmed". Name, organiser, host and
  dates are fixed by the specification.
- **People**: invite accounts with a role (the person sets a password with
  *Forgot password*, which e-mails a 6-digit code), change roles and
  capabilities, suspend or reactivate, add to teams. Each change asks for a
  reason, is audited and applies immediately on the person's device.
- **More → Teams**: settings, leads, members and the faculty coordinator
  (reassigning moves the team's open tasks and keeps the old assignment in
  history).
- **More → Reports & exports**: CSV exports, data-minimised as listed in
  [docs/permissions.md](docs/permissions.md). Travel and assistance exports
  ask for a reason. Every export is recorded.
- **More → Audit history**: read-only log of high-impact actions.
- **More → Jury evaluation**: pitch judging. Create a round (for example
  "Pitch round 1"), add scoring criteria whose weights add up to 100 %, add
  the startups (by hand or from approved registrations: founders of the same
  organisation become one startup) and choose the jury panel from accounts
  with the **Jury Member** role (invite them under People). *Open scoring*
  notifies the panel. Jurors tap a mark for each criterion, see the weighted
  total out of 100, save drafts and submit; a submitted evaluation is final
  unless you reopen it. A juror can declare a conflict of interest instead of
  scoring a startup. The leaderboard averages submitted totals, shows each
  startup's spread and every juror's progress, and exports to CSV. Jurors see
  only their own marks. Criteria are fixed once anyone has scored.

### Jury members

Jury Members sign in to the same app and see an **Evaluate** tab with the
rounds they judge (only once a round is open), a list of startups with what
is left to score, and the scoring screen. They have no access to staff
features (tasks, teams, registrations or the helpdesk).

## Registration import

The existing ISF website is never contacted or modified by this project.
Registrations get in through two documented, authorised paths. Both
deduplicate by `sourceSystem` + `sourceRecordId` (a unique constraint — never
by name), ignore out-of-order updates older than the stored `updated_at`, and
never overwrite a decision made in the app (it is flagged as a `conflict` for
review instead).

### 1. Admin CSV import (in the app)

Super Admin → **More → Registrations → Import registrations (CSV)**. Required
columns `sourceRecordId` (or `Registration ID`) and `fullName`; optional
`email`, `phone`, `organisation`, `category`, `status`, `updated_at`,
`arrivalMode`, `arrivalExpectedAt`, `pickupRequired`, `accessibilityNeeds`.
Up to 500 rows per file; re-uploading the same file updates instead of
duplicating. Status mapping: Registered/Pending → Submitted, Under Review,
Approved/Confirmed, Rejected/Declined, Waitlisted, Cancelled/Withdrawn.

### 2. Import API (for a future, authorised website integration)

```
POST https://<project-ref>.supabase.co/functions/v1/import-api
x-api-key: <IMPORT_API_KEY>
Idempotency-Key: <unique id per batch, optional but recommended>
Content-Type: application/json

{ "sourceSystem": "website",
  "records": [ { "sourceRecordId": "web-123", "fullName": "…", "email": "…",
                 "status": "Registered", "sourceUpdatedAt": "2026-11-01T10:00:00Z" } ] }
```

Responses: `200` with per-record outcomes (`created`, `updated`, `unchanged`,
`stale`, `rejected`) and a `jobId`; `400` invalid payload; `401` bad key;
`429` (with `Retry-After`) after 10 bad keys from one address within a minute;
`405` non-POST. Bad-key attempts are written to the audit log as one summary
record per minute (`details.attempts`), so a flood cannot fill the log. Retrying with the same `Idempotency-Key`
returns the original result. Every run is recorded in `integration_jobs`, and
failures notify Super Admins. The key is an Edge Function secret
(`npx supabase secrets set IMPORT_API_KEY=…`), never stored in code.

Visitors who registered on the website link that record to their app account
with the reference code plus a confirmed account e-mail that matches the
registration (**Home → I registered on the website**).

## Required secrets

| Where | Name | Purpose |
| --- | --- | --- |
| Supabase Edge Function secrets | `IMPORT_API_KEY` | API key for `import-api` |
| Supabase Edge Function secrets | `PUSH_WEBHOOK_SECRET` | shared secret between the Database Webhook and `push` |
| Supabase Edge Function secrets (optional) | `EXPO_ACCESS_TOKEN` | only if *enhanced push security* is on in your Expo account |
| Your machine only (`.env`, git-ignored) | `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_DB_URL` | seed / bootstrap script |
| EAS environment | `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`, `EXPO_PUBLIC_APP_ENV`, `EAS_PROJECT_ID` | client config per environment (not secret) |
| EAS environment (file, optional) | `GOOGLE_SERVICES_JSON` | Android push delivery (FCM) |
| GitHub Actions | *(none for CI)* | CI uses in-process Postgres and a throwaway local Supabase database |
| GitHub Actions (APK workflow) | `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY` | client config baked into the APK (the anon/publishable key, never the service role key) |
| GitHub Actions (APK workflow) | `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` | private key the APK is signed with ([Android signing key](#android-signing-key)) |
| GitHub Actions (Edge Function deploy) | `SUPABASE_ACCESS_TOKEN`, `SUPABASE_PROJECT_REF` | deploy `api`, `helpdesk` and `helpdesk-ops` with the Supabase CLI ([Deploy the Edge Functions](#4-deploy-the-edge-functions)) |
| GitHub Actions (Help Desk setup) | `SUPABASE_JWT_SECRET` | signs `HELPDESK_SERVICE_KEY` on the runner ([AI Help Desk](#ai-help-desk-in-the-app)) |
| Supabase Edge Function secrets (set by the Help Desk workflow) | `HELPDESK_SERVICE_KEY`, `HELPDESK_PACK_SECRET`, `HELPDESK_OPS_SECRET` | Help Desk data access, pack signing, pack activation |
| GitHub Actions (WhatsApp setup) | `WHATSAPP_APP_SECRET`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_VERIFY_TOKEN` | Meta webhook signature check, sending messages, webhook verification ([WhatsApp channel](#whatsapp-channel)) |
| Supabase Edge Function secrets (set by the WhatsApp workflow) | `WHATSAPP_*`, `HELPDESK_NUMBER_SECRET`, `HELPDESK_WA_KEY` | WhatsApp channel; number hashing and encryption of handed-over chats |

If you later automate migrations or EAS builds from GitHub Actions, add
`SUPABASE_DB_PASSWORD` and `EXPO_TOKEN` as repository secrets — never commit them.

## Continuous integration

`.github/workflows/ci.yml` runs on every pull request and on `main`:

1. **checks** — install, Prettier check, ESLint, TypeScript, unit tests (the
   backend and RLS tests run the real migrations in in-process Postgres),
   Edge Function bundle, and a **production** Android/iOS app bundle that is
   scanned for anything that must not ship (the demo test logins, a Supabase
   secret key or service-role token): `npm run bundle:check -w @isf/mobile`
2. **supabase** — applies the migrations to Supabase's own Postgres image
   (`supabase db start`), lints the database functions and smoke-checks RLS,
   the sign-up trigger, the storage bucket and the cron jobs

CI needs **no secrets**. Pull requests are merged only when CI is green.

`.github/workflows/android-apk.yml` is separate: it builds an installable APK
(see [Device builds](#installable-apk-from-github-actions-no-eas-queue)) and
needs the two app configuration secrets.
