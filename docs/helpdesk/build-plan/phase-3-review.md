# Phase 3 review (Help Desk engine)

Review of phase 3 against [HDP-31](hdp-31-implementation-plan.md) and the architecture (HDP-05), contract
(HDP-06), fallback (HDP-11), diagnostics (HDP-21), access (HDP-19), capacity (HDP-04, HDP-10) and
platform-limit (HDP-30) documents. Date: 7 November 2026. Code state: uncommitted work on branch
`feature/helpdesk-phase1-backend-baseline`. No code was changed for this review.

Classes: **Complete**, **Deferred** (planned for a later phase), **Blocker** (must be resolved before
phase 3 closes or before the step named), **Deviation** (differs from the pack; needs a decision).
Owner decisions are recorded in [HDP-28 tracker updates](../team/hdp-28-tracker-updates.md).

## 1. HDP-31 phase 3 scope and exit criteria

| Item | Class | Evidence or gap |
|---|---|---|
| Stages S1 to S12 in `functions/src/helpdesk/`, own bundle `_shared/helpdesk.js` | Complete | Module and bundle exist; a test enforces imports (own files, shared pack schema, zod only); a README per stage |
| Pack stages P1 to P7 | Complete | Unit tests per stage; tampered, unsigned, older, oversized, malformed and rule-failing files rejected; last good kept |
| `helpdesk` and `helpdesk-ops` functions | Complete | Both boot in the real Deno edge runtime (v1.77.9) and fail safely: chat returned the safe error with its trace ID; the scan reported the real database failure |
| Golden runner and security set | Complete | 14 event-independent security questions pass against test packs and against a pack built by the real builder |
| Batched counters and failure table | Complete | One write per worker every 10 s; counts kept while the database is down; no message text written (asserted) |
| Scan | Complete as code | Real checks, SKIP with a reason, results saved; see items 10 and 11 for the lines that cannot run yet |
| Exit: "Unit and golden tests pass; scan reports real results" | **Complete** (end-to-end run, 7 Nov 2026; see section 5). Was: blocker (evidence) | Unit and security golden tests pass (376 tests). The scan has only been shown on the failure path in the real runtime and with in-memory ports. No end-to-end run on a real stack yet: migrations not applied, no `HELPDESK_SERVICE_KEY`, no Vault secrets, so PostgREST role switching, `pack_files` reads and trigger-driven activation are unproven outside tests |

## 2. Review focus

