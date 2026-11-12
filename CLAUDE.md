# ISFApp — project instructions

ISF Startup Jathara 2026 event operations platform: an Expo (React Native, TypeScript) mobile app on a **Supabase** backend (free plan: Postgres + RLS, Auth, Storage, Realtime, pg_cron, Edge Functions). See [README.md](README.md) for layout, setup and architecture, and `docs/data-model.md`, `docs/permissions.md`, `docs/testing-checklist.md` for the existing planning documents.

## Current phase

The **AI Help Desk** implementation has **started** (owner said so on 2026-11-07). Follow the phases in `docs/helpdesk/build-plan/hdp-31-implementation-plan.md` and the work items R-00 to R-15 in `docs/helpdesk/build-plan/hdp-29-backend-readiness-plan.md`, in the order given there (R-00 → R-06 → R-02, R-03 → R-01 → R-04, R-05, R-11 → Help Desk build). Done so far: R-00 (baseline green), R-06 (migration `20261107000000_helpdesk_schema.sql`), R-11 (trace ID on every `api` response; audit rows and error logs pick it up automatically from `functions/src/core/trace.ts`). Phase 2 (complete, 2026-11-07): R-05 (help-request `source`/`channel`/`event_id`), R-02 and R-03 (FAQs, event info and `helpdesk_answers` written only through the api with history; safety route), R-01 (`functions/src/content/helpdeskPack.ts`, contract in `packages/shared/src/helpdesk/pack.ts`), R-04 (`helpdesk_api.lookup`); venues also saved through the api (`saveVenue`); admin screens for FAQ Help Desk fields, Help Desk items and the pack rebuild. Phase 3 (engine, 2026-11-07): `functions/src/helpdesk/` (stages S1–S12, pack loader P1–P7, counters, scan, golden runner; own bundle `_shared/helpdesk.js`; Edge Functions `helpdesk` and `helpdesk-ops`; migration `20261108000000_helpdesk_engine.sql`). Read its README before changing it; only relative imports, `@isf/shared/src/helpdesk/pack`, `@isf/shared/src/helpdesk/modes` and zod are allowed there (a test enforces it). The Help Desk reads packs from `helpdesk.pack_files`, not Storage (Storage cannot act as a custom role on Supabase). Phase 4 (channels, 2026-11-07): app Ask screen (`apps/mobile/src/features/helpdesk/`), website channel and hosted page (`apps/helpdesk-web/`, Turnstile), WhatsApp channel (`supabase/functions/helpdesk-whatsapp/`, OTP by authentication template, built against a mock until HQ-14), migration `20261108000200_helpdesk_channels.sql`; status and blocked items in `docs/helpdesk/build-plan/phase-4-notes.md`. Owner decisions 7 Nov 2026: HD-27 and HD-28 approved, HQ-29 and HQ-30 answered (tracker). HQ-29 approved 7 Nov 2026: WhatsApp staff takeover built to its retention policy (content only while a takeover is needed, encrypted, deleted within 24 hours after close, or 7 days after opening if never closed, by `helpdesk.wa_takeover_purge`); every other deletion job still waits for HQ-11. Phase 5 (platform readiness, 2026-11-07): events in the database with one current event (`public.events`, `app.content_event_id()`, the `EVENT` constant is gone; content operations use `eventForActor` in `functions/src/core/events.ts`), roles startup/jury/speaker and capability `approveHelpdeskContent`, Realtime only for `REALTIME_TABLES` (`apps/mobile/src/lib/supabase.ts`), consents and data requests, static fallback (`public.helpdesk_fallback`, `scripts/build-static-fallback.mjs`, GitHub Pages workflow); status and owner actions in `docs/helpdesk/build-plan/phase-5-notes.md`. Phase 6 (proof, started 2026-11-08): security tests HT-S01 to HT-S18 tagged by ID in `functions/test/`, evidence by `scripts/phase6-evidence.mjs`, drills by `scripts/drills.mjs` (local only), load tests by `scripts/load-test.mjs` (evidence only on staging); status, findings (HT-O04) and blocked items in `docs/helpdesk/build-plan/phase-6-notes.md`. Phase 7 (event content tooling, 2026-11-08): organisers' answers imported from CSV as drafts only, golden set import and run, readiness tracker (HDP-14 section 5) in `functions/src/content/helpdeskTools.ts`, Content → AI Help Desk, `scripts/readiness-report.mjs`; the content itself comes from the organisers; status in `docs/helpdesk/build-plan/phase-7-notes.md`. Phase 8 (launch, 2026-11-08): HDP-26 launch checklist with an owner-action register, filled in from the evidence folder by `npx tsx scripts/launch-checklist.mts` (rules and tests in `packages/shared/src/helpdesk/launch.ts`; READY only when no mandatory box is open; the four AI boxes are N/A with their reason while the AI step is off), Help Desk health board (`getHelpdeskHealth`, Help Desk health screen for Super Admin, faculty, desk and lead), printed help card (`_site/print.html`); the scan operation is `requestHelpdeskScan`; status and the open boxes in `docs/helpdesk/build-plan/phase-8-notes.md`. Phase 9 (event days, 2026-11-08): Help Desk running modes (`helpdesk.runtime_modes`, HDP-11 section 4: normal, predefined_only, contacts_only; `setHelpdeskMode`, Super Admin, reason audited; workers re-read within 30 s), the incident log (`public.helpdesk_incidents`, HDP-23, with the blameless review) and `npx tsx scripts/event-day-preflight.mts`; all on the Help Desk health screen; status in `docs/helpdesk/build-plan/phase-9-notes.md`. Phase 10 (after the event, 2026-11-08): `getEventReview` plus `npx tsx scripts/event-review.mts` writes the review document (counts, topics with no answer, incidents, modes, scans) and the non-destructive retention register; cloning an event now carries its golden set with remapped answer ids. Still no retention or deletion job (HQ-11); status in `docs/helpdesk/build-plan/phase-10-notes.md`. No retention or purge job exists on purpose: the HDP-08 periods wait for owner approval (HQ-11), so do not add deletion jobs until then. One work item per task; write its tests first.

