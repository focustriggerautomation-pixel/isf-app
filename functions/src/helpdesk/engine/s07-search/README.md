# S7 search (L2)

- **In:** text, the pack's pre-built index, audience, thresholds.
- **Out:** one passage with its source, up to three choices, or nothing.
- **Rules:** stop words dropped, light plural stemming, rarer words weigh more; audience-filtered.
  The unmatched topic counted is a word from the pack's vocabulary only, never a raw word typed.
- **Schedule** (`schedule.ts`, owner decision 24 Nov 2026): when no answer or article is found, the
  pack's published schedule answers "when / where is X": every best-matching session (title, venue
  and details) with its day, time and venue, in time order, at most 8, "as of" the pack. Understands
  "day 2", a date, a weekday, today and tomorrow. Words only, never AI. Recorded as SCHEDULE instead
  of the search's own code, so an answered question is not a failure. Not used in "predefined only".
- **Codes:** PASS, AMBIGUOUS, SCHEDULE, NO_RESULT, INDEX_MISSING.
- **Tests:** `functions/test/helpdesk/engine.unit.test.ts` (L2), `functions/test/helpdesk/schedule.unit.test.ts`.
