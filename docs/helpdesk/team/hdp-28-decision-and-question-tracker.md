# 28 · Decision and Open-Question Tracker

> Generated from `helpdesk-docs/ISF_AI_Help_Desk_Pack_v0.3_2/HDP-28_Decision_and_Question_Tracker.docx` by `scripts/convert-helpdesk-docs.py`. The .docx is authoritative; do not edit this copy.

*ISF AI Help Desk document pack*

| **Document** | **HDP-28 Decision and Open-Question Tracker** |
|---|---|
| Version | 0.3, 7 November 2026 |
| Reusable | Yes; one tracker for the platform, event-specific rows marked |
| Rule | Statuses change only on the owner’s explicit approval. Owners are the groups the sources name; no individual is named because no source names one |

## 1. Owner-stated requirements (Confirmed by owner statement, 6 and 7 Nov 2026)

OS-01 to OS-37 as listed in HDP-01 section 3 (OS-23 to OS-37 added 7 Nov 2026). OS-18 (one backend on ISFApp), OS-19 (missing pieces will be built), OS-20 (minimise trade-offs), OS-21 (no problems raised from the Help Desk) and OS-22 (start-to-end coverage) were added in version 0.2.

## 2. Proposed decisions

| **ID** | **Decision** | **Document** | **Status** | **Next action** |
|---|---|---|---|---|
| HD-01 | One engine, three channel adapters | 05 | Proposed | Team review |
| HD-02 | Answer ladder L0 to L5 with the AI step switched off | 07 | Proposed | Depends on HQ-01 |
| HD-03 | Versioned JSON file written to Storage on every publish; Help Desk validates and activates; last good file kept | 06 | Proposed (approach is OS-13) | Team review |
| HD-04 | **Changed in v0.2:** the Help Desk is an isolated module inside the one backend (own functions, schema, folder, bundle, counters; no access to business tables) | 05 | Proposed (backend choice is OS-18) | Team review |
| HD-05 | Trace IDs, stage codes, scan, golden tests | 21 | Proposed | Team review |
| HD-06 | Fallback modes and fallback content | 11 | Proposed | Team review |
| HD-07 | WhatsApp: verify signature, store first, reply 200, answer in background, sender within rate, sweeper; **OTP-verified anyone, public information only, never registration data (OS-35)** | 09 | Proposed (rule is owner-stated) | Team review; OTP delivery channel at phase 4 (HQ-26) |
| HD-08 | Website: same engine, public-only path, bot check, origin check, short-lived anonymous token; hosted help page or widget | 09 | Proposed | HQ-15 |
| HD-09 | 3,000 simultaneous Help Desk bot requests (OS-29): pass sustained and burst tests; WhatsApp replies bounded by Meta | 04, 10 | Proposed test design; meaning owner-stated | None |
| HD-10 | **Changed in v0.2:** stack is ISFApp’s (TypeScript, Supabase Postgres, Auth, Storage, Edge Functions, pg_cron, shared zod schemas) | 05 | Proposed (follows OS-18) | Team review |
| HD-11 | Multi-event isolation by event ID; one WhatsApp number asks which event | 07, 08 | Proposed | R-07 |
| HD-12 | Languages as approved per-language content; no live machine translation. **English only at launch (OS-31)** | 06, 07 | Proposed; launch language owner-stated | None |
| HD-13 | Safety route deterministic, first and persistent | 07, 17 | Restates D-015f **[C]** | None |
| HD-14 | Audience-based behaviour mapped to ISFApp roles and planned roles | 02 | Proposed | HQ-05 |
| HD-15 | Code in functions/src/helpdesk/, own bundle; only the JSON schema shared | 05, 24 | Proposed | Team review |
| HD-16 | Rules for building with AI coding tools | 27, 31 | Proposed | Team review |
| HD-17 | One backend: ISFApp’s Supabase project | 05 | **Owner-stated (OS-18)** | None |
| HD-18 | Help Desk reaches the database through Supabase’s data API and Storage, not direct connections | 05, 30 | Proposed | Team review |
| HD-19 | Batched counters and a failure table instead of per-request logs | 21, 30 | Proposed | Team review |
| HD-20 | Fallback content outside Supabase (page refreshed every 15 minutes) plus app bundle and print | 11, 30 | Proposed | Team review |
| HD-21 | Event project on Pro with compute size chosen by load tests; staging project for tests | 10, 29 | Proposed; costs funded (OS-32) | None |
| HD-22 | Pre-built search index and 2 MB cap per JSON file | 06, 30 | Proposed | Team review |

## 3. Open questions

