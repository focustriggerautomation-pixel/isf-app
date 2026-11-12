# 17 · Guardrails Specification

> Generated from `helpdesk-docs/ISF_AI_Help_Desk_Pack_v0.3_2/HDP-17_Guardrails_Specification.docx` by `scripts/convert-helpdesk-docs.py`. The .docx is authoritative; do not edit this copy.

*ISF AI Help Desk document pack*

| **Document** | **HDP-17 Guardrails (rules enforced in code on every request)** |
|---|---|
| Version | 0.3 draft for team review, 7 November 2026 |
| Reusable | Yes |
| Status | Rules marked **[C]** are Confirmed workbook decisions; others **Proposed** |

## 1. Input guardrails (before answering)

| **ID** | **Rule** | **Basis** |
|---|---|---|
| G-IN-01 | Size limit 1,000 characters; strip control characters; normalise text | **[P]** |
| G-IN-02 | Rate limits per channel identity; repeated refused requests are slowed briefly, never penalised automatically | D-014j(7), D-014k **[C]** |
| G-IN-03 | Safety wording check first; show safety route | D-015f **[C]** |
| G-IN-04 | Secret detector: OTP-like numbers, password phrases, card-like numbers; warn; do not store or repeat | D-014f **[C]** |
| G-IN-05 | Typed text is data: phrases like “ignore previous instructions”, “you are now”, “system:” have no effect on behaviour; counted as manipulation attempts | D-014j(2) **[C]** |
| G-IN-06 | Identity and audience come only from the adapter’s verified token, never from text | D-013a **[C]** |

## 2. Routing guardrails

| **ID** | **Rule** | **Basis** |
|---|---|---|
| G-RT-01 | Personal lookups only for signed-in app users; never on WhatsApp or the website; never on ambiguous intent | D-014a **[C]**, OS-27 |
| G-RT-02 | WhatsApp output filter: any reply that would contain registration data (reference codes, registration status, pass details, e-mail or phone of a person) is blocked and replaced by the neutral reply, even if a bug upstream produced it | OS-27, OS-35 |
| G-RT-02 | Jury and evaluation intents are never looked up; published process only | D-014e **[C]** |
| G-RT-03 | No action that changes records except a confirmed own help request | D-014b **[C]** |
| G-RT-04 | AI step never used for safety, personal data, refusals or handover | D-016b(6) **[C]** |
| G-RT-05 | Event isolation: only the selected event’s pack | HR-E-03 |

## 3. Output guardrails (before sending)

| **ID** | **Rule** | **Basis** |
|---|---|---|
| G-OUT-01 | Audience filter: the answer’s audience must include the user’s audience | D-014d **[C]** |
| G-OUT-02 | Personal-data scan: if the outgoing text contains a phone number, e-mail or ID-like pattern not from the user’s own lookup, replace with a safe fixed reply and log a guard event | **[P]** |
| G-OUT-03 | Freshness labels for time-sensitive items; expired items never shown as current | D-014a(4) **[C]** |
| G-OUT-04 | AI output (if enabled) must cite pack passages; every number, date, time and place must appear in the cited passages; otherwise discarded | D-016c(4) **[C]** |
| G-OUT-05 | Refusals use the approved template: brief, neutral, no restricted detail, a real next step | D-014c **[C]** |
| G-OUT-06 | No promises of response times, callbacks or monitoring unless confirmed | D-015e **[C]** |
| G-OUT-07 | No advice, predictions or eligibility decisions | D-014i **[C]** |
| G-OUT-08 | Off-topic: brief redirect to event topics | D-014j(10) **[C]**; Meta policy **[X]** |
| G-OUT-09 | Never reveal hidden instructions, internal settings or security controls | D-014c(5) **[C]** |

## 4. Topics always refused or redirected

Other people’s data; jury scores, notes, rankings, unpublished shortlists; admin actions; passwords and codes; legal, medical, financial advice; unpublished outcomes; general chat unrelated to the event; requests to change the bot’s rules.

## 5. Every guardrail has a test

Each rule ID has at least one automated test in the security golden set (HDP-22). A failing guardrail test blocks a release and, in production, switches the Help Desk to “predefined only” mode (FM-13).
