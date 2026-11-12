# 06 · Backend to Help Desk JSON Contract

> Generated from `helpdesk-docs/ISF_AI_Help_Desk_Pack_v0.3_2/HDP-06_Backend_HelpDesk_JSON_Contract.docx` by `scripts/convert-helpdesk-docs.py`. The .docx is authoritative; do not edit this copy.

*ISF AI Help Desk document pack*

| **Document** | **HDP-06 Backend to Help Desk Contract (JSON file, lookup function, help requests, counters)** |
|---|---|
| Version | 0.3 draft for team review, 7 November 2026. Contract version **1.0.0-draft** |
| Reusable | Yes. Event-independent; each event has its own files |
| Status | The JSON approach is owner-stated (OS-13). Delivery through Supabase Storage inside the one backend follows OS-18. Details are **Proposed** |

## 1. Why a contract inside one backend

Even with one backend, the line between “backend” and “Help Desk” stays sharp, so a fault is located at once (OS-12, OS-13):

| **Symptom** | **Side** | **First check** |
|---|---|---|
| No new JSON file after a publish, or the file failed its hash, HMAC or schema check | Backend (pack builder or content) | helpdesk.pack_releases row status and error |
| A valid file is active but the answer is wrong | Help Desk (matcher, search, guard) or the content itself | Golden test for that question |
| Personal answer fails with a lookup error code | Backend (lookup function or data) | Lookup function test with a synthetic user |
| Personal answer never attempted, or shown to the wrong audience | Help Desk | Stage S8 and S10 counters |
| Help request not created | Backend api returned an error, or the call never happened | Failure table entry with the trace ID |

## 2. The four connections

| **#** | **Connection** | **Direction** | **Personal data** |
|---|---|---|---|
| 1 | **JSON file** in Storage bucket helpdesk-packs plus a row in helpdesk.pack_releases | Backend writes; Help Desk reads | **None.** Published, approved content only |
| 2 | **Lookup function** helpdesk_api.lookup(kind, event_id) | Help Desk calls with the user’s own token | Only the caller’s own permitted fields |
| 3 | **Help request** through api createAssistanceRequest | Help Desk calls with the user’s own token after confirmation | The user’s own description |
| 4 | **Counts** (answers, feedback, unmatched) | Help Desk writes to helpdesk tables; backend dashboards read them | None (aggregate) |

## 3. The JSON file: how it is delivered

- A Super Admin (or content approver) publishes content in the app. Every existing publish operation (sessions, announcements) and the new FAQ, answer and event-info publish operations call the **pack builder** at the end of the same request.
- The pack builder reads only **published** rows for that event, builds the JSON, computes contentHash (SHA-256) and hmac (HMAC-SHA256 with the secret HELPDESK_PACK_SECRET), writes the file to helpdesk-packs/{eventId}/v{packVersion}.json, and inserts a row in helpdesk.pack_releases with status ready.
- The helpdesk-ops function is told a release is ready (database webhook on pack_releases insert) and runs validation P1 to P7 (section 7). On success it sets helpdesk.active_packs for that event to the new version.
- Help Desk workers check active_packs at most every 30 seconds (cached), download a new version once, and keep it in memory. Old workers finish with the version they have.
- **Safety net:** every minute, pg_cron checks for ready releases older than two minutes and re-runs activation.

Bucket rules: private; only the backend’s service code can write; the Help Desk role can only read. Files are never overwritten (new version, new path), so a rollback is just re-activating an older version.

## 4. Envelope

```json
{
  "contractVersion": "1.0.0",
  "eventId": "evt_startup-jathara-2026",
  "packVersion": 42,
  "previousPackVersion": 41,
  "builtAt": "2026-12-10T09:15:00+05:30",
  "publishedBy": "role:super_admin",
  "contentHash": "sha256:...",
  "hmac": "hmac-sha256:...",
  "sizeBytes": 812345,
  "body": { "...": "section 5" }
}
```

Rules: packVersion only increases per event; contentHash covers the exact body bytes; hmac covers eventId, packVersion and contentHash; publishedBy is a role, never a name; **maximum file size 2 MB per event** (HDP-30, risk P-01).

## 5. Body sections