| **ID** | **Question** | **Owner group** | **Status** | **Safe default meanwhile** |
|---|---|---|---|---|
| HQ-01 | AI: keep D-016a (no AI at launch) or amend D-016a/D-016c? (CF-01) | Owner (+ legal) | Open | AI step built but off |
| HQ-02 | Label “Event Help Desk” or “AI Help Desk”? (CF-02) | Owner | **Closed 7 Nov:** **“AI Help Desk”** **(OS-26)** | Owner to record the D-017c amendment; disclosure wording avoids claiming AI answers while AI is off |
| HQ-03 | WhatsApp personal answers and help requests for linked numbers? (CF-03) | Owner | **Closed 7 Nov (OS-27, OS-35):** never personal data on WhatsApp; OTP-verified anyone; public only | None |
| HQ-04 | Who approved the FRS; is it the parent requirements document? (CF-04) | Owner / ISF | **Closed 7 Nov (OS-28):** teammate approved the approach; no formal PRD exists | FRS items remain Proposed inputs |
| HQ-05 | Final role list: which roles the team adds to ISFApp; does a “teacher” role exist? (CF-05) | Owner | Open | Audience mapping in HDP-02 |
| HQ-06 | Meaning of “3,000 concurrent” (FRS Q1) | Owner | **Closed 7 Nov (OS-29):** 3,000 simultaneous Help Desk bot requests, not app users | HT-L2 is the pass line; HT-L1 also run |
| HQ-07 | AI provider, processing location, cost cap; Meta AI-provider terms | Owner, legal | Open; **owner will confirm when implementation requires it (OS-30)** | No provider; AI step off |
| HQ-08 | Languages at launch | Owner | **Closed 7 Nov (OS-31):** English only | Other languages later, each approved |
| HQ-09 | Content owners and approver (OQ-25) | Organisers | Blocked | Only approved content used |
| HQ-10 | Support contacts (OQ-24), urgent-safety route (OQ-31), human support process (OQ-27) | Organisers | Blocked | Launch blocked; nothing invented |
| HQ-11 | Retention periods and DPDP obligations (OQ-16, FRS Q4) | ISF, counsel | Blocked | Shortest periods in HDP-08 and HDP-18 |
| HQ-12 | Budget for the Supabase plan, compute size, Realtime add-on, staging project | Owner | **Closed 7 Nov (OS-32):** costs funded as needed | Plan and size chosen by load tests |
| HQ-13 | Registration import from the Google Form: CSV upload or import API? | Owner, organisers | Partly closed 7 Nov: registration data is stored in the database (OS-33). Import method still open, **asked at the time R-05 and the import are built** | Help Desk only links to the form |
| HQ-14 | WhatsApp Business account, number, Meta verification, budget and consent wording (OQ-40) | ISF | Open | WhatsApp channel not launched |
| HQ-15 | Website owner: hosted help page link (option A) or widget (option B); bot-check provider (CF-14) | Owner, website owners | Open | Option A |
| HQ-16 | Startup Jathara 2026 facts (dates, venue, schedule, food, travel, rules) | Organisers | Blocked | No answers written |
| HQ-17 | Who operates the Help Desk on event days and holds the switches (OQ-42) | Owner | Open | Roles in HDP-23 and HDP-31 |
| HQ-18 | Could any participant be under 18? (OQ-17) | Organisers | Open | Treat as possible |
| HQ-19 | SF-1: confirm the 17 Help Desk decisions D-014j to D-017c remain Confirmed | Owner | Open | Kept as recorded |
| HQ-20 | Volunteer assignment rules for lookups (OQ-02, OQ-08, OQ-18) | College / organisers | Blocked | No assignment details disclosed |
| HQ-21 | Outcome release rules (OQ-29, OQ-20) | Organisers | Blocked | No outcomes shown |
| HQ-22 | Approve the first list of lookups (HDP-06 section 8) | Owner | Open | List as proposed |
| HQ-23 | WhatsApp consent separate from phone verification; opt-out wins (CF-08, CF-09) | Owner, FRS authors | Open | As in HDP-18 |
| HQ-24 | Share ISFApp’s source specification (25 Oct 2026) and confirm which document wins on conflicts (CF-15) | Owner | Open | Owner statements, then Confirmed workbook decisions, then ISFApp code |
| HQ-25 | Event dates | Organisers | **Closed 7 Nov (OS-24):** 17–20 December 2026. Timings and detailed schedules pending from the owner (OS-25) | Answers about times say “to be announced” |
| HQ-26 | WhatsApp OTP: how the code reaches the person (WhatsApp authentication template, SMS or website-shown code), which provider, session length, per-number limits (OS-35) | Owner | Open; **asked when phase 4 starts**, not before | Design in HDP-09 section 4.4 |

## 4. Conflicts register

CF-01 to CF-15 as listed in HDP-01 section 6. CF-02, CF-03, CF-04 and CF-06 were closed on 7 Nov 2026 by OS-26, OS-27/OS-35, OS-28 and OS-29. CF-07, CF-11 and CF-12 are closed by OS-16 and OS-18; CF-13 is covered by OS-19 (HDP-29 R-07).

## 5. Confirmed workbook decisions relied on

D-001a to D-001e, D-002a to D-002f, D-008, D-013 and D-013a to D-013e, D-014a to D-014k, D-015a to D-015g, D-016a to D-016e (D-016a and D-016c subject to HQ-01), D-017a to D-017c (D-017c’s label overridden by OS-26). D-012 is superseded for the code base by OS-18 (CF-12). SF-1 applies to D-014j to D-017c (HQ-19).

## 6. Change log

| **Date** | **Change** |
|---|---|
| 6 Nov 2026 (v0.1) | Tracker created: HD-01 to HD-16, HQ-01 to HQ-23, CF-01 to CF-10 |
| 6 Nov 2026 (v0.2) | One backend on ISFApp: HD-04 and HD-10 changed; HD-17 to HD-22, HQ-24, HQ-25, CF-11 to CF-15 added; HQ-05, HQ-12, HQ-15 reworded |
| 7 Nov 2026 (v0.3) | OS-23 to OS-37 added; HQ-02, HQ-03, HQ-04, HQ-06, HQ-08, HQ-12, HQ-25 closed; HQ-13 partly closed; HQ-07 stays open (asked later); HQ-26 (WhatsApp OTP delivery) added; HD-07, HD-09, HD-12, HD-21 updated |
