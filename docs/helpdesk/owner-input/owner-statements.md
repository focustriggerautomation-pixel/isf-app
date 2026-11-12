# Everything the Owner Has Said

> Generated from `helpdesk-docs/Everything_the_Owner_Has_Said_1.docx` by `scripts/convert-helpdesk-docs.py`. The .docx is authoritative; do not edit this copy.

*AI Help Desk for ISF Startup Jathara 2026 — one file*

This is the single file of what you (the owner) have said about the AI Help Desk. It contains only your statements and decisions, in the order you made them. Where wording is kept exactly as you wrote it, it is in quotation marks. Nothing here is added by me. Where something is still undecided, it says so. IDs (OS-nn) match the Scope Change Record in the document pack.

## A. 6 November 2026 — the idea and scope

| **ID** | **What you said** |
|---|---|
| OS-01 | The team is building the AI Help Desk of an event management app first. The first event is ISF Jatra (Startup Jathara). |
| OS-02 | It must be customisable for future events. Customisation is a priority. |
| OS-03 | Fast and responsive. |
| OS-04 | Predefined questions and answers. |
| OS-05 | AI only when genuinely needed. |
| OS-06 | Most questions and answers are predefined and stored in the database. |
| OS-07 | Privacy and security are the top priority, with guardrails. |
| OS-08 | At least 3,000 concurrent requests and queries (meaning clarified on 7 Nov: OS-29). |
| OS-09 | Flexible and scalable. |
| OS-10 | Reachable through the app. |
| OS-11 | Reachable through WhatsApp, using a webhook. |
| OS-12 | If something breaks, the problem must be found in seconds by checking only the Help Desk, not the whole codebase. |
| OS-13 | The backend sends a JSON package (file) to the Help Desk and the Help Desk works from it, so a fault shows as backend-side or Help Desk-side. |
| OS-14 | The website has no login; registration goes to a Google Form. The website chatbot works that way. Not two chatbots. It must be connected so it cannot be hacked. |
| OS-15 | App and documents reusable for later events. |
| OS-16 | Built from scratch, with AI tools helping. |
| OS-17 | Documents are shared with teammates, who review them before implementation. |
| OS-18 | “I don’t want to merge two backends … I want one backend.” Build on ISFApp’s current backend and carry it forward. |
| OS-19 | Missing pieces found in ISFApp (roles, rules and similar) will be built by the team. |
| OS-20 | The trade-offs of the one-backend design must not hinder any non-negotiable and must be minimised. |
| OS-21 | “No matter what, from the help desk, there should not even be a raised problems.” The design must prevent problems on your side. |
| OS-22 | Cover the work from start to end, so a teammate can review it and then implementation starts. |

## B. 7 November 2026 — decisions and updates

Your message, in full: “from this website you get most of the details- https://www.startupjathara.com/ Update the AI Help Desk decisions with the following: official event dates are 17–20 December 2026; event timings and detailed schedules are pending and will be provided later; use the name AI Help Desk; WhatsApp users must never receive personal registration information; the overall app idea and working approach have been approved by my teammate, but no formal PRD currently exists; 3,000 concurrent requests means 3,000 simultaneous Help Desk bot requests, not 3,000 app users; AI provider is undecided and I will confirm when implementation requires it; English is the only confirmed launch language; Supabase infrastructure costs will be funded as needed; registration data will be stored in the database. Do not make assumptions or block implementation unnecessarily—if any of these undecided details become necessary, ask me at that stage. Update the WhatsApp AI Help Desk to allow anyone to access it after successful OTP verification, without requiring registration in the ISFApp database; restrict it to public event information and never disclose personal registration details. If you need anything that will definetly need now in order to start the implemntation tell me. And one more thing make jst one file of the things that i have said”

| **ID** | **Decision** | **Status** |
|---|---|---|
| OS-23 | https://www.startupjathara.com/ is the source of most event details. | Decided |
| OS-24 | Official event dates are **17–20 December 2026**. | Decided |
| OS-25 | Event timings and detailed schedules are **pending**; you will provide them later. | Pending (yours to supply) |
| OS-26 | The name is **AI Help Desk**. | Decided |
| OS-27 | WhatsApp users must **never receive personal registration information**. | Decided |
| OS-28 | The overall app idea and working approach are **approved by your teammate**. **No formal PRD exists** at present. | Decided / fact |
| OS-29 | “3,000 concurrent requests” means **3,000 simultaneous Help Desk bot requests**, not 3,000 app users. | Decided |
| OS-30 | The **AI provider is undecided**. You will confirm it when implementation requires it. | Open (yours, later) |
| OS-31 | **English** is the only confirmed launch language. | Decided |
| OS-32 | **Supabase infrastructure costs will be funded as needed.** | Decided |
| OS-33 | **Registration data will be stored in the database.** | Decided |
| OS-34 | Do not make assumptions or block implementation unnecessarily. If any undecided detail becomes necessary, ask you at that stage. | Working rule |
| OS-35 | **WhatsApp AI Help Desk:** anyone can use it after successful **OTP verification**, without being registered in the ISFApp database. It is restricted to **public event information** and never discloses personal registration details. | Decided |
| OS-36 | Tell you only what is definitely needed now to start implementation. | Working rule |
| OS-37 | Make just one file of what you have said (this file). | Done |

## C. Still undecided (you will tell us when needed)

- Event timings and detailed schedules (OS-25).
- The AI provider (OS-30). Until then the AI step stays built but switched off.
- Languages other than English (OS-31 confirms English only for launch).
