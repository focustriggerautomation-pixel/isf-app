# S1 intake and S12 delivery: WhatsApp channel

- **In:** Meta webhook POST (raw body, `X-Hub-Signature-256`), and the one-time GET verification.
- **Out:** messages in the outbound queue, sent by `sendQueued` (right after answering, and by the
  `helpdesk-wa-send` schedule through `helpdesk-ops`).
- **Files:** `meta.ts` (signature, webhook parsing, message formats, Graph client), `secure.ts`
  (number hash, AES-GCM, codes), `otp.ts` (verification rules, event-days session), `worker.ts`
  (store, process, send, sweep).
- **Rules:** store first, then 200 (500 if storing fails, so Meta retries); OTP before any answer;
  channel `whatsapp` with no user token, so never a personal lookup (OS-27, HT-S18); number and
  message kept encrypted only until answered or sent.
- **Codes:** SIG_INVALID, DB_UNREACHABLE, PAYLOAD_UNREADABLE, WA_OTP_*, WA_LOCKED, WA_SEND_FAILED,
  WA_GAVE_UP.
- **Tests:** `functions/test/helpdesk/channels.unit.test.ts`, `functions/test/helpdesk-channels.test.ts`.
- **Staff takeover (HR-H-04, HQ-29):** "Talk to a person" opens a takeover; messages are stored
  encrypted only while it is open; the bot is silent while staff hold it. Staff act through the api
  (`functions/src/whatsapp/takeover.ts`). See `docs/helpdesk/build-plan/phase-4-notes.md` section 4.
- **Not built:** the "which event?" step (one number per event).
