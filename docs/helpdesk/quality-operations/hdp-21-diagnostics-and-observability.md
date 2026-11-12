# 21 · Diagnostics and Observability

> Generated from `helpdesk-docs/ISF_AI_Help_Desk_Pack_v0.3_2/HDP-21_Diagnostics_and_Observability.docx` by `scripts/convert-helpdesk-docs.py`. The .docx is authoritative; do not edit this copy.

*ISF AI Help Desk document pack*

| **Document** | **HDP-21 Diagnostics and Observability (finding a fault in seconds inside one backend)** |
|---|---|
| Version | 0.3 draft for team review, 7 November 2026 |
| Reusable | Yes |
| Status | Goal owner-stated (OS-12). Mechanisms **Proposed** (HD-05, HD-19) |

## 1. Goal

When something breaks, the team sees **which part** broke within seconds, by looking only at the Help Desk, without reading the codebase. Tools: **trace IDs and stage codes**, **batched counters and a failure table**, **the scan**, **the health board**.

## 2. Why not one log line per request

Supabase limits Edge Function logs to **100 log events per 10 seconds** **[X]**. At 300 requests per second, per-request logging would be cut off exactly when it is needed. So:

| **What** | **Where** | **How often** |
|---|---|---|
| Every stage result (pass or code), counted | helpdesk.stage_counters (per minute, stage, code, channel) | Each worker flushes every 10 seconds |
| Every **failed** request, one row | helpdesk.failures (trace ID, stage, code, pack version) | Immediately, batched per second |
| A small sample of successful requests | helpdesk.failures with code SAMPLE_OK (1 in 1,000) | As they happen |
| Function log lines | Supabase function logs | Only startup, configuration errors and flush failures |

## 3. Trace IDs and stage codes

Every request gets a trace ID (shown to the user on any error, for example “Reference: 7F3K-92QD”). Stage codes:

| **Stage** | **Name** | **Example codes** |
|---|---|---|
| S1 | Channel intake | SIG_INVALID, TOKEN_INVALID, ORIGIN_DENIED, BOT_CHECK_FAILED, RATE_LIMITED, TOO_LONG, DUPLICATE |
| S2 | Identity and audience | TOKEN_EXPIRED (treated as public), ROLE_UNKNOWN |
| S3 | Event context | EVENT_UNKNOWN, EVENT_ARCHIVED, ASKED_USER |
| S4 | Safety | SAFETY_ROUTE_SHOWN, SAFETY_ROUTE_MISSING (critical) |
| S5 | Secrets | SECRET_SUSPECTED |
| S6 | Matcher | NO_MATCH, AMBIGUOUS |
| S7 | Search | NO_RESULT, INDEX_MISSING |
| S8 | Lookup | LOOKUP_TIMEOUT, LOOKUP_ERROR, LOOKUP_DENIED, TEMPLATE_MISSING_LANG |
| S9 | AI | DISABLED, TIMEOUT, BUDGET, CHECKER_REJECTED |
| S10 | Guard | GUARD_PII_BLOCKED, AUDIENCE_MISMATCH |
| S11 | Handover | HELPREQ_FAILED, ROUTE_UNAVAILABLE |
| S12 | Delivery | WA_SEND_FAILED, WA_RATE_LIMITED, CLIENT_GONE |
| P1–P7 | JSON file | PACK_HMAC_INVALID, PACK_TOO_LARGE, PACK_SCHEMA_INVALID, PACK_RULES_FAILED, PACK_GOLDEN_FAILED, PACK_STALE |
| PL | Platform | EDGE_546_RESOURCE, EDGE_504_TIMEOUT, DB_UNREACHABLE, STORAGE_UNREACHABLE, FLUSH_FAILED |

No message text and no lookup results in any of these records (HDP-18).

## 4. Reading a failure in one line

| **What you see** | **Meaning** | **Where to look** |
|---|---|---|
| Many S1 SIG_INVALID | WhatsApp signature failing | App Secret changed, or attack (FM-09) |
| Many S8 LOOKUP_TIMEOUT | Backend lookup slow | Lookup function, database load (FM-03) |
| P1 PACK_HMAC_INVALID | File signed with a different secret | Secrets on builder vs Help Desk |
| PACK_STALE | Publish happened, activation did not | Activation webhook and cron (FM-02) |
| S6 NO_MATCH rising for one topic | Missing content | Content owner |
| PL EDGE_546_RESOURCE rising | Workers hitting memory or CPU limits | JSON file size; recent code change |
| S4 SAFETY_ROUTE_MISSING | File without safety route | **Critical**: content owner now |

## 5. Health and the scan

helpdesk-ops exposes:

- **health:** a cheap check used by external probes (function up, active file loaded).
- **scan** (POST /functions/v1/helpdesk-ops with action scan, protected by HELPDESK_OPS_SECRET; also a button in ISFApp’s admin area). It runs in under 30 seconds and returns:

```text
EVENT  startup-jathara-2026         file v42 active, 3 min old        PASS
FILE   hmac / schema / rules         last release 09:15, active        PASS
SAFETY route present (en, hi, or)                                     PASS
DB     helpdesk schema read/write                                     PASS
STORAGE file download                                                 PASS
LOOKUP synthetic user, registration.status   p95 420 ms               PASS
API    help-request dry run (synthetic user)                          PASS
WHATSAPP last delivery 8 s ago; signature failures 0 in 5 min         PASS
WHATSAPP queue 12 waiting; oldest 3 s                                 PASS
AI     disabled                                                       SKIP
LIMITS 546 errors 0 / 504 errors 0 in 5 min; flush ok                 PASS
GOLDEN 120 questions: 118 pass, 2 fail -> list                        FAIL
RESULT 1 failing area -> CONTENT (ans_lunch_day2, ans_parking)
```

Every check is real (no fixed “HEALTHY” values), uses synthetic users only, and names the owner to call. Results are saved in helpdesk.scan_runs.

## 6. Health board

An admin screen in ISFApp (Super Admin) plus Supabase’s own reports: requests per minute by channel and level; p95 by level; failure codes per stage; JSON file version and age per event; WhatsApp queue depth and oldest message; golden status; current mode; Supabase compute, connection and Realtime usage.

## 7. Alerts (each with a named owner, HQ-17)

File rejected or stale; safety route missing; golden safety or refusal test failing; lookup failure rate above 5%; webhook signature failures above 10 per minute; WhatsApp oldest queued message above 30 s; p95 above target for 5 minutes; 546 or 504 errors above 1%; project resource usage above 80%; WhatsApp cost cap at 80%. Delivered through ISFApp’s existing notification outbox to on-call staff, and by an external probe service for whole-project outages.

## 8. Why this works inside one backend

The Help Desk has its own functions, schema, folder and counters, and its only links to the rest are the JSON file, the lookup function and the help-request call. Every fault therefore falls on one side of a known line, the stage code says which step, the scan says which component, and the trace ID finds the request.
