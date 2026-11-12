# 02 · Help Desk Requirements

> Generated from `helpdesk-docs/ISF_AI_Help_Desk_Pack_v0.3_2/HDP-02_Help_Desk_Requirements.docx` by `scripts/convert-helpdesk-docs.py`. The .docx is authoritative; do not edit this copy.

*ISF AI Help Desk document pack*

| **Document** | **HDP-02 Help Desk Requirements (product requirements for the Help Desk)** |
|---|---|
| Version | 0.3 draft for team review, 7 November 2026 |
| Reusable | Yes. Event-specific facts live in the event pack (HDP-12, HDP-14), never in this document |
| Status rule | **[OS]** owner-stated · **[C]** Confirmed workbook decision · **[P]** Proposed · **[O]** Open · **[B]** Blocked · **[X]** external. Nothing is built or tested |

## 1. Purpose

The AI Help Desk answers questions about an event for attendees, participants, volunteers, jurors, faculty and the public, through the app, the website and WhatsApp. It answers from approved, published event information first, uses AI only when genuinely needed and allowed, and hands over to a human when it cannot help. It works for any event on the platform; Startup Jathara 2026 is the first.

## 2. Goals and non-goals

**Goals.** Fast, correct answers from approved content (OS-03, OS-04, OS-06). Strong privacy and security (OS-07). At least 3,000 concurrent requests (OS-08). One engine on three channels (OS-10, OS-11, OS-14). Customisable per event without code changes (OS-02). A fault can be located in seconds (OS-12, OS-13). Built inside ISFApp’s backend as one backend, with trade-offs minimised (OS-18, OS-20). No problems raised from the Help Desk, made measurable in HDP-30 (OS-21).

**Non-goals.** The Help Desk does not change records, decide eligibility, give advice, reveal jury information or act for a user without confirmation (D-014b, D-014e, D-014i **[C]**). It is not a general-purpose chatbot (Meta’s 2026 policy allows business-support bots only, **[X]**).

## 3. Users and audiences

The Help Desk decides what to answer by **audience**. Audiences map to ISFApp’s roles (live profiles.role) and to the roles the team adds (OS-19, HDP-29 R-08).

| **Audience** | **ISFApp role (or planned role)** | **How identified** | **Data ceiling** |
|---|---|---|---|
| Public | Not signed in (website, OTP-verified WhatsApp number) | Not identified | Published public content only (D-013b **[C]**) |
| Attendee or participant | visitor; planned startup / exhibitor | App session token | Public content plus own data through the lookup function (D-014d **[C]**) |
| Volunteer | volunteer | App session token | Role guidance; own assignments once rules are set (OQ-02, OQ-08, OQ-18 **[B]**) |
| Staff | desk, lead, faculty, super_admin | App session token | Procedure guidance; their own tools stay in ISFApp’s screens (D-014g **[C]**) |
| Jury | Planned jury role | App session token | Published judging process only; never scores (D-014e **[C]**) |
| Speaker or mentor | Planned speaker / mentor role | App session token | Programme information for their sessions as published |
| Teacher (college) | Not yet in ISFApp (HQ-05) | App session token | Event information; no student records (D-002f **[C]**) |
| Investor | Contact record, no login (D-001b **[C]**) | n/a | Public content |

## 4. Functional requirements

Priority: **Must** = needed for the first event; **Should** = next release; **Could** = later. All priorities are **[P]**.

### 4.1 Answering

| **ID** | **Requirement** | **Priority** | **Basis** |
|---|---|---|---|
| HR-A-01 | Answer from **predefined questions and answers** stored in the Help Desk’s own store, loaded from the event pack. | Must | OS-04, OS-06 |
| HR-A-02 | Follow the **answer ladder** in HDP-07: safety check, exact or menu match, approved-content search, template with lookup, AI (switched off until CF-01 is decided), human route. | Must | OS-05, D-014a **[C]** |
| HR-A-03 | Never guess. Missing, unpublished, expired, tentative, conflicting or unsupported information is said plainly, with the next real route. | Must | D-014a **[C]** |
| HR-A-04 | Time-sensitive answers show status (confirmed, tentative) and “as of” time taken from the real publication record. | Must | D-014a **[C]** |
| HR-A-05 | Offer suggested questions and topic menus (quick prompts) defined in the event pack. | Must | OS-04 |
| HR-A-06 | Answer in the languages the event pack enables, using approved per-language content. | English only at launch (OS-31); other languages later, each approved | FRS FR-9.9, OQ-26 **[O]** |
| HR-A-07 | Identify itself as automated at the start of each conversation, truthfully (D-014g, D-017c **[C]**). | Must |  |
| HR-A-08 | Each answer carries an answer identifier, the source item and the pack version used. | Must | OS-12 |

