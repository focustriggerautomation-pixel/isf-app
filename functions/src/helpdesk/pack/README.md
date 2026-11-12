# Pack loading (P1 to P5)

- `validate.ts`: P1 HMAC, P2 newer than active (activation only), P3 hash and 2 MB, P4 shared zod
  schema, P5 business rules (activation only).
- `cache.ts`: active pack per event in worker memory, checked at most every 30 s, re-verified on
  download (HT-S10); the last good pack stays on any failure (FM-01, FM-08).
- **Codes:** PACK_HMAC_INVALID, PACK_WRONG_EVENT, PACK_NOT_NEWER, PACK_TOO_LARGE,
  PACK_SCHEMA_INVALID, PACK_RULES_FAILED; PL DB_UNREACHABLE, STORAGE_UNREACHABLE.
- **Tests:** `functions/test/helpdesk/pack.unit.test.ts`.
