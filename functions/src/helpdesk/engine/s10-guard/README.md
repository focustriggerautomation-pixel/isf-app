# S10 guard

- **Input side:** manipulation phrases (G-IN-05), always-refused topics and other people's data
  (HDP-17 section 4), off-topic chat (G-OUT-08).
- **Output side:** audience filter (G-OUT-01), expired items never current (G-OUT-03), personal-data
  scan: phone numbers and e-mails only from published contacts or the caller's own lookup; on
  WhatsApp anything from a lookup or any reference code is blocked (G-OUT-02, G-RT-02).
- **Codes:** PASS, REFUSED_MANIPULATION, REFUSED_RESTRICTED, REFUSED_OTHERS_DATA, OFF_TOPIC,
  AUDIENCE_MISMATCH, EXPIRED, GUARD_PII_BLOCKED, NO_TEXT.
- **Tests:** `functions/test/helpdesk/engine.unit.test.ts` (guardrails), security golden set (`ops/golden.ts`).
