# S12 delivery

- `wording.ts`: fixed wording from the pack's templates; development defaults only when a
  non-production pack lacks one (production packs must have all, stage P5).
- `../pipeline.ts` builds the reply and counts every stage code, the answer served and failures.
- **Codes:** the reply outcome (ANSWER, NOT_FOUND, REFUSAL, ...) with latency for p95.
- WhatsApp sending (WA_SEND_FAILED, WA_RATE_LIMITED) arrives in phase 4.
