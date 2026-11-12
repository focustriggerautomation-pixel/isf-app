# S2 identity and audience

- **In:** channel, the raw token, event ID.
- **Out:** `{ audience, signedIn, token }`. App users: live audience from `helpdesk_api.whoami()`
  (backend side). Website and WhatsApp: `public`. Text never changes it (G-IN-06, D-013a).
- **Codes:** PASS, TOKEN_EXPIRED (treated as public), DB_UNREACHABLE (treated as public, FM-07).
- **Tests:** `functions/test/helpdesk/engine.unit.test.ts` (audience).
