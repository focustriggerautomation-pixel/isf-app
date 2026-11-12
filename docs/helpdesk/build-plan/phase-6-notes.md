# Phase 6 notes: proof

Started on 8 Nov 2026 against HDP-31 phase 6 and the test plan HDP-22 (security HT-S01 to HT-S18, drills HT-O01 to HT-O07, load HT-L1 to HT-L6, accessibility, golden set, evidence section 5). Not committed.

## 1. What was built

| Item | Where | Notes |
|---|---|---|
| Security tests HT-S01 to HT-S18 | `functions/test/` (titles carry the HT ID) | New tests: HT-S04 (instruction-like text in a published answer is flagged and served verbatim, `helpdesk-security.test.ts`), HT-S05 (identical replies for a known and an unknown email on all three channels), HT-S06 (the app request drops `userId`/`registrationId`; `helpdesk_api.lookup` takes only `kind, event_id`), HT-S08 (WhatsApp flood), HT-S09, HT-S12 (the AI step is one stub and cannot produce a personal answer). Existing tests were tagged for the other IDs. |
| HT-S08 fix: per-number WhatsApp limit | `functions/src/helpdesk/adapters/whatsapp/worker.ts` | G-IN-02 was enforced only on the app path. A flooding number now gets no reply and nothing stored once it passes `LIMITS.ratePerMinute`; the count is in the database (`helpdesk.rate_buckets`), so it holds across workers. STOP and START are never limited. Code `WA_RATE_LIMITED`. |
| HT-S04 fix: pack text check | `packages/shared/src/helpdesk/pack.ts` (`MANIPULATION_PHRASES`, `instructionLikePhrases`), `functions/src/content/helpdeskPack.ts` | The S10 guard's phrase list moved to the shared pack contract. The pack builder records `PACK_TEXT_FLAGGED` in `helpdesk.failures` for any published answer that contains one, without failing the build (staff wrote it; it is served as text and never acted on). |
| Evidence runner | `scripts/phase6-evidence.mjs` | Runs the functions suite and writes `docs/helpdesk/evidence/<date>-security-tests.md` with date, environment, code version, totals, who ran it and PASS/FAIL/NO TEST per ID. Exits 1 on any failure. |
| Drill runner | `scripts/drills.mjs` | Local stack only (refuses any other host). HT-O02, O03, O04, O05; writes `<date>-failure-drills.md`. |
| Load test script | `scripts/load-test.mjs` | HT-L1 sustained, L2 burst, L3 signed WhatsApp burst, L6 cold starts. Reports p50/p95/p99, error rate, status codes, 546/504. A run against localhost is labelled "not evidence". |
| Contrast test | `apps/mobile/src/theme/contrast.test.ts` | WCAG 2.2 AA over 18 text, status, tab bar and focus pairs in both palettes. |
| Focus ring fix | `apps/mobile/src/theme/colors.ts` | Light `focus` was `gold500`, 2.7:1 on white (WCAG 1.4.11 needs 3:1). Now `goldInk`. `accent` itself is decorative and unchanged. |

## 2. Results

- Security: 18 of 18 IDs pass (`evidence/2026-11-07-security-tests.md`, 402 functions tests). The report was made with uncommitted changes; run `node scripts/phase6-evidence.mjs` again after the commit for clean evidence.
- Drills on the local stack (`evidence/2026-11-07-failure-drills.md`):

| ID | Result | Notes |
|---|---|---|
| HT-O02 backend lookup down | INCONCLUSIVE | Personal lookups are switched off in the active pack, so "unavailable" is the normal reply. Rerun once the feature switch is on. |
| HT-O03 broken pack | PASS | Forged pack rejected, last good pack kept, alert recorded. |
| HT-O04 database down 120 s | PASS (after the fix) | Rerun on the real local stack, 8 Nov 2026: public answers during the outage **18 of 18** (before the fix: 8 of 19), personal questions 18 of 18 gracefully (a reply, never a 5xx, no personal data), recovery 0 s. Public pack copy on the static host was v23, the active version. |
| HT-O05 wrong answer, rollback | PASS | Rollback live in 31 s (target under 5 minutes). |
| HT-O06 | Done in phase 5 | Repeat on staging. |

- Accessibility: contrast test 40 of 40 after the focus fix.
- Load: no evidence yet. A local L2 smoke run crashed the local `supabase functions serve` and Docker Desktop; its report was deleted. Local runs cannot give evidence anyway (HDP-30 P-04).

