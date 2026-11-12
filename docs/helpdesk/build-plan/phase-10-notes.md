# Phase 10 notes: after the event

Started on 8 Nov 2026 against HDP-31 phase 10 ("Archive the event; retention jobs; review; template updates for the next event"; exit: a review document). Not committed.

The event runs 17 to 20 December, so the review itself is written then. Built here is what writes it, plus the two other after-event jobs that could be done without inventing anything: the retention register and the carry-over to the next event. **No deletion job was added**: the HDP-08 periods are still unapproved (HQ-11), and the only approved deletion remains the WhatsApp takeover purge (HQ-29).

## 1. What was built

| Item | Where | Notes |
|---|---|---|
| Event review | `packages/shared/src/helpdesk/review.ts`, `functions/src/content/helpdeskReview.ts` (`getEventReview`), `scripts/event-review.mts` | Built from what the Help Desk already counted (HDP-21): questions asked and answered per channel, the answers people reached, the topics nothing answered, feedback, the incidents with their blameless reviews (HDP-23 section 4), every mode switch with its reason, and the scan history. The script writes `docs/helpdesk/evidence/<date>-event-review.md`, ending in the decisions for the next event. Read-only. |
| Retention register | same operation, section 6 of the document | One line per store that outlives the event: what it holds, whether it is personal data, how many rows there are now, the oldest row, and the owner decision it waits for. It proposes no period and deletes nothing, and the document states the only deletion job that exists. A test asserts that `helpdesk.wa_takeover_purge` is still the only deletion function in the database. |
| Carry-over to the next event | `functions/src/events/index.ts` (`cloneContent`) | Cloning an event copied FAQs, Help Desk items, venues and event information, but not the golden set, so the next event started with none and its pack could not be activated in production (P6). The clone now carries the golden questions too, and remaps each expected answer id the same way the content ids are remapped (`faq_venue` → `faq_<new event>-venue`), so the set still points at the cloned answers. `createEvent` reports `goldenQuestions` in its result. |

## 2. Checks

- Tests: `functions/test/helpdesk-review.test.ts` (6, real migrations): the totals, channels, top answers, unmatched topics, feedback, incidents, mode switches and scans; an event where nothing happened; permission refused for a visitor; the register reports every store and counting deletes nothing; the only deletion job is the approved purge; the clone carries the golden set with ids remapped and leaves the finished event's own set alone. Full suite: functions 442, shared 75, mobile 137; typecheck, lint and Prettier clean.
- Real local stack (8 Nov 2026): the review script ran against this machine's real counters (160 questions, 135 answered, 4 safety routes shown, 2 topics to write) and the register listed eight stores with real row counts. An event was cloned through the api: `goldenQuestions: 1`, and the carried question's answer id became `faq_phase10-clone-test-drill-venue`, matching the cloned FAQ. The test event, its content and the generated report were removed afterwards.

## 3. Finding

**The review first reported "0 answered" against real data.** The totals were written against invented counter codes (`S12 DELIVERED`, `S10 REFUSED_*`, `S4 SAFETY_BLOCK`, `S11 HELPREQ_SENT`); the engine actually writes the reply outcome uppercased on S12 (`ANSWER`, `NOT_FOUND`, `REFUSAL`, …), `SAFETY_ROUTE_SHOWN` on S4 and `PASS` on S11. The unit tests passed because they seeded the same invented codes. Fixed against the real codes, and the test now seeds what the engine writes. A greeting, a feedback click and a WhatsApp rate-limit reply are not counted as questions; `error` is counted as asked but never as answered.

## 4. Not built, and why

- **Retention and deletion jobs.** Blocked: HQ-11 has not approved the periods, and inventing one would delete someone's data on a guess. The register is the input the owner needs; once the periods exist, each job is a scheduled function over the stores listed there.
- **Archiving the event.** Already possible: `updateEvent` sets the status to `archived`, the Help Desk refuses an archived event (S3 `EVENT_ARCHIVED`), and the health board stops listing it. Nothing worth adding.
- **Writing the review itself.** It is written after 20 December, from the script's output and the team's own words.

Release order (from the PR #13 incident): apply migrations `20261110000600` to `20261110000900` to the live project **before** merging, then deploy the functions, then build the app. Phase 10 adds no migration.
