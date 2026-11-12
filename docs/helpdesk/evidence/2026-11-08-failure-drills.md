# Failure drill evidence, 2026-11-08

| | |
|---|---|
| Date | 2026-11-08T09:52:15.093Z |
| Environment | local Supabase stack (http://localhost:54321), functions served by `supabase functions serve` |
| Event and pack version | startup-jathara-2026, active v46 at the end |
| Code version | 86ee620 (with uncommitted changes) |
| Run by | Arush Kumar |

| ID | Drill | Result | Observed |
|---|---|---|---|
| HT-O02 | Stop the backend lookup | INCONCLUSIVE | personal lookups are switched off in the active pack, so "unavailable" does not prove the failure path<br>public answer: 200 answer "The drill venue is Hall A."<br>personal answer: 200 unavailable "Your information is unavailable right now. Please try again later or contact the" |
| HT-O03 | Push a broken pack | PASS | forged v42: rejected; active v41 (was v41), never the forged one; failure rows (alert): 1<br>activation result: []<br>public answer still served: answer |
| HT-O04 | Database unreachable for 120 s | PASS | public pack copy on the static host: v43 (active v43)<br>public answers during the outage: 17/17<br>personal answers failing gracefully (a reply, no 5xx): 17/17; outcomes: 200 sign_in<br>recovered after unpause: 0 s |
| HT-O05 | Publish a wrong answer, then roll back | PASS | wrong answer live after 28 s<br>rollback live after 32 s (target under 5 minutes) |
| HT-O01 | Kill one engine instance | NOT RUN | staging: needs several Edge workers (one local runtime only) |
| HT-O06 | Whole Supabase project unreachable | NOT RUN | run in phase 5 (static page with the gateway stopped); repeat on staging |
| HT-O07 | Restore from backup to a spare project | NOT RUN | owner action: needs the Pro plan backups and a spare project (R-13) |
