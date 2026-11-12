# 30 · Platform Limits and Trade-off Register

> Generated from `helpdesk-docs/ISF_AI_Help_Desk_Pack_v0.3_2/HDP-30_Platform_Limits_and_Tradeoff_Register.docx` by `scripts/convert-helpdesk-docs.py`. The .docx is authoritative; do not edit this copy.

*ISF AI Help Desk document pack*

| **Document** | **HDP-30 Platform Limits and Trade-off Register (one backend on Supabase)** |
|---|---|
| Version | 0.3 draft for team review, 7 November 2026 |
| Reusable | Yes; recheck the platform facts before every event |
| Purpose | OS-20: no trade-off of the one-backend design may hinder a non-negotiable, and each must be minimised. OS-21: no problems raised from the Help Desk. This document lists every known trade-off, how it is minimised, what risk remains, how it is tested, and who signs it off |
| Facts | Supabase and Meta facts **[X]** from their public documentation, checked 6 November 2026 |

## 1. Summary

| **ID** | **Trade-off or limit** | **Level after minimising** | **Non-negotiable it could touch** | **Hinders it?** |
|---|---|---|---|---|
| P-01 | Memory per worker | Low | Fast | No, with the size cap |
| P-02 | Cold starts | Low | Fast | No, if HT-L6 passes |
| P-03 | Execution time limits | Low | Fast; no lost messages | No |
| P-04 | Concurrency and connection limits | Medium until tested | At least 3,000 | Not if HT-L1 to HT-L6 pass on the chosen size |
| P-05 | Single point of failure (one project, one region) | Medium, accepted | Always available | Softened by fallbacks; owner signs |
| P-06 | Log volume limit | Low | Find faults in seconds | No; batched counters replace logs |
| P-07 | Realtime connection quota (app) | Low after R-09 | At least 3,000 | No, with add-on and fewer live screens |
| P-08 | WhatsApp throughput per number (Meta) | Medium (external) | Fast on WhatsApp | Delay in bursts, shown honestly |
| P-09 | Shared deploys and quotas between app and Help Desk | Low | Isolation | No; separate functions, bundles and budgets |
| P-10 | Cost and spend limits | Low | Available | No, if the plan and caps are set before the event |

## 2. Details

### P-01 Memory exhaustion

- **Fact:** 256 MB per Edge Function worker; exceeding it stops the request with status 546.
- **Minimised by:** JSON file capped at 2 MB per event; only events actually asked about are loaded; large documents linked, not embedded; no per-request copies of the file.
- **Remaining:** none expected; watched through the EDGE_546_RESOURCE counter.
- **Test:** HT-L1, HT-L6 (zero 546 responses).

### P-02 Cold start latency

- **Fact:** Supabase reported (July 2025) average start-up 42 ms, p95 86 ms, p99 460 ms, worst 1.63 s.
- **Minimised by:** search index pre-built in the JSON file; file fetched once per worker and cached; scheduled warm-up pings during event hours and before announced peaks; fallback copy bundled in the function so a new worker can answer even before the download finishes.
- **Remaining:** an occasional slower first reply.
- **Test:** HT-L6 measures p99 including cold starts against HDP-04 targets.

### P-03 Execution timeout

- **Fact:** 2 seconds of CPU per request (waiting on the network does not count); 150 seconds without a response returns 504; total worker run time 150 s (free) or 400 s (paid).
- **Minimised by:** matching uses milliseconds of CPU; own timeouts far below the limits (lookup 1.5 s, help request 3 s, AI 5 s); WhatsApp messages stored before answering; a sweeper re-processes any message whose worker stopped.
- **Remaining:** none expected.
- **Test:** HT-L3, HT-L4; zero 504 responses.

### P-04 Concurrency and connection limits

