# 09 · Channel Specifications: App, Website, WhatsApp

> Generated from `helpdesk-docs/ISF_AI_Help_Desk_Pack_v0.3_2/HDP-09_Channel_Specifications.docx` by `scripts/convert-helpdesk-docs.py`. The .docx is authoritative; do not edit this copy.

*ISF AI Help Desk document pack*

| **Document** | **HDP-09 Channel Specifications** |
|---|---|
| Version | 0.3 draft for team review, 7 November 2026 |
| Reusable | Yes |
| Status | Channels are owner-stated (OS-10, OS-11, OS-14). Mechanisms are **Proposed**. Meta and Supabase facts **[X]** checked 6 Nov 2026 |

## 1. Shared rules

- Every channel calls the same Help Desk engine (HD-01).
- A trace ID is attached at the start; users see it on any error.
- The audience comes from a verified token, never from typed text.
- Message size limit 1,000 characters.
- Each channel has its own rate limits and its own budget, so one cannot starve another.

## 2. App channel (ISFApp mobile app)

| **Item** | **Specification** |
|---|---|
| Where | A new **“Ask”** screen in each role’s area. For visitors it sits inside the existing **Help** tab, above ISFApp’s existing “request help” list, so asking and requesting help are in one place |
| Call | POST /functions/v1/helpdesk with the user’s Supabase access token (the app already holds it) |
| Identity | The helpdesk function verifies the token with Supabase Auth (as ISFApp’s api does) and reads the user’s live role for the event |
| Features | Full ladder L0 to L5; quick prompts per role; help-request preview then confirm (creates an ISFApp assistance request); “as of” labels; feedback buttons; safety banner |
| Offline | The app caches the top public answers, contacts and safety route from the last JSON file (ISFApp’s offline cache pattern, with “Last updated”) |
| Errors | Plain message plus trace ID and retry; contacts always visible |
| Live updates | The Ask screen does **not** open a Realtime connection (saves the Realtime quota, HDP-30 risk P-04) |

## 3. Website channel (public, no login)

The website has no sign-in; registration links to a Google Form (OS-14). ISFApp’s README says the website is never modified by this project (CF-14), so two options are offered, both using the same engine:

| **Option** | **Website change** | **Recommended when** |
|---|---|---|
| A. Hosted help page | **One link** on the website to a page such as help.<domain>/startup-jathara, hosted with the static fallback (HD-20) | The website owner can only add a link |
| B. Embedded widget | **One script tag** added by the website owner | The website owner agrees |

| **Item** | **Specification** |
|---|---|
| Session | First use: the page solves a bot check (Cloudflare Turnstile or similar, HQ-15) and asks the helpdesk function for an anonymous token: 30 minutes, audience “public”, fixed event, bound to the allowed origin, signed with HELPDESK_SESSION_SECRET |
| Origins | Only the allowed website and help-page origins are accepted |
| Rate limits | Per anonymous session and per network source, counted in helpdesk.rate_buckets |
| Answers | Public only (L0, L1, L2, L5); registration questions get the published Google Form link and published deadlines |
| Personal questions | Same neutral reply for everyone: use the app (D-013c) |
| Help requests | Not available; published contacts shown (D-013e) |
| Storage | No message text stored |
| Fallback | If the function is unreachable, the page shows the static fallback content it already carries |
| Google Form data | Never read by the Help Desk; registrations reach ISFApp through its CSV import or import API |

## 4. WhatsApp channel (webhook)

### 4.1 Setup **[X]

WhatsApp Business Platform (Meta Cloud API), Meta business verification, one ISF number for all events, templates approved per language (HQ-14).

### 4.2 Webhook (helpdesk-whatsapp Edge Function, JWT check off, own checks on)

