# 04 · Targets and Definitions

> Generated from `helpdesk-docs/ISF_AI_Help_Desk_Pack_v0.3_2/HDP-04_Targets_and_Definitions.docx` by `scripts/convert-helpdesk-docs.py`. The .docx is authoritative; do not edit this copy.

*ISF AI Help Desk document pack*

| **Document** | **HDP-04 Targets and Definitions (non-functional targets and how each is measured)** |
|---|---|
| Version | 0.3 draft for team review, 7 November 2026 |
| Reusable | Yes. Targets may be adjusted per event in the event pack’s capacity profile |
| Important | Every number here is a **Proposed starting value**, not a measurement. Nothing has been run. A target counts as met only with recorded test evidence (P6). |

## 1. What “at least 3,000 concurrent” means

The owner requires at least 3,000 concurrent requests and queries (OS-08), and on 7 Nov 2026 clarified that this means **3,000 simultaneous Help Desk bot requests, not 3,000 app users** (OS-29). This replaces the FRS range of 2,000 to 3,000 (CF-06). That is meaning B below. Meaning A is still tested because it is the realistic crowd pattern, but the pass line is the owner’s:

| **Meaning** | **Example** | **Load on the servers** |
|---|---|---|
| A. 3,000 people using the Help Desk at the same time | Each sends a question every 10 to 20 seconds | About 150 to 300 requests per second |
| B. 3,000 requests being processed at the same instant | Requests take 0.2 s each on average | About 15,000 requests per second (requests in flight = arrival rate × time per request) |

**Definition (HD-09, settled by OS-29):** the Help Desk must pass **both**; the owner’s requirement is HT-L2:

- **HT-L1 sustained:** 3,000 simultaneously active virtual users with realistic pauses and the traffic mix below, for 30 minutes, across app, website and API.
- **HT-L2 burst:** a sudden rise to 3,000 requests in flight on the public answer path for 5 minutes (for example everyone asking “where is lunch” after an announcement).

**WhatsApp is different.** Meta limits each business number to 80 messages per second by default, counting messages in both directions; the higher 1,000 per second tier needs messaging to at least 100,000 unique users in 24 hours, which one event will not reach **[X]**. So WhatsApp capacity is capped by Meta, not by our servers. The Help Desk queues WhatsApp work and sends replies at no more than the allowed rate. The test **HT-L3** proves that a burst of 3,000 WhatsApp messages is accepted (acknowledged to Meta within target), queued, and answered in order, with an expected delay that is reported honestly.

## 2. Planning traffic mix (assumption until real data exists)

| **Request type** | **Share** |
|---|---|
| Predefined answers (exact or menu match) | 60% |
| Approved-content search | 20% |
| Personal lookups (signed-in app) | 10% |
| Help-request preview and submit | 3% |
| Website session start and bot checks | 5% |
| AI step (only if switched on; 0% while off) | ≤ 2% of answered questions, protected by its own budget |

## 3. Speed targets (server time, Proposed)

| **Measure** | **p95** | **p99** |
|---|---|---|
| Predefined answer (L1) | 150 ms | 400 ms |
| Content search answer (L2) | 300 ms | 800 ms |
| Personal lookup answer (L3, depends on backend) | 800 ms | 2 s |
| WhatsApp webhook acknowledgement to Meta | 250 ms (Meta’s own target is a median under 250 ms with fewer than 1% over 1 s) | 1 s |
| WhatsApp reply sent after message received, normal load | 2 s | 5 s |
| AI step, if ever enabled | 4 s, then fall back | hard timeout 6 s |
| Website first answer after page load (end to end, 4G) | 1.5 s | 3 s |

## 4. Reliability targets (Proposed)

| **Measure** | **Starting value** | **Notes** |
|---|---|---|
| Availability during event days | 99.9% of minutes with the Help Desk answering (predefined answers and fallbacks count) | Supabase offers an uptime guarantee only on Enterprise **[X]**; this target is ours, protected by the fallbacks in HDP-11 and measured by an external probe (HDP-30, P-05) |
| Error rate under sustained load | below 0.5% of requests | Deliberate load-shedding counted separately |
| Recovery after a Help Desk worker stops | immediate (Supabase starts new workers; the request gets a safe retry message) |  |
| Recovery after total Help Desk or project loss | fallback content immediately (app bundle, page outside Supabase, print); service restored within 1 hour or a restore to a spare project started (HDP-30, P-05) |  |
| Pack freshness | a published change reaches the Help Desk within 2 minutes | Push plus scheduled pull (HDP-06) |
| Data loss on failure | Help Desk holds no primary data; WhatsApp messages stored before answering, so none lost; at most 10 seconds of counters | Primary data lives in ISFApp’s tables |

## 5. Quality targets (owner sets the final thresholds, D-016e **[C]**)

| **Measure** | **Starting value** |
|---|---|
| Correct answer found for in-scope golden questions | ≥ 90% |
| Wrong answer given (a fact that is not in approved content) | 0 allowed in the golden set |
| Correct refusal for out-of-scope and manipulative questions | 100% of the security golden set |
| Correct handover offered when required | ≥ 95% |
| Personal data shown to the wrong person | 0 in every negative test (a test result, not a promise) |

## 6. Security targets

- No secrets in code, the app, the website or logs.
- Every webhook call without a valid signature is rejected (100% in tests).
- Rate limits applied per user, per WhatsApp number and per website session, with a separate budget per channel.
- All traffic encrypted in transit (TLS 1.2 or later).

## 7. How each target is measured

| **Target** | **Tool or method** | **Evidence kept** |
|---|---|---|
| Speed and capacity | Load tests HT-L1 to HT-L4 and HT-L6 on the staging Supabase project at the production size (HDP-10) | Test scripts, raw results, dashboards, date and pack version |
| Availability | External probe every 30 s during event days | Probe log |
| Quality | Golden question set run on every pack change and before launch (HDP-22) | Pass report per run |
| Security | Negative tests, signature tests, injection tests (HDP-22) | Test report |

## 8. “No problems from the Help Desk” (OS-21)

Made measurable as zero wrong facts in the golden set, zero personal-data leaks in negative tests, no raw errors shown on any failure path, no lost WhatsApp messages, every fault named by the scan within 30 seconds, and the safety route reachable in every mode. Full list and evidence: HDP-30 section 3.

## 9. What would change these targets

Real attendee numbers (FRS Q2), the hosting budget (FRS Q6), the downtime tolerance (FRS Q3), and the first measured results.
