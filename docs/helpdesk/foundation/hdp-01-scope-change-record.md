# 01 · Scope Change Record

> Generated from `helpdesk-docs/ISF_AI_Help_Desk_Pack_v0.3_2/HDP-01_Scope_Change_Record.docx` by `scripts/convert-helpdesk-docs.py`. The .docx is authoritative; do not edit this copy.

*ISF AI Help Desk document pack*

| **Document** | **HDP-01 Scope Change Record** |
|---|---|
| Version | 0.3 draft for team review, 7 November 2026 |
| Reusable | Yes. This record is updated whenever scope changes |
| Status rule | **[OS]** = stated by the owner (treated as Confirmed). **[C]** = Confirmed workbook decision. **[P]** = Proposed. **[O]** = Open. **[B]** = Blocked. **[X]** = external dependency. Nothing in this pack is built, tested or approved for launch |

## 1. Why this record exists

The project’s scope changed on 6 November 2026 in two steps, and was updated again on 7 November 2026:

- **Afternoon:** the team is building the **AI Help Desk** of an event management app first, reusable for future events (OS-01 to OS-17).
- **Evening:** the Help Desk is built **on the existing ISFApp codebase and its Supabase backend, as one backend** (OS-18 to OS-22).
- **7 November:** the owner supplied dates, the name, the WhatsApp rule and other decisions (OS-23 to OS-37).

Every other document in this pack follows this record. Versions 0.1 (separate Help Desk server) and 0.2 are replaced by this version.

## 2. Sources used

| **#** | **Source** | **Date** | **How it is used** |
|---|---|---|---|
| S1 | Owner’s instructions in the working session | 6 and 7 Nov 2026 | Highest authority. OS-01 to OS-37 below |
| S8 | Public website startupjathara.com (home, programme, venue, FAQ and other pages) | Read 7 Nov 2026 | Owner named it as the source of most event details. Used as **source-cited, public-site content**; programme days are marked Draft on the site, so they are not organiser-approved answers (HDP-14) |
| S2 | ISF Events Platform Functional Requirements Specification (FRS) v1.0 | 6 Nov 2026 | Parent requirements for the event app; the owner states no formal PRD exists and the teammate approved the approach (OS-28), so items stay **[P]** inputs |
| S3 | Startup Jathara discovery workbook (SHA-256 starting 5b46bc3f) | 20 Oct 2026 | Confirmed Help Desk behaviour decisions D-013 to D-017 still apply unless stated |
| S4 | **ISFApp repository** (Amartya2005/ISFApp, commit d6dd0e2, 27 Oct 2026) | Reviewed 6 Nov 2026 | **The codebase and backend the Help Desk is built on.** Read file by file; its tests were not run in the review environment |
| S5 | ISFApp’s own source specification, “Application Architecture & Event Operations Specification v1.0” | 25 Oct 2026 | **Not seen.** Requested (HQ-24) |
| S6 | ISF-Main repository review | 20 Oct and 6 Nov 2026 | Lessons only |
| S7 | Public documentation: Supabase (limits, pricing, compute, status codes, SLA), Meta WhatsApp (pricing, throughput, webhooks, 2026 bot policy), DPDP Rules 2025 summaries | Checked 6 Nov 2026 | External constraints **[X]**; recheck before launch |

## 3. Owner-stated requirements

