# Phase 8 notes: launch

Started on 8 Nov 2026 against HDP-31 phase 8 ("Go live safely: launch checklist signed (HDP-26); change freeze; on-call rota; printed help numbers"; exit: a signed checklist). Not committed.

The phase ends with signatures, names and owner actions, none of which code can supply. Built here are the three parts that are tooling: the checklist itself, the health board the daily checklist needs, and the printed card.

## 1. What was built

| Item | Where | Notes |
|---|---|---|
| Launch checklist tracker | `scripts/launch-checklist.mts`, rules in `packages/shared/src/helpdesk/launch.ts` | Run with `npx tsx scripts/launch-checklist.mts`. Writes `docs/helpdesk/evidence/<date>-launch-checklist.md`: every HDP-26 box (L-01 to L-11, A-01 to A-07, N-01 to N-09, AI-01 to AI-04) with ticked, open or N/A, the responsible role, and the evidence or the reason, then section 5, the owner-action register (every open box grouped by who must act, with the evidence that closes it) and the sign-off. Ticks come from the evidence files in that folder (security tests by HT-S id, drills by HT-O id, staging load reports by scenario) and from the repository; with `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `ADMIN_TOKEN` it also reads the live pack readiness for L-01 to L-03 and A-02. **Launch readiness is a single rule, tested:** the header says READY only when no mandatory box is open, and the script exits 1 otherwise, so the checklist cannot report readiness while any acceptance criterion is open. A box marked N/A is never counted as ticked and never counted as a blocker.

**The four AI boxes (HDP-26 section 4) are N/A while the AI step is off**, each with its justification in the row: HQ-01 and CF-01, plus the checked evidence. The state is not assumed: the live scan's AI line decides when a token is given, otherwise the pack builder itself, which writes `aiStepEnabled: false` into every pack it builds. If either source says the AI step is on, all four become ordinary mandatory boxes waiting on the owner, and the checklist can no longer report READY without them. |
| Health board | `functions/src/content/helpdeskHealth.ts` (`getHelpdeskHealth`), `apps/mobile/src/features/admin/components/HelpdeskHealthScreen.tsx`, routes `helpdesk-health` in the admin, desk, faculty and lead groups | HDP-26 N-08 and the HDP-23 daily checklist. Read-only: the newest saved scan with every line (area, PASS/FAIL/SKIP, detail, who to call), its age with a warning past 60 minutes, failure codes in the last hour, and each event's active pack against its newest release. "Run scan" asks `helpdesk-ops` through the existing pg_net route. The on-call team no longer needs the ops secret or a terminal. Super Admin from More; faculty, desk and lead from Profile (the `approveHelpdeskContent` capability). |
| Printed help card | `scripts/build-static-fallback.mjs` → `_site/print.html` | Launch blocker L-09. Two identical cards per sheet, print styles in millimetres, black and white: event, the urgent-safety route and emergency guidance in a box, help numbers in large type, how to reach the Help Desk, pack version and build time. Built from `public.helpdesk_fallback` only, so it contains nothing that is not already published; a missing safety route prints as "not published yet" rather than being invented. |

Rename (phase 7 was not committed): the operation `runGoldenSet` is now `requestHelpdeskScan`, since the one scan serves both the golden set and the health board. The Golden set card still calls it as "Run golden set".

## 2. Checks

- Tests: `packages/shared/src/helpdesk/launch.test.ts` (6): ready only when every mandatory box is ticked; an N/A box neither makes it ready nor blocks it, and is not counted as progress; a row marked both N/A and done is still not counted; every open box reaches the register, unassigned ones included; the AI rows are N/A with a reason while the step is off and mandatory blockers when it is on. `functions/test/helpdesk-launch.test.ts` (3, against the real migrations): no scan yet, the newest scan with its lines plus last-hour failure codes and pack state, and permission refused for a visitor. Full suite: functions 423, shared 69, mobile 137; typecheck, lint and Prettier clean.
- Real local stack (8 Nov 2026): `getHelpdeskHealth` returned last night's real scan (13 lines, PASS, 744 minutes old) and pack v26 active; `requestHelpdeskScan` returned requested (nothing is sent locally, because the Vault entries were removed after the drills); the health screen showed the lines, the "run it again" warning and the packs card with no console errors; `print.html` was built from the live fallback and rendered; `launch-checklist.mts` ran with and without a live token (L-01 and L-02 tick from the live tracker).
- The checklist script was checked against the real evidence files: it read HT-S01 to HT-S18 PASS, HT-O02 INCONCLUSIVE, HT-O03 to HT-O05 PASS, HT-O01, HT-O06 and HT-O07 NOT RUN, and ticked A-03 to A-07, N-05 and N-06a accordingly.

## 3. Where the checklist stands (8 Nov 2026, from repository evidence only)

7 of 34 boxes tick; 27 open, 4 of which are the AI items that do not apply while the AI step is off (HQ-01).

| Waiting on | Boxes |
|---|---|
| Owner: paid project and staging (R-13) | L-08, L-11, N-01 to N-04a, N-06 (staging drills), N-09 |
| Owner and counsel | L-04 (privacy notice, OQ-16), L-05 (retention, HQ-11), L-06 (WhatsApp, HQ-14), L-07 (HQ-19), L-10 (risk signature) |
| Organisers (phase 7) | L-01, L-02, L-03, A-02 |
| Tech lead | A-01 (map HDP-02 Musts to tests), N-06b |
| Tester | N-07 (screen reader, text scaling) |
| Owner (HQ-17) | N-08: the board exists; who is on call and where alerts go is still open |
| Repository owner | L-09: GitHub Pages for the static fallback and the printed card |

## 4. Not built, and why

- **Change freeze (HDP-25 section 3).** A process rule from one week before the event: only urgent fixes, each approved by the incident lead. Enforcing it in code would be a new feature nobody has asked for; it belongs in the branch protection and the team's agreement.
- **On-call rota (HDP-23 section 1).** Names and phone numbers, per event, deliberately not in the repository.
- **Event-day preflight script (HDP-23 section 2).** Offered and not chosen; the health board covers the scan part of that checklist.

Release order (from the PR #13 incident): apply migrations `20261110000600` and `20261110000700` to the live project **before** merging, then deploy the functions, then build the app.
