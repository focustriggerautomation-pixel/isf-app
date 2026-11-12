# Phase 4 notes: channels (app, website, WhatsApp)

Built on 7 Nov 2026 against HDP-31 phase 4, HDP-09 (channels), HDP-17 (guards), HDP-18 (data) and the owner's answers in [hdp-28-tracker-updates.md](../team/hdp-28-tracker-updates.md) section 3a (HQ-26 authentication template and event-days session; HQ-15 hosted page with Turnstile; HQ-14 no Meta account yet). Not committed.

## 1. What was built

| Area | Where | Notes |
|---|---|---|
| App Ask screen | `apps/mobile/src/features/helpdesk/`, `app/(<role>)/ask.tsx` | Greeting and quick prompts, choices, safety block first, "as of" labels, trace ID on errors, fixed-reason feedback, help request with a preview of exactly what will be sent and one operation ID. Entry rows on the visitor Help tab and every role's Profile. |
| Website channel | `functions/src/helpdesk/adapters/website/`, `edge/handlers.ts` | Exact-origin allow-list and CORS; one Turnstile check per session (`success` and `hostname` equal to the page host); 30-minute HMAC session bound to origin and event; new sessions capped at 20 per network source per 10 minutes in the database (`helpdesk.rate_hit`). Public answers only. |
| Hosted help page | `apps/helpdesk-web/` | Static page (no build), strict Content Security Policy, all text set with `textContent`, renews an expired session once. |
| WhatsApp channel | `functions/src/helpdesk/adapters/whatsapp/`, `supabase/functions/helpdesk-whatsapp/` | Signature over the raw body; store first, then 200; answer in the background; sender with back-off (5 s doubling to 5 min, 5 attempts); sweeper for messages left over 60 s. Serves 503 until its secrets exist. |
| WhatsApp OTP | `adapters/whatsapp/otp.ts` | Code by authentication template; 5-minute code, 3 sends per hour, 6 per day per number and 500 per hour overall (HD-27, configurable), 5 wrong tries then 30-minute lock; verified until the end of the event's last day in its timezone (24 hours after the event has ended). A message while a code is pending gets the prompt again, not a new (paid) code. |
| Data protection | migration `20261108000200_helpdesk_channels.sql` | Numbers stored only as keyed hashes; the sender number and message kept AES-GCM encrypted only until answered or sent, then cleared. No message text kept. |
| Schedules | same migration | `helpdesk.call_ops(action)` (Vault secrets) and pg_cron jobs `helpdesk-wa-send` (every 10 seconds, only when the queue has work) and `helpdesk-wa-sweep` (every minute). |
| Scan | `ops/scan.ts` | WHATSAPP lines: queue age (FAIL over 30 s) and signature failures (FAIL over 10 in 5 minutes); SKIP while not configured. |

## 2. Checks

- Unit and database tests: functions 313 passed (29 new channel tests, 7 new database tests for the migration), shared 59, mobile 65 (5 new). Typecheck and lint clean.
- Local stack (7 Nov 2026), real edge runtime v1.77.9 and Postgres, migration applied:
  - Website: unknown origin 403 `ORIGIN_DENIED` with no CORS header; preflight 204 for the allowed origin; request without a session 401; the shipped entry with Cloudflare's always-pass **test** secret refused the session (`BOT_CHECK_FAILED`) because test keys report hostname `example.com`, which shows the hostname check works.
  - Hosted page in a browser with the real Turnstile widget (test site key), through a local harness that maps only the test hostname: greeting with safety block, public answer, "sign in to the app" for a personal question, feedback recorded. No horizontal scroll at 375 px.
  - WhatsApp against a mock Graph API: verification GET, bad signature 401 with a `SIG_INVALID` failure row, code sent by template, prompt again while pending, code accepted, verified until `2026-12-20 18:29:59.999+00`, answers, personal question refused, re-delivered message answered once, a 429 retried and delivered by the pg_cron sender after back-off.
  - Stored data afterwards: no plain number and no question text in any `helpdesk.*` table checked; all inbound payloads and sent numbers cleared. Scan: WHATSAPP lines PASS.
  - Afterwards the test containers, the two Vault entries made for the test and the test secrets were removed. Migration `20261108000200` stays applied locally.

## 3. Not done, deferred or blocked

| Item | Status | Why |
|---|---|---|
| Staff takeover of a WhatsApp chat (HR-H-04) | Done (section 4) | Built to the HQ-29 retention policy approved 7 Nov 2026. |
| Real WhatsApp number and template | Blocked by HQ-14 | Built and tested against a mock. Message formats follow Meta's documented shapes; confirm on the real number. |
| Rate-bucket rows (`helpdesk.rate_buckets`) | Grow without cleanup | Keys are hashes of network sources; removing old rows is a deletion job, which waits for HQ-11. Small (one row per source per 10 minutes). |
| Per-session and per-source request limits on the website | Per worker | Session creation is limited in the database; request limits use the in-memory limiter, like the app (HT-L1 decides). |
| "Which event?" step on WhatsApp | Deferred | One number serves one event (`HELPDESK_WA_EVENT_ID`) until a second event exists (HD-11). |
| Static fallback content for the website | Phase 5 (R-15) | The page shows a safe error with a reference when the Help Desk is down. |
| App on Expo web | Done (HQ-30) | A signed-in request from an origin in `HELPDESK_APP_ORIGINS` uses the app channel with CORS for that origin; a token sent from the help page's origin does not. Any other browser origin is refused (403), including when the website channel is off. |

