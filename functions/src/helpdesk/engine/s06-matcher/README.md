# S6 matcher (L1)

- **In:** normalised text, the pack, the caller's audience, thresholds.
- **Out:** one answer, a short list to choose from, or nothing.
- **Rules:** character-trigram similarity against question variants and synonym lists; accept above
  0.85 and 0.10 ahead (Proposed, HDP-07); never guess between close answers (D-014a). Personal-data
  answers are still matched for public callers so they get the neutral "sign in" reply.
- **Codes:** PASS, AMBIGUOUS, NO_MATCH.
- **Tests:** `functions/test/helpdesk/engine.unit.test.ts` (L1).