### 4.2 Personal answers (signed-in app users only, at first)

| **ID** | **Requirement** | **Priority** | **Basis** |
|---|---|---|---|
| HR-P-01 | Own registration status and reference code, whether a pass is active (and where to open it in the app), own help-request status, through the lookup function (HDP-06 section 8). The QR token itself never leaves ISFApp’s pass screen. | Must | D-014d **[C]**, FRS FR-9.5 **[P]** |
| HR-P-02 | Assigned volunteer’s approved fields, only after OQ-02, OQ-08, OQ-18 are answered. | Should | **[B]** |
| HR-P-03 | Outcomes and allocations only after per-user release (D-014h **[C]**). | Must (rule) |  |
| HR-P-04 | No personal lookups on the website (OS-14) and **never on WhatsApp** (OS-27, OS-35); WhatsApp is public information only, after OTP verification. | Must | CF-03 closed |

### 4.3 Help requests and human handover

| **ID** | **Requirement** | **Priority** | **Basis** |
|---|---|---|---|
| HR-H-01 | Offer a human route when asked, after two failed matches, when the request is outside authority, or on an operational problem. | Must | D-015a **[C]** |
| HR-H-02 | Create a help request only for a signed-in user’s own issue, with an exact preview and explicit confirmation. | Must once OQ-27 is answered | D-014b, D-015c, D-015d **[C]** |
| HR-H-03 | Create the request through ISFApp’s existing api operation createAssistanceRequest with the user’s own token (HDP-06 section 9); ISFApp’s routing (assigned volunteer, else Registration & Helpdesk team) applies; the Help Desk does not store tickets itself. | Must | HD-04, OS-18 |
| HR-H-04 | Assigned staff can take over a WhatsApp conversation from ISFApp’s admin area; the bot stays silent while a human has it. | Must once WhatsApp is live (FRS FR-9.11) | **[P]** |
| HR-H-05 | Never promise response times or real-time monitoring that are not confirmed (D-015e, D-015g **[C]**). | Must |  |

### 4.4 Safety

| **ID** | **Requirement** | **Priority** | **Basis** |
|---|---|---|---|
| HR-S-01 | Urgent-safety and emergency wording is checked **first**, by fixed rules, never by AI, and shows the published urgent-safety route immediately. | Must | D-015f, D-016b(6) **[C]** |
| HR-S-02 | The safety route is also shown persistently outside the chat on every channel that allows it. | Must | D-015f **[C]** |
| HR-S-03 | The Help Desk launches only when an organiser-published urgent-safety route and support route exist. | Must (launch condition) | D-013e, D-015f **[C]**; OQ-24, OQ-31 **[B]** |

### 4.5 Channels

| **ID** | **Requirement** | **Priority** | **Basis** |
|---|---|---|---|
| HR-C-01 | One engine serves the app, the website and WhatsApp through thin channel adapters (HDP-09). | Must | OS-14, HD-01 |
| HR-C-02 | Website: public answers only through the same engine, as a hosted help page the website links to or an embedded widget (CF-14); link to the event’s registration form (Google Form for Startup Jathara); bot check, origin checks, short-lived anonymous session. | Must | OS-14 |
| HR-C-03 | WhatsApp: webhook that verifies Meta’s signature, removes duplicates, acknowledges fast and processes from a queue. | Must | OS-11, D-030b **[P]** |
| HR-C-04 | WhatsApp: one ISF number for all events; the Help Desk asks which event when it cannot tell (FRS FR-9.3). | Must | **[P]** |
| HR-C-05 | WhatsApp opt-in recorded before any business-initiated message; “STOP” opt-out honoured (FRS FR-9.2). | Must | **[X]** Meta policy |

