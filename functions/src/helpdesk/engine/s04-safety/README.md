# S4 safety (L0)

- **In:** the message, the pack.
- **Out:** a safety block (published route, guidance, contacts) shown first; the ladder continues.
- **Rules:** fixed English phrases plus organiser phrases published as synonyms with intent
  `safety.urgent`. Broad on purpose: when unsure, show it (D-015f). Never AI (D-016b(6)).
- **Codes:** PASS, SAFETY_ROUTE_SHOWN, SAFETY_ROUTE_MISSING (critical, content owner).
- **Tests:** `functions/test/helpdesk/engine.unit.test.ts` (L0), security golden set.
