# S5 secrets

- **In:** the message. **Out:** the message with suspected passwords, codes and card numbers removed.
- **Rules:** G-IN-04, D-014f. The reply carries a warning; the secret is never stored or repeated.
  "dress code" and "reset my password" are left alone.
- **Codes:** PASS, SECRET_SUSPECTED.
- **Tests:** `functions/test/helpdesk/engine.unit.test.ts` (secrets), HT-S11 check in the bookkeeping test.