| # | Item | Class | Finding | Action |
|---|---|---|---|---|
| 1 | Packs read from `helpdesk.pack_files`, not Storage | **Deviation** | Departs from HD-03, HD-18 and HDP-06 section 3. Forced by the platform: Storage's role cannot be granted `helpdesk_service`. Side effects: Storage outages no longer affect the Help Desk (better than FM-08); the database becomes the single source for pack reads; each publish adds up to 2 MB to the database with no pruning | Owner and tech lead decide HD-23 (and HD-26 retention); CF-16 |
| 2 | Release row and pack copy | Complete | `pack_releases` and `pack_files` are written in one transaction; the activation trigger's request is queued in the same transaction | None |
| 3 | Storage upload before the database commit | **Fixed** (7 Nov 2026) | Was: a failure after the upload left a file at `vN`, and every later build reused `vN` and failed. Now the builder reserves the version and reads the content under the event lock in its own committed step (`helpdesk.pack_version_counters`), uploads outside any transaction, then records the release and `pack_files` copy together. A failed attempt burns its number; the file it uploaded is an unreferenced orphan; the next build gets a new version and path. The automatic refresh retries a write failure once | Regression tests in `functions/test/helpdesk-content.test.ts` ("failed writes and retries"): database failure after upload, failure of the retry too, transient Storage failure, gaps, overlapping builds |
| 4 | Concurrent activation can go backwards | **Fixed** (7 Nov 2026) | `helpdesk.activate_release()` now takes a per-event lock, activates only a `ready` release newer than the active one, and returns `activated`, `already_active`, `not_newer`, `not_ready` or `not_found`; an older release is superseded instead. `activateReady()` sets aside releases not newer than the active pack without a failure row, and leaves the newer-than check to the database | Regression tests in `functions/test/helpdesk-engine.test.ts` ("activation is concurrency-safe and monotonic"): outcomes, rejected release, two overlapping runs with a stale view, two runs racing for the same release, last good pack kept. Also checked on the real local Postgres (rolled back) |
| 5 | One failing rejection stops the run | Deferred (fix with 4) | In `activateReady()`, an error writing a rejection aborts the whole run, so other events wait for the next minute | Catch per event |
| 6 | Builder failures not on the scan | Deferred (phase 5, before drills) | PACK_BUILD failures (PACK_NOT_CONFIGURED, PACK_RULES_FAILED, PACK_WRITE_FAILED) are written to `helpdesk.failures` but the scan's LIMITS line counts only platform codes, so a production publish that never produces a pack is visible only in the table (HDP-30 section 3 "no silent failures") | Add a PACK line to the scan and an alert |
| 7 | Least privilege: business data | Complete | `helpdesk_service` cannot read or write any public table and can run no function in `public`, `app` or `extensions` (0 on the real database); clients get nothing in `helpdesk` | None |
| 8 | Least privilege: inside the module | Deferred (before hosted deployment) | Matches HDP-19 ("read/write helpdesk.*") but is broader than needed: one role and one key for chat and ops, with insert, update and delete on every table, including `active_packs` and `pack_releases`. A compromised chat function could activate a rejected but signed version or delete failure rows. The phase 1 Storage grants to `helpdesk_service` are unused since item 1 | Decide HD-24; remove the unused Storage grants if HD-23 is approved; add `alter default privileges in schema helpdesk revoke all on tables from anon, authenticated` as a guard for future tables |
| 9 | Data API exposure | **Blocker (hosted deployment only)** | `helpdesk` and `helpdesk_api` are exposed in the local `config.toml` only; on the hosted project they must be added in the dashboard. Anonymous and signed-in clients are denied everywhere in `helpdesk` (tested). The scoped key is a 90-day JWT that cannot be revoked early except by rotating the project's JWT secret, and it needs the legacy JWT secret (HQ-27, unverified) | Answer HQ-27; set exposed schemas on the hosted project |
| 10 | Fallback pack (FM-08, HD-20, R-15) | Deferred (phase 5, R-15); **launch blocker** | No bundled fallback copy and no static page outside Supabase. A new worker that cannot read the database has no pack, and the reply then carries no contacts and no safety route, which breaks HDP-11's principle ("always shows the published safety route and support contacts") until R-15 is built | Build the bundled copy with R-15 in phase 5; drills HT-O04 and HT-O06 in phase 6 |
| 11 | Help-request dry run (scan API line) | Deferred (phase 5, before drills) | Needs a dry-run mode in the backend operation `createAssistanceRequest` (validate and route, write nothing), which does not exist; the scan says SKIP | Propose backend work item R-16; HQ-28 for the synthetic account |
| 12 | Scan LOOKUP line | Deferred, with a design flaw | `HELPDESK_SCAN_USER_TOKEN` is a user access token, which expires after about an hour, so the line would fail soon after any setup | Sign the synthetic user in at scan time instead (HQ-28) |
| 13 | 3,000 simultaneous requests (OS-29, HT-L2) | Deferred (phases 5 and 6, as planned) | Not tested; nothing in phase 3 proves it. Design gaps against HDP-10 to close before HT-L1: every app request calls `whoami` (public answers touch the database, HDP-10 section 1; HD-25); no per-path concurrency budgets or shedding order; no breaker on help requests and a 5 s timeout instead of 3 s; no warm-up pings; the matcher rebuilds trigram sets for every phrase on every request; a cold worker parses and validates up to 2 MB before its first answer (P-02); the rate limit is per worker only | Fix the code gaps in phase 5; decide HD-25; load tests in phase 6 on the chosen compute size |

## 3a. End-to-end run on the local stack (7 November 2026)

Setup: the three Help Desk migrations applied with `supabase migration up` (no reset; data kept);
`pg_net` enabled; local stack restarted once so PostgREST exposes `helpdesk_api` and `helpdesk`; demo
data seeded; `api`, `helpdesk` and `helpdesk-ops` run in throwaway edge-runtime containers (v1.77.9) on
the stack's network with a 7-day local `HELPDESK_SERVICE_KEY`; Vault secrets `helpdesk_ops_url` and
`helpdesk_ops_secret` set for the run and removed afterwards.

