# Operations

- `activate.ts`: P6 golden questions (security set always; the event's set, required in production)
  and P7 activation; older ready releases superseded; PACK_STALE after 2 minutes.
- `golden.ts`: the golden runner and the security golden set.
- `counters.ts`: batched counters and failure rows, flushed every 10 s, kept while the database is down.
- `scan.ts`: the scan (HDP-21 section 5); real checks, SKIP with a reason when a check cannot run.
- **Tests:** `functions/test/helpdesk/ops.unit.test.ts`.
