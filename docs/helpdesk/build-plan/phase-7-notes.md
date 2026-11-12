# Phase 7 notes: event content (tooling)

Started on 8 Nov 2026 against HDP-31 phase 7 ("Organisers supply contacts, safety route, answers, owners; content approved and published; golden set updated"; exit: pack readiness tracker complete, HDP-14 section 5). Not committed.

The content itself comes from the organisers (HQ-09, HQ-10, HQ-16). Nothing in this phase writes event facts or answers. The owner chose three tools so the organisers' content can go in, be checked and be approved.

## 1. What was built

| Item | Where | Notes |
|---|---|---|
| Categories, templates, tracker types | `packages/shared/src/helpdesk/readiness.ts` | HDP-14 categories 1 to 20, the categories launch needs (1 to 11, 15, 16, 19, 20), golden minimum 100, the CSV templates, result types. |
| Organisers' answers import | `functions/src/content/helpdeskTools.ts` (`importHelpdeskAnswers`) | The HDP-14 section 2 sheet as CSV (headers matched without case or punctuation; Hindi and Odia columns ignored, English only, OS-31). Every row becomes a **draft**; an approver publishes each one (HDP-13). Never touches a published or withdrawn answer, or an id of another event. Rejects a row with its number and reason (no answerId, category outside 1 to 20, empty answer, unknown audience, time-sensitive without "valid until"); warns when a row has fewer than 3 question variants, no source or no owner. Audience words: public, participant, volunteer, jury, speaker, staff (faculty, desk and lead map to staff). A date in "valid until" means the end of that day in IST. Up to 500 rows. One audit row per import. |
| Golden set import | same file (`importGoldenQuestions`) | Columns id, question, channel, audience, expect, answerId; adds or updates by id, or replaces the whole set (refused while any row is rejected). Warns when the expected answerId is not published for the event. No more raw SQL for the golden set. Migration `20261110000700_golden_audiences.sql` lets golden questions use the jury and speaker audiences. |
| Run the golden set | same file (`requestHelpdeskScan`, named `runGoldenSet` until phase 8) | Asks `helpdesk-ops` for a scan (`helpdesk.call_ops('scan')`, pg_net), which runs the security and event golden sets on the active pack and saves the result in `helpdesk.scan_runs`. |
| Readiness tracker | same file (`getHelpdeskReadiness`), `scripts/readiness-report.mjs` | HDP-14 section 5 computed from the database: event dates, content owners on every published answer, support contacts with a phone or e-mail, safety route and emergency guidance, languages, registration link, published answers for each required category, golden set of 100 or more passing in a scan run after its last change, and an active pack with no rejected newer release. The script writes `docs/helpdesk/evidence/<date>-readiness.md` and exits 1 while not ready. |
| Admin screen | `apps/mobile/src/features/admin/components/HelpdeskContentTools.tsx` | Content → AI Help Desk (Super Admin and content approvers): Pack readiness card, answers import with template download, golden set import (add or replace), template download and "Run golden set". |

Refactor: the Help Desk item write (insert plus history) moved into `writeHelpdeskItem` in `helpdeskContent.ts`, used by `saveHelpdeskItem` and the import.

## 2. Checks

- Tests: `functions/test/helpdesk-content-tools.test.ts` (10, against the real migrations): drafts only and no pack rebuild, per-row rejections and warnings, drafts updated but published answers untouched, header and permission refusals, golden add, update, replace and validation, readiness for an empty event and for a complete one, golden run request.
- Full suite: functions 420, shared 69, mobile 137; typecheck, lint and Prettier clean.
- Real local stack (8 Nov 2026): migration applied; the four operations called through the `api` function as Super Admin (one answer row created, one rejected for category 99; one golden question created; golden run requested); the report script printed the tracker; the probe rows were deleted afterwards. The web build shows the three cards under Content → AI Help Desk with the live tracker.

## 3. Findings

- **Event dates.** The tracker shows the database's event dates: 18 to 20 December 2026, with 17 December as the pre-event day ("Welcome dinner"). The owner stated 17 to 20 December (OS-24) and HDP-14 section 6.2 lists the same difference on the public site. Decide whether 17 December is an event day or the pre-event day; changing it is an Events screen edit, not code.
- **Existing console warning.** On the web build, a Help Desk item card that can be withdrawn nests the Withdraw button inside the pressable card (a `<button>` inside a `<button>`). It predates this phase.

## 4. Owner and organiser actions (the phase exit)

| Item | Who | How |
|---|---|---|
| Content owners per category (OQ-25) | Owner | Named in the Owner column of the sheet; the tracker counts published answers without one. |
| Support contacts (OQ-24, HQ-10), safety route (OQ-31) | Organisers, approved by the owner | Content → Event info. |
| Registration link | Organisers | Events screen. |
| Answers for categories 1 to 11, 15, 16, 19, 20 (HQ-16) | Organisers fill the template; approvers publish | Content → AI Help Desk → Import organisers' answers, then open each draft and publish. |
| Golden set of 100 or more | Testing role, once answers exist | Golden set card, then "Run golden set". In production a pack without event golden questions is not activated (P6). |
| Evidence | Whoever signs off | `node scripts/readiness-report.mjs` against the event project when the tracker shows ready. |

Release order (from the PR #13 incident): apply migrations `20261110000600` and `20261110000700` to the live project **before** merging this work, then deploy the functions, then build the app.
