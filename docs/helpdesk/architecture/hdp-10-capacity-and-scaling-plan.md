# 10 · Capacity and Scaling Plan

> Generated from `helpdesk-docs/ISF_AI_Help_Desk_Pack_v0.3_2/HDP-10_Capacity_and_Scaling_Plan.docx` by `scripts/convert-helpdesk-docs.py`. The .docx is authoritative; do not edit this copy.

*ISF AI Help Desk document pack*

| **Document** | **HDP-10 Capacity and Scaling Plan (one backend on Supabase)** |
|---|---|
| Version | 0.3 draft for team review, 7 November 2026 |
| Reusable | Yes; each event sets its expected numbers in its capacity profile |
| Important | A **plan**, not a result. Nothing has been load-tested. “At least 3,000” (OS-08) is proven only by HT-L1 to HT-L6 with recorded evidence on a paid Supabase project |

## 1. Why the Help Desk stays fast on a shared backend

- **Public answers never touch the database.** Each Help Desk worker keeps the active JSON file and its pre-built index in memory; matching takes milliseconds of CPU. About 80% of requests (HDP-04 mix) are served this way.
- **Personal lookups** (about 10%) go through Supabase’s data API with the user’s token, which uses Supabase’s own connection pool, not one connection per worker.
- **WhatsApp** is stored first, answered second, sent within Meta’s rate.
- **Counters** are batched (one write per worker every 10 seconds), not one write per request.

## 2. Supabase plan and size (Proposed, to confirm by load test)

| **Item** | **Starting choice** | **Facts [X] (checked 6 Nov 2026)** |
|---|---|---|
| Plan | **Pro** for the event project (the free plan cannot carry the event) | Pro from $25 per month; free plan: shared CPU, 500 MB memory, no backups, pauses after one week idle |
| Compute size | Start load tests on **Medium** (about $60 per month, 4 GB, 120 direct and 600 pooled connections); move to **Large** (about $110, dedicated 2 CPUs, 8 GB, 160 and 800) or larger if tests require | Sizes from Nano to 16XL |
| Realtime | Add Realtime connections for the app’s live screens (estimate 1 per active app user) | Pro includes 500 peak connections; extra $10 per 1,000 |
| Edge Function calls | Within Pro’s quota | Pro includes 2 million per month; then $2 per million |
| Backups | Pro daily backups plus manual exports before and after each event day (ISFApp README); consider point-in-time recovery for event weeks | Free plan has none |
| Staging | A separate paid project of the same size for load tests (can be paused or deleted afterwards) |  |

Costs are estimates from the public pricing page; the owner has said Supabase infrastructure costs will be funded as needed (OS-32); the exact plan and size are chosen by the load tests.

## 3. Planning numbers (assumptions until measured)

| **Assumption** | **Value** |
|---|---|
| Active users at peak | 3,000 |
| Questions per active user | One every 10 to 20 seconds while chatting |
| Requests per second | About 150 to 300 sustained |
| Burst | 3,000 requests in flight on the public path |
| CPU per public answer | Under 10 ms |
| JSON file | Up to 2 MB, pre-built index included |

## 4. Protecting the backend under load

| **Protection** | **Detail** |
|---|---|
| Separate budgets | Public answers, lookups, help requests, WhatsApp and (if ever) AI each have their own concurrency limit inside the Help Desk |
| Own timeouts | Lookup 1.5 s, help request 3 s, AI 5 s; all far below Supabase’s 150-second request limit |
| Circuit breakers | Lookup, help request, Storage, Meta send API, AI provider |
| Shedding order | Safety route and contacts are kept longest; then predefined answers; then search; then lookups; then help requests; then counters; AI first to go (HDP-11) |
| Warm-up | Scheduled pings to the Help Desk functions every few minutes during event hours and before announced peaks |
| App load | The Ask screen opens no Realtime connection; app screens that do not need second-by-second updates refresh on a timer instead (HDP-29 R-09) |

## 5. Load tests (on the staging project)

| **Test** | **What** | **Pass condition (Proposed)** |
|---|---|---|
| HT-L1 Sustained | 3,000 active virtual users across app and website with realistic pauses and the HDP-04 mix, 30 minutes, **while the app’s own traffic runs at its expected level** | HDP-04 speed targets met; error rate below 0.5%; no 546 (resource limit) or 504 responses |
| HT-L2 Burst | Ramp to 3,000 requests in flight on the public path in 10 seconds, hold 5 minutes | p99 within twice the target; nothing lost; recovery within 2 minutes |
| HT-L3 WhatsApp burst | 3,000 inbound messages in 60 seconds against a Meta mock | Every message acknowledged within 1 s; no duplicates; all answered; send rate never above the limit |
| HT-L4 Failure under load | During HT-L1: database made unreachable for 2 minutes; Storage unreachable; api returning errors; a broken JSON file published | Public answers continue; personal answers and help requests fail gracefully with contacts; last good file stays; scan names each fault |
| HT-L5 AI path (only if CF-01 enables it) | AI under its budget, timeout and cost cap | Baseline answers continue |
| HT-L6 Cold starts and limits | Requests spread so many new workers start; connection-limit burst on lookups; log volume check | p99 including cold starts within target; no connection errors; no log-limit warnings |

Evidence kept: scripts, project size, JSON file version, raw results, graphs, and a signed one-page summary.

## 6. WhatsApp and “3,000”

At 80 messages per second per number, a burst of 3,000 questions means about 6,000 messages (in and out), roughly 75 seconds of capacity. The Help Desk accepts everything at once and replies as fast as Meta allows; the expected wait is shown honestly. During announced peaks, posters and announcements point people to the app first.
