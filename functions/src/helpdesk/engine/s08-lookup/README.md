# S8 lookup (L3)

- **In:** the user's own token, the lookup kind, event. **Out:** fields filled into the approved template.
- **Rules:** signed-in app users only (G-RT-01); 1.5 s timeout, one retry; breaker open 30 s after
  repeated failures (FM-03); results never stored or logged.
- **Codes:** PASS, PUBLIC_CHANNEL, LOOKUPS_OFF, LOOKUP_DENIED, LOOKUP_TIMEOUT, LOOKUP_ERROR,
  TEMPLATE_MISSING_LANG. LOOKUP_* point to the backend (`helpdesk_api.lookup`).
- **Tests:** `functions/test/helpdesk/engine.unit.test.ts` (L3); `functions/test/helpdesk-content.test.ts` (the SQL function).