## 4. Staff takeover of WhatsApp conversations (HR-H-04)

**Retention policy (HQ-29, approved by the owner on 7 Nov 2026), as agreed:**

1. Store message content only when staff takeover is needed.
2. Delete it within 24 hours after the handover is closed.
3. Keep only necessary redacted audit metadata.
4. A handover that is never closed has its content hard-deleted 7 days after it was opened (stated by the owner on 7 Nov 2026, after rules 1 to 3).

| Part | Where | How |
|---|---|---|
| Asking for a person | `adapters/whatsapp/worker.ts` | A verified person picks "Talk to a person" (offered on the greeting, no match, refusals, sign-in, unavailable, no record, errors: HR-H-01) or types "talk to a person". Nothing is stored before that. Reply wording `wa_takeover_requested`, no response-time promise (HR-H-05). |
| Storage | migration `20261109000000_helpdesk_takeover.sql` | `helpdesk.wa_takeovers` and `helpdesk.wa_takeover_messages`; message text and the number encrypted (AES-GCM, `HELPDESK_WA_KEY`). One open takeover per number. Outgoing WhatsApp bodies are now encrypted too and cleared once sent. |
| Bot silence | worker | While waiting (`requested`) the bot keeps answering and messages are stored; while staff hold it (`active`) the bot sends nothing; after closing it answers again and nothing more is stored. |
| Staff access | `functions/src/whatsapp/takeover.ts` (api), `canHandleWhatsAppTakeovers` | Queue (no text, no number): Registration & Helpdesk desk, that team's leads, Super Admin. Reading and replying: only the staff member who took it; Super Admin may read, reassign and close. Clients and the Help Desk role cannot read message rows. |
| Audit | `public.audit_logs` | `whatsapp_takeover.claim`, `.view`, `.reply`, `.close`, and denied attempts; details hold counts and reasons, never text or numbers. |
| Replies | api | Encrypted, queued for the Help Desk sender, only within 24 hours of the person's last message (Meta window); idempotent by operation ID. |
| Closing | api | Fixed reason (`resolved`, `no_reply`, `not_needed`, `other`); closing message to the person if the window allows; the encrypted number is dropped at once. |
| Deletion | `helpdesk.wa_takeover_purge()`, pg_cron every 15 minutes (migrations `20261109000000`, `20261109000100`) | Rule 2: deletes messages, the number hash and number of takeovers closed 23 hours ago or more, so always within 24 hours. Rule 4: closes any takeover still open 6 days 23 hours after it was opened (reason `expired`, no staff id; the bot answers again) and deletes its content in the same statement, so never later than 7 days. Keeps id, status, times, message count, staff ids, close reason. |
| Monitoring | scan | WHATSAPP line: open takeovers and content past the deadline (FAIL if any). |
| App | `apps/mobile/src/features/helpdesk/` (`TakeoverScreens.tsx`), routes `whatsapp` and `whatsapp-chat` for desk, lead and admin; entry on Profile | Queue, take, read, reply, close; reloads on focus and every 15 seconds; nothing cached on the device. |

**Monitoring of the deadlines:** the scan fails if any content is held more than 24 hours after closing or more than 7 days after opening.

**Tests:** `functions/test/whatsapp-takeover.test.ts` (23: access control, encryption, reply window, closure, expiry after closing, 7-day expiry of never-closed handovers), takeover cases in `functions/test/helpdesk/channels.unit.test.ts`, `apps/mobile/src/features/helpdesk/takeover.test.tsx`.

**Local stack (7 Nov 2026):** project functions served by `supabase functions serve` with test secrets, Help Desk WhatsApp and sender through the mock Graph harness.
- Verified number asked for a person, and the bot still answered while waiting.
- A volunteer was refused the queue, and the desk could not read the conversation before taking it.
- After the desk took it, the bot stayed silent and the messages were stored.
- The desk's replies were delivered by the pg_cron sender, from the API and from the running web build.
- Closing in the web build sent the closing message and dropped the number.
- The real `helpdesk-wa-takeover-purge` job deleted the content once the close time was 23 hours back.
- Pack switches: personal lookups and help requests are off in every built pack until the Super Admin feature-switch operation exists (phase 2 shortcut), so those two app paths answer "unavailable" on the real stack; they are covered by unit tests only.