| **Section** | **Contents** | **Required** |
|---|---|---|
| event | Name, edition, timezone, dates, status (draft, published, live, completed, archived), languages, default language, website URL, registration link (Startup Jathara: the Google Form URL as published) | Yes |
| branding | Display name (“AI Help Desk”, OS-26), greeting and disclosure per language | Yes |
| contacts | Published support contacts with language and hours as published; urgent-safety route; emergency guidance | Yes (production activation refuses a file without them) |
| answers | Predefined answer items (section 6) | Yes |
| content | Approved articles for search (FAQs, travel, accommodation, venue notes) with audience, status, updatedAt, validUntil | Yes |
| schedule | Published sessions with timeConfirmed and isTentative (ISFApp fields) and venue | If any |
| venues | Published venues with isConfirmed (ISFApp field) | If any |
| announcements | Published announcements with audience roles (ISFApp field) | If any |
| quickPrompts | Suggested questions per audience and language | Yes |
| synonyms | Phrase lists per intent and language | Yes |
| templates | Refusal, “not published yet”, “sign in”, handover, error wording per language | Yes |
| handover | Human routes and whether help requests are enabled per channel | Yes |
| features | websiteEnabled, whatsappEnabled, personalLookupsApp, personalLookupsWhatsApp (default false), helpRequestsEnabled, aiStepEnabled (default false), languages | Yes |
| searchIndex | **Pre-built search index** produced by the builder, so Help Desk workers do no heavy work at start-up (HDP-30, risk P-02) | Yes |
| protectedSettings | Thresholds, rate limits, AI switch; only accepted if they match the separately approved settings record (D-015a(5)) | Yes |

## 6. Answer item

```json
{
  "answerId": "ans_lunch_day2",
  "intent": "food.lunch_time",
  "audience": ["public"],
  "category": 5,
  "questions": { "en": ["When is lunch on day 2?", "lunch time day 2"], "hi": [], "or": [] },
  "answer": { "en": "Lunch on day 2 is ...", "hi": null, "or": null },
  "sourceRef": "faq:food-plan",
  "status": "confirmed",
  "timeSensitive": true,
  "updatedAt": "2026-12-15T17:00:00+05:30",
  "validUntil": "2026-12-19T23:59:00+05:30",
  "requiresLookup": null,
  "ownerRole": "content-owner:food"
}
```

An item with requiresLookup (for example "registration.status") is a template filled only from a lookup result. A missing language falls back to the default language with a note; no live machine translation (D-016a).

## 7. Validation and activation (stages P1 to P7)

| **Stage** | **Check** | **On failure** |
|---|---|---|
| P1 | HMAC valid | Release rejected; alert “pack signature failed” |
| P2 | Version newer than active | Ignored; logged |
| P3 | Hash matches body; size ≤ 2 MB | Rejected; alert |
| P4 | Schema valid (zod schema from packages/shared) | Rejected; alert with first 20 errors |
| P5 | Business rules: audience on every item; time-sensitive items dated; no drafts; contacts and safety route present (production) | Rejected; alert listing failures |
| P6 | Event’s golden questions pass against the new file | Rejected; last good stays active; alert with failing questions |
| P7 | Activate: update active_packs; workers pick it up within 30 seconds | If activation fails, previous version stays |

## 8. Lookup function (own data, signed-in app users)

helpdesk_api.lookup(kind text, event_id text) returns jsonb, owned by the backend team, security definer, called by the Help Desk through the data API **with the user’s own access token**, so auth.uid() is the user.

| **kind** | **Returns (allow-list)** | **Source tables** |
|---|---|---|
| registration.status | status word, reference code, check-in status, status time | registrations (own row) |
| pass.available | whether a pass exists and is active (never the token) | registration_passes |
| assistance.list | own requests: category, status, updated time | assistance_requests |
| volunteer.assigned | volunteer display name and the approved contact channel (only when rules OQ-02, OQ-08, OQ-18 are set) | assignments |
| session.next | next published session for the user’s audience | sessions |

Rules: the function checks the caller’s live role and account status (like ISFApp’s app.active_role()); returns {"status":"ok"|"not_permitted"|"unavailable","fields":{},"asOf":...}; “no record” and “not permitted” look the same where existence is private (D-013c); results are never stored or logged by the Help Desk; timeout 1.5 s; one retry.

## 9. Help requests

The Help Desk calls the existing api operation createAssistanceRequest with the user’s token, an operationId (retry-safe, ISFApp idempotency) and a new field source: "helpdesk" plus the channel. ISFApp’s routing (assigned volunteer, else Registration & Helpdesk team) and notifications apply unchanged. The Help Desk tells the user “sent” only after api confirms (D-015e).

## 10. Versioning

Semantic versions for contractVersion. The zod schema in packages/shared/src/helpdesk/pack.ts is the single source; ISFApp’s CI fails if the builder output or the Help Desk reader disagrees with it.

## 11. Error codes

| **Code** | **Meaning** | **Side** |
|---|---|---|
| PACK_HMAC_INVALID | HMAC failed | Backend secret or tampering |
| PACK_TOO_LARGE | Over 2 MB | Backend content volume |
| PACK_SCHEMA_INVALID | Schema failed | Backend builder |
| PACK_RULES_FAILED | Business rules failed | Backend content |
| PACK_GOLDEN_FAILED | New file breaks known answers | Content or Help Desk matcher |
| PACK_STALE | Ready release not activated in 2 minutes | Activation path |
| LOOKUP_TIMEOUT / LOOKUP_ERROR | Lookup function failing | Backend |
| LOOKUP_DENIED | Lookup refused | Usually correct; investigate if frequent |
| HELPREQ_FAILED | api refused or failed | Backend |