## Help Desk document pack

- Originals: `helpdesk-docs/` (`.docx`, plus a combined `…_Complete_1.docx`/`.pdf`). **Never edit, move, rename or delete them.** They are authoritative.
- AI-readable copies: `docs/helpdesk/**.md`, generated by `python -I scripts/convert-helpdesk-docs.py`. Never hand-edit; re-run the script after the originals change.
- Start at [docs/helpdesk/README.md](docs/helpdesk/README.md): index, folder map, role reading paths, ID prefixes.
- Load only the documents the current task needs. The pack is about 200,000 words. Do not read the combined bundle.
- Precedence when documents disagree: owner statements (`docs/helpdesk/owner-input/owner-statements.md`, OS-nn) > HDP-28 tracker > topic documents > summaries. Anything not owner-stated or marked confirmed is **Proposed**: do not present it as decided.
- If the pack and this repo's code disagree, report the conflict; do not silently pick one.

## Help Desk rules that bind all future work (owner-stated)

- **One backend:** build on ISFApp's Supabase project. No second backend or server (OS-18). The Help Desk is an isolated module with its own Edge Functions, `helpdesk` schema and code folder `functions/src/helpdesk/` (own bundle), separate from the existing `isf.js` bundle (HDP-05).
- Predefined answers first, AI last. The AI step is built but **off** until the owner chooses a provider (OS-05, OS-30, CF-01).
- Privacy and security come first. WhatsApp users get **public event information only**, never personal registration details (OS-27, OS-35). Never log message text, phone numbers or lookup results.
- The backend hands the Help Desk a versioned JSON pack; the Help Desk reads only that file, the lookup function and the help-request call (OS-13, HDP-06). Do not read or write ISFApp business tables from Help Desk code.
- English is the only launch language (OS-31). Do not invent event facts; unknown answers say so and route to a human.
- Target: at least 3,000 simultaneous Help Desk bot requests, proven by load tests (OS-29). Safety route and fallbacks never depend on AI.
- Do not make assumptions or block on undecided details. If one becomes necessary (AI provider, event timings), ask the owner at that point (OS-34).
- AI-assisted build (HDP-27 section 5): one stage or work item per task, tests for guardrails, permissions and the contract first, human review of every change, no secrets or real personal data in prompts, few and well-known dependencies.

## Commands

Node 22 (`.nvmrc`), npm workspaces (`packages/shared`, `functions`, `apps/mobile`).

```bash
npm ci
npm run format:check   # prettier; *.md is ignored by .prettierignore
npm run lint
npm run typecheck
npm test
npm run build:functions
```

CI (`.github/workflows`) runs all of the above plus a Supabase migration check; keep it green.

## Conventions

- Existing architecture is fixed: the app reads through RLS, every privileged write goes through the `api` Edge Function in one transaction with audit and notifications, and permission rules live in `packages/shared`. Do not change this without asking.
- Prettier: single quotes, trailing commas, 120 columns, semicolons.
- `jsonb` query parameters: prefer passing objects and arrays. Every postgres.js client must be created with `types: postgresTypes` (`functions/src/edge/postgres.ts`; a test checks the known clients); without it postgres.js re-encodes stringified JSON and stores a JSON string, which PGlite in the tests does not show (`docs/helpdesk/build-plan/phase-3-review.md`, section 3a).
- Docs are Markdown under `docs/`, lowercase kebab-case filenames, relative links.
- Never commit secrets or `.env` files (see `.gitignore`); no service-role key ships in the app.
