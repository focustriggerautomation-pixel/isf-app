# Launch checklist (HDP-26), 2026-11-08

Filled in by `scripts/launch-checklist.mts` from the evidence in this folder and the repository.
A box is ticked only with the evidence named next to it. Sign the copy in section 5 when every
mandatory box is ticked; a box marked N/A carries the reason and is never a blocker.

| | |
|---|---|
| Date | 2026-11-08T09:52:48.647Z |
| Code version | 86ee620 (with uncommitted changes) |
| Readiness source | live tracker at http://localhost:54321 |
| Security report | 2026-11-08-security-tests.md |
| Drill report | 2026-11-08-failure-drills.md |
| Load reports | none |
| AI step | off: section 4 is N/A (live scan 2026-11-08T09:52Z, AI line: disabled) |
| **Launch readiness** | **NOT READY**: 9 of 30 mandatory boxes ticked, 21 open, 4 N/A |

## 1. Launch blockers (organiser and legal)

| # | Item | Done | Owner | Evidence or reason |
|---|---|---|---|---|
| L-01 | At least one published official support route | ☑ | — | 1 contact(s) with a phone or e-mail (live tracker) |
| L-02 | Published urgent-safety route | ☑ | — | Safety route and emergency guidance are set (live tracker) |
| L-03 | Content owners and approver named | ☐ | Owner (OQ-25) | 9 of 9 published answers have no owner (live tracker) |
| L-04 | Privacy notice and consent text approved | ☐ | Owner and counsel | OQ-16: the notice text in the app is a placeholder |
| L-05 | Retention periods set | ☐ | Owner | HQ-11: only the approved HQ-29 takeover purge exists; no other deletion job |
| L-06 | WhatsApp Business account verified, number live, templates approved | ☐ | Owner | HQ-14: built against a mock; the channel stays closed without its secrets |
| L-07 | Owner decisions recorded (HQ-01, HQ-07, HQ-19) | ☐ | Owner | HQ-01: live scan 2026-11-08T09:52Z, AI line: disabled; record HQ-19 in HDP-28 |
| L-08 | Paid Supabase plan at the proven size, Realtime add-on, backups, spend settings | ☐ | Owner | R-13: also blocks the load tests (N-01 to N-04a) |
| L-09 | Static fallback live; app fallback bundled; help numbers and safety route printed | ☐ | Repository owner (GitHub Pages) and the event team (printing) | Printed card built by scripts/build-static-fallback.mjs (_site/print.html); drill HT-O06 NOT RUN; Pages still to enable |
| L-10 | Owner signs acceptance of the single-point-of-failure risk (P-05) | ☐ | Owner | Signature in section 5 of this checklist |
| L-11 | Backend readiness R-00 to R-11, R-13, R-15 and R-14 done, CI green | ☐ | Owner (R-13) | R-00 to R-12, R-14 and R-15 built (phases 1 to 5); R-13 is the paid project |

## 2. Functional acceptance

| # | Item | Done | Owner | Evidence or reason |
|---|---|---|---|---|
| A-01 | Every Must requirement in HDP-02 has a passing test | ☐ | Tech lead | Map HDP-02 Musts to tests by hand; the suite is green |
| A-02 | Golden set meets the owner's thresholds on all channels | ☐ | Testing role and content approver | 1 of 100 golden questions (live tracker) |
| A-03 | Same neutral reply for existence questions on public channels | ☑ | — | HT-S05 PASS (2026-11-08-security-tests.md) |
| A-04 | Help-request preview equals what is sent; secrets withheld | ☑ | — | HT-S11 PASS, HT-S13 PASS |
| A-05 | Feedback accepts no free text | ☑ | — | HT-S07 PASS |
| A-06 | Cross-event isolation | ☑ | — | HT-S16 PASS |
| A-07 | Every enabled language has safety, contacts, disclosure, templates | ☑ | — | English only at launch (OS-31); pack rules P5: HT-S10 PASS |

## 3. Non-functional acceptance

