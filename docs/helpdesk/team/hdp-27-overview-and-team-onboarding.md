# 27 · One-Page Overview and Team Onboarding

> Generated from `helpdesk-docs/ISF_AI_Help_Desk_Pack_v0.3_2/HDP-27_Overview_and_Team_Onboarding.docx` by `scripts/convert-helpdesk-docs.py`. The .docx is authoritative; do not edit this copy.

*ISF AI Help Desk document pack*

| **Document** | **HDP-27 One-Page Overview and Team Onboarding Guides** |
|---|---|
| Version | 0.3 draft for team review, 7 November 2026 |
| Reusable | Yes |

## 1. The project on one page

**What:** the AI Help Desk of the ISF event app (ISFApp). One engine answers event questions in the **app**, on the **website** (no login; registration is a Google Form link) and on **WhatsApp** (webhook). Startup Jathara 2026 is the first event; every later event gets its own content and JSON file, with no code change.

**Where it runs:** **one backend**, ISFApp’s Supabase project (OS-18). The Help Desk is an **isolated module** inside it: its own Edge Functions (helpdesk, helpdesk-whatsapp, helpdesk-ops), its own helpdesk database schema, its own code folder and bundle. It cannot touch ISFApp’s business tables.

**How it answers:** safety check first, then predefined answers, then approved-content search, then (signed-in app users) their own data through one lookup function, then a human route through ISFApp’s existing help requests. An AI step is designed but **switched off** until the owner chooses a provider and approves it (CF-01, HQ-07). **WhatsApp:** anyone, after OTP verification, public information only, never registration details (OS-35).

**How it gets its knowledge:** on every publish, ISFApp writes a **versioned JSON file** to Storage. If the file is missing or broken, the backend side is at fault; if a good file is answered wrongly, the Help Desk is at fault.

**How problems are found fast:** trace IDs, stage codes, batched counters and a failure table, a one-command **scan**, and a health board in the admin area.

**Trade-offs of one backend:** listed and minimised in HDP-30; the remaining single-point-of-failure risk is softened by fallbacks outside Supabase and in print, and signed off by the owner.

**Non-negotiables:** predefined first, AI last; fast; privacy and security first; at least 3,000 concurrent, proven by tests; scalable; customisable per event; one backend; safe fallbacks; safety route never depends on AI; no invented facts; no problems raised from the Help Desk (made measurable in HDP-30 section 3).

**Status:** documents only. Nothing is built or tested. Decisions waiting are in HDP-28; the build order is in HDP-31.

## 2. Reading paths by role

| **Role** | **Read first** | **Then** |
|---|---|---|
| Everyone | 27 (this), 01, 03, 31 | 02, 30 |
| Backend developer (ISFApp) | 29, 06, 05 | 08, 19, 22 |
| Help Desk developer | 05, 07, 06 | 08, 09, 17, 21, 24, 30 |
| App and website developer | 09, 07 | 11, 17 |
| WhatsApp and operations | 09 (section 4), 21, 23 | 10, 11, 25, 30 |
| Content team and organisers | 12, 13, 14 | 15, 18 |
| Security and privacy | 16, 17, 18, 19 | 20, 22 |
| Tester | 22, 26, 04, 30 | 14 (golden questions) |
| Owner | 01, 28, 30, 31 | 20, 26 |

## 3. Onboarding guides

### Backend developer (ISFApp)

You own ISFApp’s tables, the api function and the admin area. You build the items in HDP-29: the Help Desk content model and safety route, the pack builder that writes the JSON file on every publish, the lookup function helpdesk_api.lookup(), the source field on help requests, events in the database instead of code, the new roles, the Realtime budget and privacy jobs. Contract tests must pass on both sides.

### Help Desk developer

You own functions/src/helpdesk/: stages S1 to S12, the JSON file loader P1 to P7, the scan, health checks and batched counters. Keep each stage in its own folder with a README (HDP-24). Use only the JSON file, the lookup function (with the user’s token) and createAssistanceRequest. Never log message text or lookup results.

### App and website developer

You add the “Ask” screen to ISFApp (inside the visitor Help tab and in each role’s area) and the website help page or widget: quick prompts, “as of” labels, the safety banner, trace ID on errors, bundled fallback content. No Realtime connection on the Ask screen. The website side holds no secrets and gets a short-lived public token after the bot check.

### WhatsApp and operations

You own the Meta setup, the helpdesk-whatsapp function (signature with the App Secret, store first, fast 200, background answer, sender, sweeper), templates per language, rate and cost limits, monitoring, the static fallback page and the event-day runbook.

### Content team

You write and approve every answer in ISFApp’s admin area, in every enabled language, with owner, audience, status and validity. You never guess facts. You watch feedback and unmatched counts during the event.

## 4. Glossary pointer

All terms are in HDP-03.

## 5. Building with AI coding tools (OS-16)

The owner has said AI tools will help build the work, on ISFApp as the base. Rules (Proposed):

- Give the AI tool one stage or module at a time, with its section of this pack and its tests.
- A person reviews and approves every change; AI-written code is never merged unreviewed.
- Tests for guardrails, permissions and the contract are written first and must pass.
- Never paste secrets, real personal data or production logs into an AI tool.
- Check every dependency the AI adds; prefer few, well-known libraries.
- Keep briefs for coding agents as Markdown files next to the code, one per stage, so work is repeatable.

## Appendix: patterns worth reusing from the ISF-Main review (S6)

ISFApp already follows most of these; the table is kept as a checklist.

| **Pattern** | **Use here** |
|---|---|
| Trace ID on every response, accepted from the caller | Basis of HDP-21 |
| Chat reply shape: answer, sources, suggest-escalation flag | Engine response format |
| “Open a support ticket” button when the bot cannot answer | Handover UI (HR-H-01) |
| Quick-prompt chips | Driven by the event pack |
| Shared schema package used by both sides | Pack and lookup contract (HDP-06) |
| Log redaction of sensitive keys | Extended to phone numbers and message text |
| WhatsApp sender with consent check, mock mode and clear failure reasons | WhatsApp workers |
| Per-endpoint rate limits | With fail-closed behaviour for risky paths |
| Event-day checklist and incident playbooks | HDP-23 |
| Per-event knowledge documents with category | Pack content, plus approval status, version, language |
| Phone-side event cache with “last updated” | App offline fallback |

Things not to copy: self-assignable roles at sign-up, non-rotated refresh tokens, health checks that do not check, the verify token used as the webhook signature key, default secrets in code, ALLOWED_ORIGINS=*, raw error text in responses.
