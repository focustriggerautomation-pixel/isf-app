# S7 search (L2)

- **In:** text, the pack's pre-built index, audience, thresholds.
- **Out:** one passage with its source, up to three choices, or nothing.
- **Rules:** stop words dropped, light plural stemming, rarer words weigh more; audience-filtered.
  The unmatched topic counted is a word from the pack's vocabulary only, never a raw word typed.
- **Codes:** PASS, AMBIGUOUS, NO_RESULT, INDEX_MISSING.
- **Tests:** `functions/test/helpdesk/engine.unit.test.ts` (L2).
