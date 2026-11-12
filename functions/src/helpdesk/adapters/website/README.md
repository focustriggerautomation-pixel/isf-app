# S1 intake: website channel

- **In:** HTTP body `{ type: session | start | ask | choose | feedback, eventId, ... }` from an allowed
  `Origin`, with `x-helpdesk-session` after the first call.
- **Out:** a session token (30 minutes, bound to origin and event), or a `HelpdeskRequest` with
  channel `website` and no user token (public answers only).
- **Checks:** exact origin (HT-S16), Turnstile `success` and hostname (HQ-15), new sessions per
  network source in the database (HT-S08), session signature and expiry (HT-S07), no help requests
  (D-013e), fixed feedback reasons.
- **Codes:** ORIGIN_DENIED, BOT_CHECK_FAILED, TOKEN_INVALID, RATE_LIMITED, BAD_REQUEST, TOO_LONG.
- **Tests:** `functions/test/helpdesk/channels.unit.test.ts`. Page: `apps/helpdesk-web/`.
