# 31 · Implementation Plan and Phases

> Generated from `helpdesk-docs/ISF_AI_Help_Desk_Pack_v0.3_2/HDP-31_Implementation_Plan.docx` by `scripts/convert-helpdesk-docs.py`. The .docx is authoritative; do not edit this copy.

*ISF AI Help Desk document pack*

| **Document** | **HDP-31 Implementation Plan (from review to launch)** |
|---|---|
| Version | 0.3 draft for team review, 7 November 2026 |
| Reusable | Yes; phase content repeats for each event from phase 7 onward |
| Status | **Proposed.** The event dates are 17–20 December 2026 (owner-stated, OS-24). The week dates below are a suggestion; timings and detailed schedules are pending from the owner (OS-25) |

## 1. Phases

| **Phase** | **Goal** | **Main work** | **Depends on** | **Exit criteria (evidence)** |
|---|---|---|---|---|
| 0. Review and decisions | Team agrees the pack | Teammate reviews the pack (the approach is already approved, OS-28). Decided by the owner on 7 Nov: WhatsApp rule, meaning of 3,000, English only, costs funded. Still open and **not blocking**: HQ-01 (AI on or off; default off), HQ-19 (SF-1) | This pack | Decisions recorded in HDP-28 |
| 1. Backend baseline | Known-good starting point | R-00 (CI green), R-06 (Help Desk schema, role, bucket, cron), R-11 (trace IDs) | Phase 0 | CI green; role isolation test passes |
| 2. Content and contract | Backend can produce the JSON file | R-02, R-03 (content model, safety route), R-01 (pack builder), R-04 (lookup), R-05 (help-request source); pack schema in packages/shared | Phase 1 | Contract tests pass on both sides; a test file under 2 MB is produced |
| 3. Help Desk engine | Answers from the file | Stages S1 to S12 and P1 to P7 in functions/src/helpdesk/ with its own bundle; helpdesk and helpdesk-ops functions; golden runner; batched counters; scan | Phase 2 | Unit and golden tests pass; scan reports real results |
| 4. Channels | Same engine everywhere | App “Ask” screen (inside visitor Help tab, and per role); website help page or widget with bot check; helpdesk-whatsapp with queue, sweeper and sender; staff takeover view | Phase 3; Meta account (HQ-14); website owner (HQ-15) | Channel tests pass; Meta test number works |
| 5. Platform readiness | Backend ready for event load | R-07 (events in the database), R-08 (roles), R-09 (Realtime budget), R-10 (privacy), R-13 (Pro plan, size, staging), R-15 (static fallback outside Supabase) | Phases 1–4 | Second test event created with no code change; fallback page works with Supabase off |
| 6. Proof | Evidence for every non-negotiable | Security tests HT-S01 to HT-S18; drills HT-O01 to HT-O07; load tests HT-L1 to HT-L4 and HT-L6; accessibility; golden set ≥ 100 questions for the event | Phase 5; organiser content | All pass with evidence (HDP-22, HDP-30 section 3) |
| 7. Event content | Real answers | Organisers supply contacts, safety route, answers, owners (HQ-09, HQ-10, HQ-16); content approved and published; golden set updated | Organisers | Pack readiness tracker complete (HDP-14) |
| 8. Launch | Go live safely | Launch checklist signed (HDP-26); change freeze; on-call rota; printed help numbers | Phases 6–7 | Signed checklist |
| 9. Event days | Run | Event-day runbook (HDP-23) | Phase 8 | Incident log |
| 10. After the event | Close and improve | Archive the event; retention jobs; review; template updates for the next event | Phase 9 | Review document |

## 2. Suggested timeline (if the event is 17–20 December 2026)

| **Week starting** | **Phases** |
|---|---|
| 9 Nov | 0 (review and decisions), 1 |
| 16 Nov | 2, start 3 |
| 23 Nov | 3, 4; organisers start content (7) |
| 30 Nov | 5 and 6: load tests and drills complete by 3 Dec, two weeks before the event (HDP-15) |
| 7 Dec | 7 complete; 8: launch checklist signed, change freeze from 10 Dec |
| 14 Dec | Final checks; event days 17–20 Dec (9) |
| 21 Dec | 10 |

This is tight. If any phase slips, the safe order of cuts is: AI step stays off (already the default); WhatsApp personal answers stay off (already the default); website uses the hosted help page (option A) instead of a widget; extra languages wait. **Never cut:** safety route, privacy, security tests, load tests, fallbacks.

## 3. Who does what (roles, not names; HQ-17)

| **Workstream** | **Owns** |
|---|---|
| Backend (ISFApp) | R-00 to R-15 |
| Help Desk engine | Stages, pack loader, scan, counters, golden runner |
| App and website | Ask screen, website page or widget, fallbacks |
| WhatsApp and operations | Meta setup, webhook, queue, sender, monitoring, runbook |
| Content (organisers) | Answers, contacts, safety route, approvals |
| Testing | Golden sets, security tests, load tests, drills, evidence |
| Owner | Decisions, budget, sign-offs |

## 4. Working with AI coding tools (OS-16)

One stage or work item per brief, with its section of this pack and its tests; tests for guardrails, permissions and the contract written first; every change reviewed by a person before merge; no secrets or real personal data in prompts; ISFApp’s CI must stay green. Briefs are kept as Markdown files next to the code.