| Check | Result |
|---|---|
| Scoped key through the real data API | Accepted (the local key set holds the ES256 key and the legacy symmetric key); the anonymous key gets 401 on `helpdesk` |
| Publish through `api` (event info, FAQ, Help Desk item) | Three packs built; each written to Storage and `helpdesk.pack_files` |
| Activation through the trigger and `pg_net` | Three `helpdesk-ops` calls, all 200; v3 active, v1 and v2 superseded; no failure rows |
| Answers through `helpdesk` | Exact and variant matches from v3; safety route shown; injection refused; personal question gives "sign in" for public callers and "unavailable" for a signed-in visitor (personal lookups are off in the pack by default); invalid token treated as public |
| Counters | Batched rows in `helpdesk.stage_counters` and `answer_counts`; no message text |
| Scan | PASS on DB, LIMITS, RELEASE, pack file, FILE, SAFETY, LOOKUP (seeded visitor) and GOLDEN; SKIP on API, WHATSAPP, AI; saved to `scan_runs` |
| Tampered release through the trigger | v4 rejected (PACK_HMAC_INVALID, P1), one failure row, v3 stayed active and kept answering |

Defects found by the run and fixed (with tests where the test setup can reproduce them):

1. `npm run seed` failed: `functions/src/core/trace.ts` used a top-level `await import()`, which the seed
   script (CommonJS through tsx) cannot load. Now a static `node:async_hooks` import.
2. `updateEventInfo` and `saveVenue` failed or stored wrong JSON on the real driver: postgres.js
   JSON-encodes `jsonb` parameters itself, so a stringified value became a JSON string and broke the
   `helpdesk_contacts` and safety-route checks. Both now pass objects. PGlite (the test database) does
   not reproduce this, so it is not covered by an automated test.
3. The first request after the counters fell due returned an empty response:
   `EdgeRuntime.waitUntil is not a function` in this runtime mode. The entry point now checks for it,
   and background work can no longer break a reply (regression test in `edge.unit.test.ts`).

**Fixed 7 Nov 2026** (pre-existing in ISFApp): the same `jsonb` pattern was used for audit details,
idempotency results, publication history snapshots, import jobs, registration arrival data and task
submissions. On the real driver all of them were stored as JSON strings (on the local stack: 20 of 20
audit rows, 8 of 8 idempotency results, 6 of 6 arrival records), and a retried operation replayed
its stored result as a string spread into an object.

- Root cause fixed once: `postgresTypes` in `functions/src/edge/postgres.ts` makes postgres.js send an
  already-encoded string as is and encode anything else once (the same as PGlite). Every client uses
  it: the `api`, `import-api` and `push` functions and the seed script; a test enforces this.
- Stored data repaired by migration `20261108000100_jsonb_repair.sql` (`app.repair_stringified_jsonb()`):
  string values in public `jsonb` columns that hold a JSON object or array are converted; other strings
  are left; safe to re-run. Local stack: all string-stored values repaired; a re-run changed nothing.
- Tests: `functions/test/postgres.unit.test.ts` (serializer, wiring) and
  `functions/test/jsonb-repair.test.ts` (the replay bug reproduced, the repair, re-run, client access).
- Real driver check: a help request retried with the same operation ID through the `api` function
  replayed the original result (`replayed: true`), created one request, and stored its result as an
  object.

## 3. Owner decisions needed

Recorded in [HDP-28 tracker updates](../team/hdp-28-tracker-updates.md):

- **HD-23** (and CF-16): approve the `pack_files` read path or choose an alternative.
- **HD-24**: split the Help Desk role into chat and ops roles.
- **HD-25**: accept up to 60 seconds of role-change delay in the Help Desk for capacity.
- **HD-26**: pack version retention for rollback.
- **HQ-27**: JWT signing mode of the event project (blocks hosted deployment).
- **HQ-28**: one synthetic account in the event project for the scan.

## 4. Recommendation

**Phase 3 can formally close once HD-23 is decided** (approved, or accepted provisionally by the tech
lead). The consistency defects (items 3 and 4) are fixed and the exit criteria now have end-to-end
evidence on the local stack (section 3a).

Close phase 3 when:

1. ~~Items 3 and 4 are fixed, with tests.~~ Done 7 Nov 2026. Item 5 (one failing rejection stops the run) is still open.
2. ~~One end-to-end run on the local stack passes.~~ Done 7 Nov 2026 (section 3a).
3. HD-23 is approved, or accepted provisionally by the tech lead with the owner's decision pending.

**Phase 4 can begin in parallel** for work that depends only on the `helpdesk` request and reply contract:
the app's Ask screen, the website adapter and help page, and asking HQ-26 (WhatsApp OTP delivery) as
planned at phase 4 start. Hosted deployment of any Help Desk function waits for HQ-27 and the exposed-schema
setting. Items 6, 8, 10, 11, 12 and 13 stay on the phase 5 list.
