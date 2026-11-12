# S1 intake: app channel

- **In:** HTTP body `{ type: ask | choose | handover | feedback, eventId, ... }`, the bearer token.
- **Out:** a `HelpdeskRequest` for the pipeline, or a refusal status.
- **Checks:** shape (zod), 1,000-character limit, control characters stripped (G-IN-01), fixed
  feedback reasons only (HR-F-01), per-identity rate limit (G-IN-02, per worker for now).
- **Codes:** BAD_REQUEST, TOO_LONG, RATE_LIMITED, METHOD.
- **Tests:** `functions/test/helpdesk/edge.unit.test.ts`.
- The website and WhatsApp adapters are in `../website/` and `../whatsapp/`.
