# 18 · Privacy and Data Handling

> Generated from `helpdesk-docs/ISF_AI_Help_Desk_Pack_v0.3_2/HDP-18_Privacy_and_Data_Handling.docx` by `scripts/convert-helpdesk-docs.py`. The .docx is authoritative; do not edit this copy.

*ISF AI Help Desk document pack*

| **Document** | **HDP-18 Privacy and Data Handling** |
|---|---|
| Version | 0.3 draft for team review, 7 November 2026 |
| Reusable | Yes; each event confirms its notices and retention |
| Status | Principles follow Confirmed decisions (D-008, D-013d, D-014f, D-016c, D-017b). Retention periods are **Open** (OQ-16, HQ-11). This is not legal advice; ISF should confirm with a qualified lawyer |

## 1. Law that applies **[X]

India’s Digital Personal Data Protection Act 2023 (FRS 2.3). The DPDP Rules 2025 were notified on 13 November 2025 with a staged start. According to a published legal summary (SCC Online, November 2025), the notice, consent, retention, children’s data and breach rules apply from **13 May 2027**, and consent-manager registration from 13 November 2026. The same summary describes a 48-hour notice before erasure and a minimum one-year retention of certain personal data and logs for specified purposes. The platform is reused for later events, so it must be built to comply now. **ISF must confirm the exact obligations with counsel** (HQ-11).

## 2. Principles

- **Collect the least.** The Help Desk needs almost no personal data to answer event questions.
- **Linkable is personal.** Trace IDs, conversation IDs, hashed numbers, timestamps and device data are personal data when they can be linked to a person (D-028c **[P]**; correction C-2 of 20 Oct 2026).
- **No personal data in any AI model context** (D-013d, D-016c **[C]**).
- **Consent is separate from verification.** Verifying a phone number by one-time code does not mean the person agreed to WhatsApp messages (CF-09).
- **Purpose-bound.** Data used for one purpose (answering a help request) is not reused for another (marketing) without new consent.

## 3. What the Help Desk handles

| **Data** | **Example** | **Classification** | **Where** | **Retention (Proposed, Open)** |
|---|---|---|---|---|
| Message text (website) | “where is hall 2” | Personal if linkable | Not stored | None |
| Message text (app) | “my status?” | Personal | Not stored by default; kept only for an active help-request draft | Session only (D-015d **[C]**) |
| Message text (WhatsApp) | Questions sent to the ISF number | Personal | Stored for the 24-hour window and handover | 30 days (Open) |
| Phone number (WhatsApp) | +91… | Personal | Hashed in logs; full number only in the delivery queue and console | As above |
| Linked account reference | Pseudonymous ID | Personal | ChannelLink | While linked |
| Lookup results | Registration status | Personal | Never stored or logged | None |
| Help request content | User’s description | Personal | Sent to the backend; the Help Desk keeps nothing after confirmation | Backend rule (OQ-27) |
| Stage logs | traceId, stage, result | Personal when linkable | Help Desk | 30 days (Open) |
| Counters | Answer counts by hour | Aggregate; treated as personal-derived until shown unlinkable | Help Desk | Event plus one year (Open) |
| Feedback | Fixed reasons, counts only | Aggregate | Help Desk | Same |

## 4. Notices and consent

| **Moment** | **Notice or consent** | **Owner** |
|---|---|---|
| First message on any channel | Short disclosure: automated AI Help Desk, answers from published information, link to the privacy notice; reminder not to share passwords or sensitive details | Content owner (approved text) |
| WhatsApp opt-in for business-initiated messages | Explicit opt-in recorded with time and source (app setting, registration form or reply), separate from phone verification | Backend |
| WhatsApp opt-out | “STOP” honoured at once; confirmation sent; mandatory messages go through other channels (CF-08) | Help Desk |
| WhatsApp OTP verification | Tell the person we use their number only to verify and answer, that WhatsApp answers are public information only, and how long the verified session lasts | Help Desk |

## 5. Rights requests

Access, correction, deletion and withdrawal requests are routed through the human handover to the named privacy process (D-028d **[P]**; OQ-16 **[B]**). The Help Desk shows the published route; it does not process the request itself. Deleting an account removes channel links and conversation records for that account.

## 6. Children

Whether any participant is under 18 is unknown (OQ-17). Until answered, treat it as possible: collect the least data, no profiling, no AI processing of their content, and use the consent route the law requires (D-028f **[P]**).

## 7. Processors and transfers

Supabase (hosting the one backend; project region Mumbai, ap-south-1, per ISFApp’s README), Meta (WhatsApp), Expo (push notifications, already used by ISFApp), the e-mail sender ISFApp configures, any AI provider (only if enabled), the bot-check provider, and the static page host. Each needs a data processing agreement and a record of where it processes data. Nothing is assumed approved (HQ-07 for any AI provider; costs are funded, OS-32).

## 8. Breach response

Detect, contain (switch to “contacts only” mode if needed), assess, notify as the law requires (the cited summary describes notifying affected people and a detailed report to the Board within 72 hours), and review. Details are in HDP-23.