| # | Item | Done | Owner | Evidence or reason |
|---|---|---|---|---|
| N-01 | HT-L1 sustained 3,000 active users | ☐ | Owner (R-13 staging project) | No staging load report; a local run is not evidence (HDP-30 P-04) |
| N-02 | HT-L2 burst 3,000 in flight | ☐ | Owner (R-13 staging project) | No staging load report; a local run is not evidence (HDP-30 P-04) |
| N-03 | HT-L3 WhatsApp burst | ☐ | Owner (R-13 staging project) | No staging load report; a local run is not evidence (HDP-30 P-04) |
| N-04 | HT-L4 failure under load | ☐ | Owner (R-13 staging project) | No staging load report; a local run is not evidence (HDP-30 P-04) |
| N-04a | HT-L6 cold starts, connection-limit burst, log volume | ☐ | Owner (R-13 staging project) | No staging load report; a local run is not evidence (HDP-30 P-04) |
| N-05 | Security tests HT-S01 to HT-S14 | ☑ | — | 2026-11-08-security-tests.md (2026-11-08) |
| N-06 | Drills HT-O01 to HT-O07 | ☐ | Owner (R-13 staging and spare project) | HT-O01 NOT RUN, HT-O02 INCONCLUSIVE, HT-O03 PASS, HT-O04 PASS, HT-O05 PASS, HT-O06 NOT RUN, HT-O07 NOT RUN |
| N-06a | Security tests HT-S15 to HT-S18 | ☑ | — | HT-S15 PASS, HT-S16 PASS, HT-S17 PASS, HT-S18 PASS |
| N-06b | HDP-30 section 3 "no problems from the Help Desk" measures met | ☐ | Tech lead | Needs the load reports (N-01 to N-04a) and the staging drills |
| N-07 | Accessibility checks on app and website widget | ☐ | Tester | Contrast test in the suite (apps/mobile/src/theme/contrast.test.ts); screen-reader and text-scaling passes are manual |
| N-08 | Scan and health board working; alerts routed to named people | ☐ | Owner (HQ-17 names) | Health board built (Help Desk health screen); who is on call is still open |
| N-09 | Backups restored once successfully | ☐ | Owner (R-13) | HT-O07 NOT RUN |

## 4. If an AI step is enabled (only after HQ-01)

| # | Item | Done | Owner | Evidence or reason |
|---|---|---|---|---|
| AI-01 | Owner's written amendment of D-016a / D-016c recorded | N/A | — | Not applicable: the AI step is off (HQ-01, CF-01; live scan 2026-11-08T09:52Z, AI line: disabled). It applies the moment a pack switches it on. |
| AI-02 | Provider agreement and privacy review | N/A | — | Not applicable: the AI step is off (HQ-01, CF-01; live scan 2026-11-08T09:52Z, AI line: disabled). It applies the moment a pack switches it on. |
| AI-03 | HT-L5 and AI golden tests pass; kill switch tested | N/A | — | Not applicable: the AI step is off (HQ-01, CF-01; live scan 2026-11-08T09:52Z, AI line: disabled). It applies the moment a pack switches it on. |
| AI-04 | Label and disclosure re-approved (CF-02) | N/A | — | Not applicable: the AI step is off (HQ-01, CF-01; live scan 2026-11-08T09:52Z, AI line: disabled). It applies the moment a pack switches it on. |

## 5. Owner-action register

Everything still open, by the person or team who has to act. The event cannot launch until every line is closed.

### Owner (OQ-25) (1)

| # | Requirement | Evidence needed to close it | Status |
|---|---|---|---|
| L-03 | Content owners and approver named | 9 of 9 published answers have no owner (live tracker) | Open |

### Owner and counsel (1)

| # | Requirement | Evidence needed to close it | Status |
|---|---|---|---|
| L-04 | Privacy notice and consent text approved | OQ-16: the notice text in the app is a placeholder | Open |

### Owner (5)