## 3. HT-O04 fix: public fallback pack (owner approved 8 Nov 2026)

| Part | Where | Notes |
|---|---|---|
| Public-only body | `packages/shared/src/helpdesk/pack.ts` (`publicPackBody`, `buildSearchIndex`, `PackScope`) | Answers, content and quick prompts whose audience includes `public`; announcements for visitors; lookups, help requests and AI off; protected settings empty; search index rebuilt. |
| Signed copy | `functions/src/content/helpdeskPack.ts` | Every build signs the public copy with scope `public` (`packSigningInput(..., 'public')`), so it never validates as a full pack and a full pack never validates as a fallback. Same version number as the full pack. |
| Storage and serving | migration `20261110000600_helpdesk_fallback_pack.sql` | `helpdesk.pack_files.public_body`. `public.helpdesk_fallback_pack()` (anon and authenticated; not `helpdesk_service`) returns the copy of the **active** version for the current event only, so a release that failed P6 is never published. |
| Static host | `scripts/build-static-fallback.mjs` | Writes `_site/pack/<eventId>.json` byte-exact, next to the fallback page, every 15 minutes. Optional: the page still builds without it. |
| Worker | `functions/src/helpdesk/pack/cache.ts`, `edge/config.ts`, `supabase/functions/helpdesk/index.ts` | `HELPDESK_FALLBACK_PACK_URL` (https, or http for a local host). A worker that holds no pack and cannot reach the database (or cannot read the pack file) loads `<url>/<eventId>.json`, checks P1, P3, P4 with scope `public`, and records `PACK_FALLBACK_IN_USE`. It never replaces a pack the worker holds, and the next successful database check replaces it with the full pack, even at the same version. Personal questions still fail gracefully. Not wired for WhatsApp: that path stores every message in the database first. |

Tests: `pack.unit.test.ts` (public body, scope separation, cache fallback, switch back, refused files, unreachable host), `edge.unit.test.ts` (end to end through the handler; URL rules), `helpdesk-security.test.ts` (database: written with every build, served for the active version only, anonymous read).

**Verification on the real local stack (8 Nov 2026).** Migration `20261110000600` applied to the local database; functions served with `HELPDESK_FALLBACK_PACK_URL` pointing at a local copy of `_site/pack`, built by `scripts/build-static-fallback.mjs` from the running stack (the drill refreshes it before the outage, as the 15-minute Action does in production; `FALLBACK_OUT_DIR`).

- Drill HT-O04: 18 of 18 public answers during 120 s with the database container paused (`evidence/2026-11-07-failure-drills.md`; the file replaces the earlier failing run of the same day).
- Deterministic cold worker: a fresh Edge runtime container (no pack in memory) started with the database paused answered "Where is the drill venue?" from public pack v23. A personal question got a public FAQ answer, never personal data. After the database came back, the same worker switched to the full pack (v26) within 30 seconds.

Limits: the copy can be up to 15 minutes behind the active pack (the static build schedule), and a party controlling the static host could serve an older signed copy (still genuine, published content). Needs GitHub Pages (phase 5 owner action) and `HELPDESK_FALLBACK_PACK_URL` set on the `helpdesk` function. During an outage a personal question is answered only if it also matches a public answer; otherwise the worker cannot tell who is asking.

## 4. Not done, blocked or owner actions

| Item | Status | What is needed |
|---|---|---|
| Load tests HT-L1 to HT-L4, HT-L6 | Blocked (R-13) | The staging project at the production size, and a pool of synthetic users' tokens (the app path allows 30 requests a minute per identity). Then run `scripts/load-test.mjs` per scenario against staging. |
| HT-L5 | Not applicable | The AI step is off (HQ-01). |
| HT-O01 | Blocked (R-13) | Several Edge workers: staging. |
| HT-O07 | Owner action | Pro plan backups and a spare project. |
| HT-O02 | Rerun | After personal lookups are switched on. |
| Golden set, 100 or more questions per event | Blocked (HQ-16) | The organisers' real questions and approved answers. The runner exists from phase 3. |
| Screen reader pass (TalkBack, VoiceOver), text scaling, keyboard on web | Manual | A person on real devices; record it in `docs/helpdesk/evidence/` with the HDP-22 section 5 fields. |
| Local cleanup | Done 8 Nov 2026 | Vault entries, test secrets and the static test server removed; the local stack runs. |
