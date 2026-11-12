# 29 · Backend Readiness Plan (ISFApp changes)

> Generated from `helpdesk-docs/ISF_AI_Help_Desk_Pack_v0.3_2/HDP-29_Backend_Readiness_Plan.docx` by `scripts/convert-helpdesk-docs.py`. The .docx is authoritative; do not edit this copy.

*ISF AI Help Desk document pack*

| **Document** | **HDP-29 Backend Readiness Plan: what ISFApp’s backend must add or change so the Help Desk can be built on it as one backend** |
|---|---|
| Version | 0.3 draft for team review, 7 November 2026 |
| Reusable | Yes |
| Basis | File-by-file review of ISFApp commit d6dd0e2 (27 Oct 2026). Its tests were not run in the review environment; the team runs them as the first step (R-00) |
| Status | Work items are **Proposed**; the owner has said missing pieces will be built (OS-19) |

## 1. What ISFApp already provides

| **Capability** | **Where** |
|---|---|
| Supabase Auth with e-mail codes; every sign-up starts as visitor; live role and suspension checks | supabase/migrations, functions/src/core/guards.ts, app.active_role() |
| Row-level security on every table, tested against the real migrations | supabase/migrations/20261027000000_init_schema.sql, functions/test/rls.test.ts |
| One trusted operations function (api) with zod validation, one transaction per change, audit rows, retry-safe operation IDs, user-safe errors | functions/src/core/*, functions/src/edge/api.ts |
| Published content readable without sign-in: sessions (with time_confirmed, is_tentative, versions, history), announcements (with audience_roles), venues (is_confirmed), FAQs, event info with helpdesk contacts | public.sessions, announcements, venues, faqs, event_info |
| Help requests with routing (assigned volunteer, else Registration & Helpdesk team), escalation and notifications; queueable offline | functions/src/assignments/assistance.ts, public.assistance_requests |
| Registration import (CSV and API with constant-time key check and idempotency) and website-registration linking by reference code plus confirmed e-mail | functions/src/registrations/* |
| Notification outbox to in-app inbox and Expo push | notification_outbox, push function |
| Offline cache with “last updated” and a write queue | apps/mobile/src/lib/offline |
| CI: format, lint, typecheck, unit and row-level security tests, function bundle, app bundle, migrations on Supabase’s own Postgres | .github/workflows/ci.yml |

## 2. Work items

Priority: **Must-1** before Help Desk build starts; **Must-2** before launch; **Should** after launch.

| **ID** | **Item** | **What to build** | **Priority** | **Size** | **Done when** |
|---|---|---|---|---|---|
| R-00 | Baseline | Run ISFApp’s full CI and tests on a fresh clone; fix anything failing; record the result | Must-1 | S | CI green, result recorded |
| R-01 | **Pack builder** (OS-13) | functions/src/content/helpdeskPack.ts: build the JSON file from published rows for one event, include the pre-built search index and fallback content, compute hash and HMAC, write to Storage helpdesk-packs/{eventId}/v{n}.json, insert helpdesk.pack_releases; call it at the end of every publish operation and from a Super Admin “rebuild” button | Must-1 | M | Contract tests pass (HDP-06); file under 2 MB for Startup Jathara |
| R-02 | **Help Desk content model** | Extend faqs and add helpdesk_answers (HDP-08 section 2): variants, audience, category, language, validity, owner, status, version; move FAQ publishing into api with history (as sessions); admin forms | Must-1 | M | Draft never reaches the file; history kept; row-level security tests added |
| R-03 | **Safety route and contacts** | event_info fields for urgent-safety route, emergency guidance, contact hours and languages; admin form; publish rule refuses a production file without them | Must-1 | S | Validation P5 fails without them |
| R-04 | **Lookup function** | helpdesk_api.lookup(kind, event_id) security definer, allow-listed fields (HDP-06 section 8), live role check; tests for each kind and for neutral replies | Must-1 | S | Cross-user and guessed-ID tests pass |
| R-05 | **Help-request source** | Add source, channel, event_id to assistance_requests and the zod input | Must-1 | S | Existing tests still pass |
| R-06 | **Help Desk schema and roles** | Migration for helpdesk.* tables (HDP-08 section 3), helpdesk_service role with no rights on public, Storage bucket and policies, cron jobs (activation retry, sweeper, sender, retention) | Must-1 | M | Test proves helpdesk_service cannot read public tables |
| R-07 | **Events in the database, not in code** (CF-13) | events table; event_id on content, help requests and Help Desk data; remove the hard-coded EVENT constant, the single-row event_info check and fixed date windows; publish checks use the event’s own dates; admin “create event” and “clone structure” | Must-2 | L | A second test event can be created and published with no code change |
| R-08 | **Roles the team adds** (OS-19) | Jury, startup/exhibitor, speaker/mentor (FRS) and a content-approver role or capability; each mapped to a Help Desk audience (HDP-02) | Must-2 | M | Role tests and row-level security tests added |
| R-09 | **Realtime budget** | Keep Realtime only where second-by-second updates matter (desk scanning, assistance queues, inbox); timed refresh elsewhere; measure connections in HT-L1 | Must-2 | S–M | Peak connections within the purchased quota in HT-L1 |
| R-10 | **Privacy** (DPDP) | Consent records (including WhatsApp), retention jobs for Help Desk and ISFApp data, user data-request route; privacy notice text supplied by ISF (HQ-11) | Must-2 | M | Retention jobs tested; notice approved |
| R-11 | **Trace IDs** | api returns and logs a trace ID on every response (ISFApp’s audit_logs.correlation_id already exists); Help Desk passes its trace ID through | Must-1 | S | Trace visible end to end in a test |
| R-12 | **Origins** | Restrict api CORS to known origins where practical | Should | S |  |
| R-13 | **Supabase plan** | Event project on Pro with the compute size chosen by load tests; Realtime add-on; backups; staging project | Must-2 | Cost | HT-L1 to HT-L6 pass on that size |
| R-14 | **WhatsApp OTP verification (public-only)** (replaces the earlier “WhatsApp linking” item; OS-35) | OTP issue and check inside the helpdesk schema (wa_sessions, hashed codes, limits); no link to any registration record; no change to ISFApp tables; delivery channel and provider decided at phase 4 (HQ-26) | Must for the WhatsApp channel | M | Tests HT-S09, HT-S17, HT-S18 pass |
| R-15 | **Static fallback outside Supabase** | GitHub Action every 15 minutes copies the public fallback JSON to a static page host; app bundles the same content | Must-2 | S | Page works with Supabase switched off (drill HT-O06) |

## 3. Build checks to settle early

- **Scoped Help Desk role:** confirm the cleanest way, on this project’s key system, for Help Desk functions to act as helpdesk_service (a custom-role token for the data API, or security-definer functions in helpdesk called with the ops secret). Either way, the test in R-06 must prove no access to public.
- **Second-level cron schedules** for the WhatsApp sender (HDP-09); if unavailable, use a 1-minute schedule plus sending directly from the background task.
- **Background tasks** (EdgeRuntime.waitUntil) behaviour under load, measured in HT-L3.
- **ISFApp’s 25 Oct specification** (HQ-24): check for rules that affect the Help Desk.

## 4. Order

R-00 → R-06 → R-02, R-03 → R-01 → R-04, R-05, R-11 → (Help Desk build, HDP-31) → R-07, R-08, R-09, R-10, R-13, R-15 → load tests → launch checklist.