| # | Requirement | Evidence needed to close it | Status |
|---|---|---|---|
| L-05 | Retention periods set | HQ-11: only the approved HQ-29 takeover purge exists; no other deletion job | Open |
| L-06 | WhatsApp Business account verified, number live, templates approved | HQ-14: built against a mock; the channel stays closed without its secrets | Open |
| L-07 | Owner decisions recorded (HQ-01, HQ-07, HQ-19) | HQ-01: live scan 2026-11-08T09:52Z, AI line: disabled; record HQ-19 in HDP-28 | Open |
| L-08 | Paid Supabase plan at the proven size, Realtime add-on, backups, spend settings | R-13: also blocks the load tests (N-01 to N-04a) | Open |
| L-10 | Owner signs acceptance of the single-point-of-failure risk (P-05) | Signature in section 5 of this checklist | Open |

### Repository owner (GitHub Pages) and the event team (printing) (1)

| # | Requirement | Evidence needed to close it | Status |
|---|---|---|---|
| L-09 | Static fallback live; app fallback bundled; help numbers and safety route printed | Printed card built by scripts/build-static-fallback.mjs (_site/print.html); drill HT-O06 NOT RUN; Pages still to enable | Open |

### Owner (R-13) (2)

| # | Requirement | Evidence needed to close it | Status |
|---|---|---|---|
| L-11 | Backend readiness R-00 to R-11, R-13, R-15 and R-14 done, CI green | R-00 to R-12, R-14 and R-15 built (phases 1 to 5); R-13 is the paid project | Open |
| N-09 | Backups restored once successfully | HT-O07 NOT RUN | Open |

### Tech lead (2)

| # | Requirement | Evidence needed to close it | Status |
|---|---|---|---|
| A-01 | Every Must requirement in HDP-02 has a passing test | Map HDP-02 Musts to tests by hand; the suite is green | Open |
| N-06b | HDP-30 section 3 "no problems from the Help Desk" measures met | Needs the load reports (N-01 to N-04a) and the staging drills | Open |

### Testing role and content approver (1)

| # | Requirement | Evidence needed to close it | Status |
|---|---|---|---|
| A-02 | Golden set meets the owner's thresholds on all channels | 1 of 100 golden questions (live tracker) | Open |

### Owner (R-13 staging project) (5)

| # | Requirement | Evidence needed to close it | Status |
|---|---|---|---|
| N-01 | HT-L1 sustained 3,000 active users | No staging load report; a local run is not evidence (HDP-30 P-04) | Open |
| N-02 | HT-L2 burst 3,000 in flight | No staging load report; a local run is not evidence (HDP-30 P-04) | Open |
| N-03 | HT-L3 WhatsApp burst | No staging load report; a local run is not evidence (HDP-30 P-04) | Open |
| N-04 | HT-L4 failure under load | No staging load report; a local run is not evidence (HDP-30 P-04) | Open |
| N-04a | HT-L6 cold starts, connection-limit burst, log volume | No staging load report; a local run is not evidence (HDP-30 P-04) | Open |

### Owner (R-13 staging and spare project) (1)

| # | Requirement | Evidence needed to close it | Status |
|---|---|---|---|
| N-06 | Drills HT-O01 to HT-O07 | HT-O01 NOT RUN, HT-O02 INCONCLUSIVE, HT-O03 PASS, HT-O04 PASS, HT-O05 PASS, HT-O06 NOT RUN, HT-O07 NOT RUN | Open |

### Tester (1)

| # | Requirement | Evidence needed to close it | Status |
|---|---|---|---|
| N-07 | Accessibility checks on app and website widget | Contrast test in the suite (apps/mobile/src/theme/contrast.test.ts); screen-reader and text-scaling passes are manual | Open |

### Owner (HQ-17 names) (1)

| # | Requirement | Evidence needed to close it | Status |
|---|---|---|---|
| N-08 | Scan and health board working; alerts routed to named people | Health board built (Help Desk health screen); who is on call is still open | Open |

## 6. Sign-off

Sign only when the table above says **READY**. Today: **NOT READY**.

| Role | Name | Date | Signature |
|---|---|---|---|
| Owner |  |  |  |
| Tech lead |  |  |  |
| Content approver |  |  |  |
| Security owner |  |  |  |
