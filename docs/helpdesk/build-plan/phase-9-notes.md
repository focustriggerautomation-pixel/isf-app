# Phase 9 notes: event days

Started on 8 Nov 2026 against HDP-31 phase 9 ("Event days: run; event-day runbook HDP-23"; exit: an incident log). Not committed.

The event is 17 to 20 December, so the phase cannot be run now. Built here are the three things the on-call team needs on the day, and the log the phase ends with.

## 1. What was built

| Item | Where | Notes |
|---|---|---|
| Running modes | `packages/shared/src/helpdesk/modes.ts`, migration `20261110000800_helpdesk_modes.sql`, `functions/src/helpdesk/pack/mode.ts`, `engine/pipeline.ts`, `functions/src/content/helpdeskEventDays.ts` (`setHelpdeskMode`) | HDP-11 section 4. **Normal**: every level. **Predefined only**: L0 safety, L1 approved answers and the contacts; no search, no personal lookup, no AI (playbook P4, FM-13). **Contacts only**: nothing from the pack, only the urgent-safety route and the published contacts (playbook P6, and the WhatsApp cost cap). The guards (refusals, off-topic, secrets) and the safety route work in every mode. The mode lives in `helpdesk.runtime_modes`, not in the pack, so a switch needs no publish, no pack build and no deploy, and works while publishing is broken. Workers re-read it at most every 30 seconds and **wait** for that read, so no request is answered with a stale mode. Switched by Super Admin only, with a reason, audited as `helpdesk.mode_set`; shown to the whole on-call team on the health board. |
| Incident log | migration `20261110000900_helpdesk_incidents.sql`, `saveHelpdeskIncident` and `listHelpdeskIncidents`, `apps/mobile/src/features/admin/components/HelpdeskIncidents.tsx` | The phase's exit criterion. One row per incident with the HDP-23 playbook (P1 to P7 or other), severity, the trace ID the report came with, the pack version, the mode in use, what was done, and the blameless review (HDP-23 section 4). Statuses open → resolved → reviewed; the database refuses "reviewed" without a review, and the screen marks a review more than 3 days late as overdue. No message text and no personal data. Readable by Super Admin and the content approvers, writable only through the api, every save audited. |
| Event-day preflight | `scripts/event-day-preflight.mts` | The HDP-23 section 2 checklist two hours before doors open, as one command: run the scan (with the ops secret) or read the last one, the running mode, the active pack against the newest release, failure codes in the last hour, the safety route and support contacts, ten public questions pre-warmed through the public channel, the safety question (which must come back with the route), and the static fallback page. A check that cannot run says SKIP, never PASS. Writes `docs/helpdesk/evidence/<date>-event-day-preflight.md` and exits 1 on any FAIL. |

The health board (phase 8) now shows the mode, its reason and when it was set, and carries the mode switch and the incident log, so the on-call screen is one screen.

## 2. Checks

- Tests: `functions/test/helpdesk/modes.unit.test.ts` (7): each mode's ladder, safety and guards in every mode, no lookup call in a restricted mode, and the stage code `MODE_CONTACTS_ONLY` in the log. `functions/test/helpdesk-event-days.test.ts` (6, real migrations): the switch, its audit row, Super Admin only and the reason required, the incident log's statuses and refusals, no access for a visitor through the api or the table, and the 3-day review deadline. Full suite: functions 436, shared 75, mobile 137; typecheck, lint and Prettier clean.
- Real local stack (8 Nov 2026): migrations applied, pack rebuilt and activated (v27). Switched normal → contacts only → normal through the api with the functions served locally: in contacts only, "Is there car parking?" returned the unavailable reply with the safety route and contacts, and the same question answered normally again 30 seconds after the switch back. An incident was opened and reviewed through the api (timestamps set by the database). The preflight script ran green except for one real FAIL it was right to report (see section 3). The health screen showed the scan, the mode card and the incident, with no console errors. Afterwards the test incident, the mode row and the local secrets were removed.

## 3. Findings

- **The mode used to lag by one request per worker.** The first check on the real stack showed a restricted mode taking effect only on the *second* request after the 30-second window, because the refresh ran in the background like the pack's. For an incident switch that is one answer too many, so the mode read now blocks that one request. Fixed and re-checked.
- **A stale pack on the second local event.** The scan reports `FILE … PACK_HMAC_INVALID` for `isf-summit-2027`, the test event created in phase 5: its pack was signed with a secret from an earlier session. A local artefact, not a code fault, and a good demonstration that the preflight fails loudly when any event's pack cannot be verified.

## 4. Not built, and why

- **Automatic mode switching** (FM-13 switches to predefined only when a safety or refusal golden test fails in production): the switch now exists, but nothing flips it by itself. Wiring the scan to switch modes without a person deciding is a change to how the Help Desk behaves under failure, and it needs the owner's word (HQ-17 names the on-call roles first).
- **On-call rota and alert routing** (HDP-23 section 1, HDP-21 section 7): names and phone numbers, per event, still open (HQ-17).
- **Running the event-day checklist itself**: 17 to 20 December. Each run leaves its own dated record from the preflight script.

Release order (from the PR #13 incident): apply migrations `20261110000600` to `20261110000900` to the live project **before** merging, then deploy the functions, then build the app.