- **Facts:** no published concurrency cap for Edge Functions (they scale automatically, so only a test can prove capacity); database connection limits depend on compute size (for example Medium: 120 direct, 600 pooled; Large: 160 and 800).
- **Minimised by:** public answers use no database; Help Desk uses the HTTP data API (Supabase’s own pool) instead of direct connections; counters batched; separate budgets per channel; shedding order; compute size chosen from test results.
- **Remaining:** unknown until tested.
- **Test:** HT-L1, HT-L2, HT-L6 on the staging project at the production size. **Launch blocked until they pass.**

### P-05 Single point of failure

- **Facts:** one Supabase project lives in one region with one primary database; read replicas are read-only and can lag; no automatic primary failover is documented; an uptime guarantee (99.9%) exists only on Enterprise.
- **Minimised by:** public answers keep working through database and Storage outages (file in memory); fallback copy bundled in the function; app’s bundled fallback; static help page hosted outside Supabase and refreshed every 15 minutes; printed help numbers and safety route; daily exports; tested restore to a spare project; Pro plan (no inactivity pause).
- **Remaining:** if the whole project is down, no live answers until it returns; only fallbacks work. Removing this entirely needs a second provider, which conflicts with OS-18.
- **Test:** drill HT-O06 (project unreachable) and HT-O07 (restore).
- **Sign-off:** owner accepts the remaining risk on the launch checklist (HDP-26, L-10).

### P-06 Log volume limit

- **Fact:** function logs are limited to 100 events per 10 seconds.
- **Minimised by:** counters and failures written to helpdesk tables in batches; function logs used only for start-up and configuration errors (HDP-21).
- **Remaining:** counters can be up to 10 seconds behind.
- **Test:** HT-L6 shows no log-limit warnings and complete counters.

### P-07 Realtime quota

- **Fact:** Pro includes 500 peak Realtime connections; more cost $10 per 1,000.
- **Minimised by:** the Help Desk opens no Realtime connections; ISFApp screens that do not need live updates refresh on a timer (R-09); add-on purchased for the expected peak.
- **Test:** HT-L1 measures peak connections.

### P-08 WhatsApp throughput

- **Fact:** 80 messages per second per number by default; higher tiers need far more users than one event.
- **Minimised by:** store-first queue; replies sent at the allowed rate; app promoted during peaks; honest “you may wait a moment” message when the queue is long.
- **Remaining:** waits of about a minute in a 3,000-message burst.
- **Test:** HT-L3.

### P-09 Shared deploys and quotas

- **Fact:** app and Help Desk share one project’s quotas and deploy tooling.
- **Minimised by:** separate Edge Functions and bundles (a Help Desk deploy cannot break api, and the reverse); separate migrations files; Help Desk role without access to business tables; per-function rollback; each team deploys only its own functions.
- **Test:** deploy drill on staging; rollback drill.

### P-10 Cost and spend

- **Fact:** usage beyond plan quotas is billed or capped depending on spend settings.
- **Minimised by:** plan, compute size and add-ons set two weeks before the event; spend cap settings reviewed so the project is not cut off mid-event; WhatsApp cost cap with “contacts only” mode.

## 3. “No problems from the Help Desk” made measurable (OS-21)

No system can promise that nothing will ever go wrong. This pack makes the requirement concrete as launch conditions with evidence:

| **Requirement** | **Measure** | **Evidence** |
|---|---|---|
| No wrong facts | 0 wrong answers in the golden set on every channel | Golden report (HDP-22) |
| No personal-data leaks | 0 failures in every negative and cross-user test | Security report |
| No raw errors shown | 100% of failure paths show a plain message, trace ID and contacts | Failure-path tests, drills |
| No lost WhatsApp messages | 0 lost in HT-L3 and HT-L4 | Load report |
| No silent failures | Every failure code has an alert or board tile with an owner | Alert review |
| Problem located fast | Every drill fault named by the scan within 30 seconds | Drill records |
| Safety always reachable | Safety route shown in every mode, including fallback and print | Drill HT-O06 |

## 4. Sign-off

| **Role** | **Accepts P-05 remaining risk and the plan above** | **Date** |
|---|---|---|
| Owner |  |  |
| Tech lead |  |  |