| **Step** | **Behaviour** |
|---|---|
| Verification | GET with hub.mode, hub.verify_token, hub.challenge; compare the verify token; return the challenge. The verify token is used **only** here |
| Signature | Each POST carries X-Hub-Signature-256: sha256=<hmac> computed over the **raw body** with the **App Secret**. Compare in constant time; reject with 401 on mismatch |
| Store first | Insert each message into helpdesk.wa_inbound (unique meta_message_id); a duplicate insert is ignored, so Meta’s retries never cause double answers |
| Reply to Meta | Return 200 immediately (target under 250 ms) |
| Answer | EdgeRuntime.waitUntil runs the engine in the background and queues the reply in helpdesk.wa_outbound |
| Send | The same background task sends the reply when the send budget allows (kept below Meta’s 80 messages per second per number); anything left in wa_outbound is sent by a scheduled sender run every 10 seconds (Supabase Cron supports second-level schedules; confirm on the project during build) |
| Sweeper | A scheduled job every minute re-processes any message queued or processing for over 60 seconds (covers a worker that stopped mid-way) |
| Status updates | Delivered, read and failed statuses are counted, not stored per message |

### 4.3 Conversation rules

| **Rule** | **Detail** |
|---|---|
| Disclosure | First reply says it is an automated AI Help Desk (D-017c) |
| Event choice | Asks which event when unclear (one number serves all events) |
| Public answers | For every number that has passed **OTP verification** (section 4.5). No ISFApp registration is needed (OS-35) |
| Personal answers | **Never on WhatsApp** (OS-27, OS-35). No registration status, reference code, pass or any registration detail is ever sent, even to a verified number. Personal questions get the neutral reply: use the app |
| Help requests | Not on WhatsApp; published contacts shown (a help request would need an identified account) |
| Human takeover | Staff take over from the admin area; the bot stays silent while a human has the conversation |
| Opt-in and opt-out | Business-initiated messages only with recorded opt-in; “STOP” opts out at once |
| 24-hour window | Free-form replies only within 24 hours of the user’s last message; templates outside it |
| Off-topic | Brief redirect (Meta allows business-support bots, not general-purpose chatbots, since 15 Jan 2026) |

### 4.4 OTP verification (OS-35)

Anyone may use WhatsApp after a successful one-time-password check; no ISFApp account or registration is required. The check proves the person controls the phone number and slows bots and abuse; it does **not** link the number to any registration record.

| **Item** | **Specification** |
|---|---|
| Start | First message from an unverified number: the bot sends only the verification step, no event answers yet (public-only text still means no answers until verified) |
| Code | 6 digits, random, valid 5 minutes, stored only as a hash, single use, never logged, never repeated by the bot (D-014f) |
| Limits | Maximum 3 sends per number per hour, 5 wrong tries then a 30-minute lockout, daily cap per number; global cap on OTP sends so a flood cannot run up cost |
| Session | After success, a WhatsApp verified session of a set length (proposed 24 hours, matching Meta’s window; owner may change) stored in helpdesk.wa_sessions as a hash of the number plus expiry; no registration link |
| Scope after verification | Public information only: levels L0, L1, L2, L5 (HDP-07). Level L3 lookups are not available on WhatsApp at all |
| Not decided yet | **How the code reaches the person** (for example a WhatsApp authentication template, an SMS, or a code shown on the website) and **which provider sends it**. Each has cost and Meta-policy consequences **[X]**. This is asked of the owner when phase 4 starts (HQ-26); it does not block earlier phases |

### 4.5 Limits and cost **[X]

80 messages per second per number by default (inbound and outbound together); per-message pricing since 1 July 2025 (replies within the 24-hour window and utility templates inside it are free; authentication templates for OTP codes are priced per message, so the OTP cost caps in section 4.4 matter); daily and monthly cost caps with automatic “contacts only” mode at the cap.

## 5. Staff handover

ISFApp’s admin area gains a “WhatsApp conversations” view for assigned staff (capability-based, audited), reading only conversations within retention, with a “bot paused” switch.
