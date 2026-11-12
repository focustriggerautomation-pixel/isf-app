# Phase 5 notes: platform readiness

Built on 7 Nov 2026 against HDP-31 phase 5 and HDP-29 R-07, R-08, R-09, R-10, R-13 and R-15, with the owner's answers in [hdp-28-tracker-updates.md](../team/hdp-28-tracker-updates.md) section 3b. Not committed.

## 1. What was built

| Item | Where | Notes |
|---|---|---|
| **R-07** Events in the database | migration `20261110000000_events.sql`, `functions/src/core/events.ts`, `functions/src/events/`, `apps/mobile/src/features/events/` | `public.events`, one current event (owner decision). `event_info` is one row per event (facts copied from `events` by trigger). `event_id` on sessions, announcements, venues, FAQs, Help Desk items and help requests. Reads follow `app.content_event_id()`: the current event for everyone, Super Admin's "working event" for Super Admin. Operations `createEvent` (optionally cloning FAQs, Help Desk items, venues and event information as drafts, HDP-15), `updateEvent`, `setCurrentEvent` (with a reason), `setWorkingEvent`. The `EVENT` constant and the fixed date window are gone: session publishing checks the event's own dates; schedule day tabs come from the event's dates; the pack builder builds per event; notifications go out only for the current event; WhatsApp follows the current event unless `HELPDESK_WA_EVENT_ID` pins one. Admin Events screen (list, new, edit, publish, make current, work on). |
| **R-08** Roles | migration `20261110000100_roles.sql`, `packages/shared/src/constants.ts`, `permissions.ts` | Roles `startup` (startup/exhibitor, audience attendee, registers like a visitor), `jury` (audience jury) and `speaker` (speaker/mentor, audience speaker); none is staff (checks that meant "not a visitor" now use the staff roles). Capability `approveHelpdeskContent` (faculty, desk, lead) lets its holder publish FAQs and Help Desk answers; screen `helpdesk-content` in those groups, entry on Profile. The three roles use the visitor screens: startups see the visitor tabs, jury and speakers see Schedule, Help and Profile. |
| **R-09** Realtime budget | `apps/mobile/src/lib/supabase.ts` (`REALTIME_TABLES`) | Realtime only for registrations, passes, check-ins, assistance requests and updates, assignments and the inbox. Everything else reloads every 60 seconds and when the app returns to the foreground. Peak connections are measured in load test HT-L1 (phase 6). |
| **R-10** Privacy | migration `20261110000200_privacy.sql`, `functions/src/privacy/`, `apps/mobile/src/features/privacy/` | Consent records (append-only, with time, source and notice version) for WhatsApp updates; WhatsApp STOP and START honoured at once and confirmed (`helpdesk.wa_consents`, keyed by number hash). Data requests (copy, deletion, correction) recorded per user, handled by Super Admin with a reason; nothing is deleted automatically. Privacy screen for every role; Data requests screen for Super Admin. The notice text is a placeholder until ISF supplies it (HQ-11). |
| **R-15** Static fallback | migration `20261110000300_helpdesk_fallback.sql`, `packages/shared/src/helpdesk/fallback.ts`, `scripts/build-static-fallback.mjs`, `.github/workflows/static-fallback.yml` | The pack builder writes `public.helpdesk_fallback` with every release: event name, dates, safety route, emergency guidance, contacts, top 10 public answers with "as of" times. A GitHub Action every 15 minutes builds a static page (no JavaScript, strict CSP) plus the hosted help page and deploys both to GitHub Pages; if Supabase is down the build fails and the last copy stays online. The help page and the app show the fallback when the Help Desk cannot answer; the app keeps the last fetched copy and can bundle one at build time (`--app`). |
| **R-13** Supabase plan | not code | See section 3. |

## 2. Checks

- Tests: functions 371, shared 59, mobile 86 pass; typecheck, lint and Prettier clean.
- Local stack (7 Nov 2026), Phase 5 migrations applied to the existing data without errors (the old `main` event-info row became the Startup Jathara row; existing content got the event id).
- **R-07 exit criterion** on the real stack, through the api only:
  - A second event (`isf-summit-2027`) was created by cloning (7 FAQs, 1 Help Desk item and 1 venue copied as drafts).
  - Super Admin worked on it and published an FAQ, then published the event and made it current.
  - Anonymous reads switched to the new event, its pack (v3) was activated, and the Help Desk answered from it.
- Running web build of the app:
  - The sign-in screen shows the current event.
  - Schedule tabs read "9 Mar · Arrival day, 10 Mar · Day 1, 11 Mar · Day 2".
  - On the Privacy screen, turning on WhatsApp updates and asking for a copy of one's data both worked.
  - A jury account sees Schedule, Help and Profile. The first try found a redirect loop: the root route guard only let `visitor` into the visitor screens. It is fixed and covered by a test.
- **R-15 drill (HT-O06, local):**
  - The build refused to publish when Supabase was unreachable.
  - With the local API gateway stopped, the built fallback page still showed the safety route, contacts and common questions.
  - The hosted help page said the Help Desk was unavailable and showed the same fallback.
- Afterwards: Startup Jathara made current again, the test event archived (kept), the test account's role restored, test containers, Vault entries and secrets removed.

## 3. Not done, blocked or owner actions

| Item | Status | What is needed |
|---|---|---|
| R-13 Supabase plan: Pro, compute size, Realtime add-on, backups, staging project | Owner action | Costs are funded (OS-32). Create the staging project and choose the size after load tests HT-L1 to HT-L6 (phase 6). |
| GitHub Pages for R-15 | Repository owner action | The repository (`Amartya2005/ISFApp`) is private: Pages needs a paid GitHub plan or a public repository. Enable Pages (source: GitHub Actions) and set variables `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `TURNSTILE_SITE_KEY`. The workflow does nothing until `SUPABASE_URL` is set. |
| App's bundled fallback | Release step | Run `node scripts/build-static-fallback.mjs --app apps/mobile/src/features/helpdesk/bundledFallback.json` against the production project before each app build; the committed file is an empty placeholder. |
| Timezone | Shortcut | Events must use Asia/Kolkata (database check) because the app's date helpers are IST-only. |
| Drafts | Shortcut | Session and announcement drafts have no event; publishing puts them in Super Admin's working event. |
| Privacy notice text, retention periods | Blocked by HQ-11 | No deletion jobs beyond HQ-29. |
| Data request fulfilment | Manual | The screen records and tracks requests; exporting or deleting a person's data is done by the privacy process. |
| Content-approver screens | Minimal | Approvers use the FAQ and Help Desk sections of the admin Content screen; there is no separate review queue (HQ-09 names who approves). |
| Super Admin feature switches (HDP-19 section 2) | Not built (from phase 2) | Every pack still has personal lookups, help requests, website and WhatsApp switched off. |