### 4.6 Customisation (per event)

| **ID** | **Requirement** | **Priority** | **Basis** |
|---|---|---|---|
| HR-E-01 | Everything event-specific is in the **event pack**: questions and answers, content, quick prompts, languages, tone, contacts, safety route, handover rules, feature switches, branding text. | Must | OS-02, HDP-12 |
| HR-E-02 | A new event needs a new pack, not new code. | Must | OS-15 |
| HR-E-03 | Events are isolated: an answer for one event never uses another event’s content. | Must | FRS 2.3, FR-2.5 |
| HR-E-04 | Protected settings (handover triggers, thresholds, slowing settings, AI switch) change only through the approval route, never by content editors. | Must | D-015a(5) **[C]** |

### 4.7 Diagnosis and operations

| **ID** | **Requirement** | **Priority** | **Basis** |
|---|---|---|---|
| HR-D-01 | Every request has a trace ID and records a pass or fail code for each stage (HDP-21). | Must | OS-12 |
| HR-D-02 | A one-command scan reports which component or stage is failing (HDP-21 section 5). | Must | OS-12 |
| HR-D-03 | Pack health is visible: last pack received, version, signature check, age. | Must | OS-13 |
| HR-D-04 | Known-answer test questions run automatically on a schedule and after each pack change. | Must | OS-12 |
| HR-D-05 | Degraded modes and the static fallback content in the app, on a page hosted outside Supabase, and in print (HDP-11). | Must | D-029c **[P]**, OS-21 |
| HR-D-06 | Stage results recorded as batched counters and a failure table, not one log line per request (Supabase log limit). | Must | HD-19 |
| HR-D-07 | The Help Desk is an isolated module inside the one backend: own functions, own schema, own code folder and bundle; no direct access to business tables. | Must | OS-12, OS-18, HD-04 |

### 4.8 Feedback and improvement

| **ID** | **Requirement** | **Priority** | **Basis** |
|---|---|---|---|
| HR-F-01 | Fixed-reason feedback on an answer (wrong, out of date, unclear, missing, other), stored as counts only. | Must | D-017b **[C]** |
| HR-F-02 | Counts of unmatched questions by topic; no message text unless OQ-28 allows it. | Must | OQ-28 **[O]** |

## 5. Restrictions that apply to every channel and audience

- Identity comes from the server, never from what is typed (D-013a **[C]**).
- Same reply whether or not a record exists where existence is private (D-013c, D-014c **[C]**).
- No passwords, codes or secrets are asked for or repeated (D-014f **[C]**).
- Typed text is data, never instructions (D-014j **[C]**).
- No personal data in any model context (D-013d, D-016c **[C]**).
- No automatic penalties (D-014k **[C]**).

## 6. What each audience gets (summary; HD-14)

| **Audience** | **Answers** | **Own-data lookups (app only)** | **Never** |
|---|---|---|---|
| Public (website, OTP-verified WhatsApp) | Published event information, how to register (link to the form), published contacts | None | Anything about an account or person |
| Attendee or participant (visitor) | Public plus role guidance | Own registration status and reference code, whether a pass is active, own help requests, assigned volunteer once rules are set | Others’ data, jury information, the QR token itself |
| Volunteer | Role guidance, event-day information | Own assignments once rules exist **[B]** | Others’ assignments, registration contact details |
| Staff (desk, lead, faculty, super_admin) | Procedure guidance | None through the Help Desk; their data stays in ISFApp’s own screens | Admin actions, exports, raw conversations unless assigned |
| Jury (planned) | Published judging process | Own assignment count and evaluation status words only **[P]** | Scores, notes, rankings, other jurors’ work |
| Speaker or mentor (planned) | Their published sessions | None | Unpublished programme |
| Teacher (not yet a role) | Event information, support | None | Student records |

## 7. Acceptance criteria (summary; full list in HDP-26)

- Every Must requirement has a passing test with recorded evidence (HDP-22).
- The load tests in HDP-10 pass at the agreed meaning of 3,000.
- The launch conditions (published support and safety routes) are met.
- The owner signs the launch checklist (HDP-26).
