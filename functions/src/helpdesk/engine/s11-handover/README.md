# S11 handover

- **In:** confirmed description and operation ID from a signed-in app user.
- **Out:** an ISFApp help request through `api createAssistanceRequest` (source `helpdesk`).
- **Rules:** preview first, then send; "sent" only after the api confirms (D-015e); the only write
  the Help Desk causes (G-RT-03). Not on the website or WhatsApp.
- **Codes:** PREVIEW, PASS, HELPREQ_FAILED (backend), ROUTE_UNAVAILABLE.
- **Tests:** `functions/test/helpdesk/engine.unit.test.ts` (handover).