| **ID** | **Owner statement (faithful summary)** | **Status** |
|---|---|---|
| OS-01 | The team is building the **AI Help Desk** of an event management app first. The first event is ISF Jatra (Startup Jathara). | **[OS]** |
| OS-02 | The Help Desk must be **customisable** for future events. Customisation is a priority. | **[OS]** |
| OS-03 | **Fast and responsive.** | **[OS]** |
| OS-04 | **Predefined questions and answers.** | **[OS]** |
| OS-05 | **AI only when genuinely needed.** | **[OS]** |
| OS-06 | Most questions and answers are **predefined and stored in the database**. | **[OS]** |
| OS-07 | **Privacy and security are the top priority**, with guardrails. | **[OS]** |
| OS-08 | **At least 3,000 concurrent requests and queries.** | **[OS]** (meaning, HQ-06) |
| OS-09 | **Flexible and scalable.** | **[OS]** |
| OS-10 | Reachable **through the app**. | **[OS]** |
| OS-11 | Reachable **through WhatsApp, using a webhook**. | **[OS]** |
| OS-12 | If something breaks, the problem must be found **in seconds by checking only the Help Desk**, not the whole codebase. | **[OS]** |
| OS-13 | **The backend sends a JSON package (file) to the Help Desk** and the Help Desk works from it, so a fault shows as backend-side (JSON missing or wrong) or Help Desk-side. | **[OS]** |
| OS-14 | The **website** has no login; registration goes to a Google Form. The website chatbot works that way. **Not two chatbots.** It must be connected so it cannot be hacked. | **[OS]** |
| OS-15 | App and documents **reusable for later events**. | **[OS]** |
| OS-16 | Built **from scratch** with AI tools helping (meaning, after OS-18: no older code is carried over; ISFApp is the base). | **[OS]** |
| OS-17 | Documents are shared with teammates, who review them before implementation. | **[OS]** |
| OS-18 | **One backend.** The Help Desk and the app must not have two separate backends. Build on **ISFApp’s current backend** and carry it forward. | **[OS]** |
| OS-19 | Missing pieces found in ISFApp (roles, rules and similar) **will be built by the team**. | **[OS]** |
| OS-20 | Trade-offs of the one-backend design must **not hinder any non-negotiable** and must be **minimised**. | **[OS]** |
| OS-21 | **No problems should be raised from the Help Desk.** The design must prevent problems on the owner’s side. | **[OS]** (made measurable in HDP-04 section 9 and HDP-30) |
| OS-22 | The pack must cover the work **from start to end**, ready for teammate review and then implementation. | **[OS]** |
| OS-23 | startupjathara.com is the source of most event details. | **[OS]** |
| OS-24 | Official event dates are **17–20 December 2026**. | **[OS]** |
| OS-25 | Event timings and detailed schedules are **pending**; the owner will provide them later. | **[OS]** (content pending) |
| OS-26 | The name is **AI Help Desk**. | **[OS]** |
| OS-27 | WhatsApp users must **never receive personal registration information**. | **[OS]** |
| OS-28 | The overall app idea and working approach are **approved by the teammate**; **no formal PRD exists**. | **[OS]** |
| OS-29 | “3,000 concurrent requests” means **3,000 simultaneous Help Desk bot requests**, not 3,000 app users. | **[OS]** |
| OS-30 | The **AI provider is undecided**; the owner will confirm it when implementation requires it. | **[OS]** (provider open, HQ-07) |
| OS-31 | **English** is the only confirmed launch language. | **[OS]** |
| OS-32 | **Supabase infrastructure costs will be funded as needed.** | **[OS]** |
| OS-33 | **Registration data will be stored in the database.** | **[OS]** |
| OS-34 | Do not assume or block implementation unnecessarily; if an undecided detail becomes necessary, **ask the owner at that stage**. | **[OS]** working rule |
| OS-35 | **WhatsApp AI Help Desk:** anyone can use it after successful **OTP verification**, with no registration in the ISFApp database required; **public event information only**; never personal registration details. | **[OS]** |
| OS-36 | Tell the owner only what is definitely needed now to start implementation. | **[OS]** working rule |
| OS-37 | One single file of what the owner has said. | **[OS]** (delivered: “Everything the Owner Has Said”) |

## 4. What changed

| **Area** | **Pack v0.1 (afternoon)** | **Pack v0.2** |
|---|---|---|
| Backend | Separate Help Desk server with its own database and Redis on VPS hosts | **One backend: ISFApp’s Supabase project** (Postgres, Auth, Storage, Edge Functions, Realtime, pg_cron). The Help Desk is an **isolated module inside it** (OS-18) |
| JSON pack delivery | Signed pack pushed over the network to the Help Desk | Backend writes a **versioned JSON file to Supabase Storage** and an activation record; Help Desk functions read only that file (OS-13 kept) |
| Isolation for fault-finding | Separate server | Separate **Edge Functions**, separate **helpdesk** **database schema**, separate **code folder**, separate **counters and failure log** (OS-12 kept) |
| Logging | One log line per stage per request | **Batched stage counters and a failure table**, because Supabase caps function logs at 100 events per 10 seconds **[X]** |
| Code base | From scratch, no repository authoritative (D-012) | **ISFApp is the base** (OS-18). D-012’s “no previous repository is authoritative” is superseded for the code base by the owner’s direction |
| New documents | 00 to 28 | **29 Backend Readiness Plan, 30 Platform Limits and Trade-off Register, 31 Implementation Plan** |

## 5. What still stands

All Confirmed workbook decisions remain unless section 6 lists a decision: D-013a to D-013e; D-014a to D-014k; D-015a to D-015g; D-016b to D-016e; D-017a, D-017b; D-001, D-002, D-008. **SF-1** remains open: D-014j, D-014k, D-015a to D-015g, D-016a to D-016e and D-017a to D-017c are recorded as Confirmed but the raw approval message could not be retrieved (HQ-19).

