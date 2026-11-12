# 00 · Index and Reading Guide

> Generated from `helpdesk-docs/ISF_AI_Help_Desk_Pack_v0.3_2/HDP-00_Index_and_Reading_Guide.docx` by `scripts/convert-helpdesk-docs.py`. The .docx is authoritative; do not edit this copy.

*ISF AI Help Desk document pack*

| **Pack** | **ISF AI Help Desk document pack, version 0.3** |
|---|---|
| Date | 7 November 2026 |
| Prepared for | The project owner and the development team, for review before implementation |
| Status | **Draft for team review.** Owner-stated requirements (OS-01 to OS-37) are treated as Confirmed. Confirmed workbook decisions are marked **[C]**. Everything else is **Proposed** until the owner approves it. Nothing described here is built, tested, load-tested or approved for launch |
| Basis | **One backend: ISFApp’s Supabase project** (OS-18). The Help Desk is an isolated module inside it |
| Sources | Owner’s instructions of 6 and 7 Nov 2026; the public Startup Jathara website (startupjathara.com, read 7 Nov 2026); ISFApp repository (commit d6dd0e2, 27 Oct 2026); ISF Events Platform FRS v1.0; Startup Jathara discovery workbook (20 Oct 2026); ISF-Main review; Supabase, Meta and DPDP public documentation checked 6 Nov 2026 |

## How to use this pack

Start with **27 (overview)**, **01 (what changed)** and **31 (implementation plan)**. Then follow the reading path for your role in 27 section 2. Decisions waiting are in **28**; the one-backend trade-offs and how they are minimised are in **30**.

## Documents

| **#** | **Document** | **What it answers** | **Reusable** |
|---|---|---|---|
| **Foundation** |  |  |  |
| 01 | Scope Change Record | What changed on 6 Nov 2026 (including one backend), what still stands, conflicts | Yes |
| 02 | Help Desk Requirements | What the Help Desk must do, for which ISFApp role, on which channel | Yes |
| 03 | Plain-English Glossary | Technical and Supabase words explained | Yes |
| 04 | Targets and Definitions | “Fast”, “3,000 concurrent” and “no problems” made measurable | Yes |
| **Architecture (one backend)** |  |  |  |
| 05 | Architecture and Boundaries | How the Help Desk sits inside ISFApp’s Supabase as an isolated module | Yes |
| 06 | Backend to Help Desk JSON Contract | The JSON file, lookup function, help requests, counters | Yes |
| 07 | Answer Ladder Specification | How the Help Desk decides how to answer; when AI may be used | Yes |
| 08 | Data Model | Help Desk tables and the ISFApp table changes | Yes |
| 09 | Channel Specifications | App “Ask” screen, website (no login), WhatsApp webhook | Yes |
| 10 | Capacity and Scaling Plan | Supabase plan and size, protections, load tests | Yes |
| 11 | Failure and Fallback Matrix | What happens when each part fails, including Supabase itself | Yes |
| **Content and customisation** |  |  |  |
| 12 | Event Pack Specification | What makes the Help Desk work for one event | Yes |
| 13 | Content Authoring and Approval Guide | How organisers write and approve answers | Yes |
| 14 | Startup Jathara 2026 Question Bank | Categories, question topics, readiness (no facts invented) | Structure yes; content no |
| 15 | New Event Onboarding Checklist | Steps to launch the Help Desk for the next event | Yes |
| **Security and privacy** |  |  |  |
| 16 | Threat Model | What could go wrong and the controls | Yes |
| 17 | Guardrails Specification | Rules enforced on every request | Yes |
| 18 | Privacy and Data Handling | DPDP, data, notices, consent, retention | Yes, per event confirmation |
| 19 | Access Control and Secrets | Database roles, who can access what, Supabase secrets | Yes |
| 20 | AI Use and Provider Policy | Options and conditions for any AI step | Yes |
| **Quality and operations** |  |  |  |
| 21 | Diagnostics and Observability | Trace IDs, stage codes, batched counters, the scan | Yes |
| 22 | Test Plan | Golden questions, security, database, load and drills | Yes |
| 23 | Event-Day Runbook | Daily checks and incident playbooks | Yes |
| 24 | Audit Guide | Auditing only the Help Desk folder, fast | Yes |
| 25 | Release, Rollback and Change Control | How code, content and settings change safely | Yes |
| 26 | Acceptance Criteria and Launch Checklist | What must be true, with evidence, before launch | Yes, one signed copy per event |
| **For the team** |  |  |  |
| 27 | One-Page Overview and Team Onboarding | The project on one page; reading paths; AI-assisted build rules | Yes |
| 28 | Decision and Open-Question Tracker | Decisions, open questions, conflicts | Yes |
| **Building it** |  |  |  |
| 29 | Backend Readiness Plan | What ISFApp’s backend must add or change (R-00 to R-15) | Yes |
| 30 | Platform Limits and Trade-off Register | Memory, cold starts, time limits, concurrency, single point of failure, logs, Realtime, WhatsApp, cost: how each is minimised | Yes |
| 31 | Implementation Plan and Phases | From review to launch, in order, with exit criteria | Yes |

## Decisions still waiting (none blocks the start of implementation)

On 7 Nov 2026 the owner decided most of the earlier list (OS-23 to OS-37: dates, name, WhatsApp rule, meaning of 3,000, English only, costs funded, registration data in the database). Remaining items, which the owner will be asked about **only when the work reaches them**:

- **HQ-07:** AI provider (the AI step stays built but off until then).
- **HQ-01 / CF-01:** whether AI is on at the first event (default: off).
- **Event timings and detailed schedules** (owner will supply; HQ-16).
- **HQ-26:** how the WhatsApp OTP code is delivered (asked when the WhatsApp phase starts).
- **HQ-10 / HQ-09 / HQ-11:** support contacts, urgent-safety route, content owners, privacy text and retention. These block **launch**, not the start of building.

Also see the single file “Everything the Owner Has Said” delivered with this pack.