## 6. Conflicts and how this pack handles them

| **ID** | **Conflict** | **Safe default in this pack** | **Decision** |
|---|---|---|---|
| CF-01 | **AI use.** D-016a/D-016c **[C]** forbid a generative model and user text reaching a model in Release 1; OS-01/OS-05 ask for AI when genuinely needed | AI step designed and built **switched off** | HQ-01 |
| CF-02 | **Label.** D-017c **[C]** fixed “Event Help Desk”; the owner now says use “AI Help Desk” (OS-26) | **AI Help Desk**, as the owner directed (recorded as an owner override of D-017c). Because the AI step is off at launch, the opening disclosure must not claim that AI is writing answers; wording to be approved (HDP-13) | Closed by OS-26 (owner to record the D-017c amendment) |
| CF-03 | **WhatsApp personal data.** D-030a (W2) **[P]** vs FRS FR-9.5/9.6 | **WhatsApp: OTP-verified anyone, public information only, never personal registration data** (OS-27, OS-35). Personal lookups stay in the signed-in app only | Closed by OS-27, OS-35 |
| CF-04 | **FRS status** | No formal PRD; teammate approved the approach (OS-28). FRS items are **[P]** inputs | Closed by OS-28 |
| CF-05 | **Roles.** Workbook five workspaces; FRS nine event roles; **ISFApp six roles** (visitor, volunteer, faculty, desk, lead, super_admin) | ISFApp roles plus the roles the team adds (OS-19: jury, startup/exhibitor, speaker/mentor), mapped to Help Desk audiences in HDP-02 | HQ-05 |
| CF-06 | FRS “2,000 to 3,000”; owner “at least 3,000” | At least 3,000 **simultaneous Help Desk bot requests** (OS-29) | Closed by OS-29 |
| CF-07 | FRS “carried over” data | Closed: nothing carried over except ISFApp code, which the owner chose (OS-18) | Closed |
| CF-08 | FRS mandatory messages vs WhatsApp “STOP” | Opt-out wins; other channels used | HQ-23 |
| CF-09 | Phone verification is not consent | Consent recorded separately | HQ-23 |
| CF-10 | FRS says “per-conversation charges” | Per-message pricing since 1 July 2025 | Note for FRS authors |
| CF-11 | **Hosting.** FRS section 17 says “ISF-controlled VPS”; OS-18 chooses ISFApp’s Supabase | Supabase (one backend) | Closed by OS-18; FRS authors to update |
| CF-12 | **Code base.** D-012 **[C]** said no previous repository is authoritative; OS-18 chooses ISFApp | ISFApp is the base | Closed by OS-18 |
| CF-13 | **Event hard-coded in ISFApp** (name, dates 17–20 Dec 2026, venue, single event-info row, date checks) vs OS-02/OS-15 | Event details move into the database, editable per event, before launch (HDP-29 item R-07) | Covered by OS-19 |
| CF-14 | **ISFApp README:** “the existing ISF website is never contacted or modified by this project” vs OS-14 website chatbot | Minimum website change: one link or one script tag added by the website owner; or a hosted help page the website links to | HQ-15 |
| CF-15 | **ISFApp follows an unseen 25 Oct spec** that may differ from the FRS and workbook | This pack follows the owner’s statements, then Confirmed workbook decisions, then ISFApp’s code as built | HQ-24 |

## 7. Out of scope for this pack

The rest of the event app (registration, check-in, tasks, shifts, reports) except where the Help Desk reads from it; the Jury Board “Ask AI” and the Super Admin reporting assistant; choosing an AI provider; organiser facts (dates, venue details, contacts, rules, judging criteria), none of which are invented here.

## 8. Change log

| **Date** | **Change** |
|---|---|
| 6 Nov 2026 (v0.1) | First version: OS-01 to OS-17, CF-01 to CF-10 |
| 6 Nov 2026 (v0.2) | One backend on ISFApp (OS-18 to OS-22); CF-11 to CF-15; documents 29 to 31 added; architecture, contract, data model, channels, capacity, failure, access, diagnostics rewritten |
| 7 Nov 2026 (v0.3) | Owner decisions OS-23 to OS-37 applied: dates 17–20 Dec 2026, name AI Help Desk, WhatsApp OTP public-only rule, meaning of 3,000, English only, costs funded, registration data in the database, no formal PRD. CF-02, CF-03, CF-04, CF-06 closed. Website facts added to HDP-14 as source-cited items. Pack name changed from “Event Help Desk” to “AI Help Desk” |
