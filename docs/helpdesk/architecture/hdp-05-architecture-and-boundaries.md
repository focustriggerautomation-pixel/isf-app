# 05 · Architecture and Boundaries

> Generated from `helpdesk-docs/ISF_AI_Help_Desk_Pack_v0.3_2/HDP-05_Architecture_and_Boundaries.docx` by `scripts/convert-helpdesk-docs.py`. The .docx is authoritative; do not edit this copy.

*ISF AI Help Desk document pack*

| **Document** | **HDP-05 Architecture and Boundaries (one backend: ISFApp on Supabase)** |
|---|---|
| Version | 0.3 draft for team review, 7 November 2026 |
| Reusable | Yes |
| Status | One backend on ISFApp is owner-stated (OS-18). The module design below is **Proposed** (HD-01 to HD-22). Platform limits and how each trade-off is minimised are in HDP-30 |

## 1. The big picture

```text
ISFApp mobile app        Event website (no login)      WhatsApp (Meta Cloud API)
  (Expo, signed in)        chat widget or help page       webhook
        |                          |                            |
        +-------------+------------+                            |
                      v                                         v
      ONE SUPABASE PROJECT (the one backend)
      ---------------------------------------------------------------------
      Existing ISFApp backend                 Help Desk module (isolated)
      - Edge Function `api` (operations)      - Edge Function `helpdesk`
      - Edge Functions `import-api`, `push`      (app + website chat)
      - public.* tables + row-level security  - Edge Function `helpdesk-whatsapp`
      - Auth (sign-in, tokens)                   (Meta webhook + queue)
      - pg_cron jobs                          - Edge Function `helpdesk-ops`
      - Pack builder (writes the JSON file)      (scan, health, sweeper, activation)
                 |                            - schema `helpdesk.*` (own tables)
                 | writes                     - reads ONLY: the JSON file,
                 v                              lookup function, help-request call
      Storage bucket `helpdesk-packs`  ------>  active pack in worker memory
      {eventId}/v{n}.json + release row
      SQL function `helpdesk_api.lookup()` <--  own-data answers (user's token)
      `api` createAssistanceRequest       <--  help requests (user's token)
```

## 2. Main decisions (all Proposed unless marked)

| **ID** | **Decision** | **Why** | **Trade-off and how it is minimised** |
|---|---|---|---|
| HD-17 | **One backend: ISFApp’s Supabase project** | OS-18 **[OS]** | Shared fate with the app; minimised in HDP-30 (fallbacks outside Supabase, public answers survive a database outage) |
| HD-04 | **The Help Desk is an isolated module inside the one backend:** its own Edge Functions, its own helpdesk schema, its own code folder and bundle, its own counters and failure log. It never reads or writes ISFApp’s business tables directly | OS-12: a fault is either in the JSON file, the lookup function, the help-request call (backend side) or in the Help Desk functions | Two kinds of code in one project; minimised by separate bundles, separate deploys and database permissions that physically block cross-access |
| HD-01 | **One engine, three channel adapters** (app, website, WhatsApp) | OS-14 | Adapters must stay thin |
| HD-03 | **Backend writes a versioned JSON file** to Storage on every publish, plus a release record; the Help Desk validates and activates it, and keeps the last good one | OS-13 **[OS]** | Freshness equals publish time plus activation (target under 1 minute) |
| HD-02 | **Answer ladder** with the AI step switched off (HDP-07) | OS-04 to OS-06; D-014a, D-016 **[C]** | Paraphrases rely on synonyms until AI is allowed |
| HD-07 | **WhatsApp webhook stores first, answers second:** verify signature, save to a queue table, reply 200 to Meta, answer in a background task; a sweeper re-processes anything left | OS-11; Edge Function time limits | One extra table write per message |
| HD-08 | **Website uses the same** **helpdesk** **function on a public-only path** with bot check, origin check, rate limits, short-lived anonymous token | OS-14 | No personal answers on the website, by design |
| HD-10 | **Stack:** what ISFApp already uses: TypeScript, Supabase Postgres with row-level security, Supabase Auth, Storage, Edge Functions (Deno), pg_cron; shared zod schemas in packages/shared | OS-18; reuse of tested patterns | Supabase platform limits apply (HDP-30) |
| HD-15 | **Code layout:** functions/src/helpdesk/ built into its **own bundle** supabase/functions/_shared/helpdesk.js, separate from ISFApp’s isf.js. Only the pack schema in packages/shared is shared | OS-12: auditing reads one folder | Pack schema changes need both sides to build |
| HD-18 | **The Help Desk reaches the database through Supabase’s HTTP data API** (PostgREST) and Storage, not through direct Postgres connections | Avoids running out of database connections under load (HDP-30, risk P-04) | Slightly higher latency for counter flushes, which are batched |
| HD-19 | **Counters and failures are written in batches** to helpdesk tables, not as one log line per request | Supabase caps function logs at 100 events per 10 seconds **[X]** | Up to 10 seconds’ delay before counters appear on the board |
| HD-20 | **Static fallback hosted outside Supabase** (a public page refreshed automatically, plus copies bundled in the app and the website widget) and **printed contacts** | Single point of failure (HDP-30, risk P-05) | One more small hosting setup |

## 3. Inside the Help Desk module

| **Module (folder in** **functions/src/helpdesk/)** | **What it does** | **Stage code** |
|---|---|---|
| adapters/app, adapters/website, adapters/whatsapp | Translate channel messages; check signatures, tokens, origins, size, rate limits | S1 |
| engine/s02-identity | Audience from the verified Supabase token (app) or “public” (website, OTP-verified WhatsApp) | S2 |
| engine/s03-event | Event from the app’s selected event, the website embed setting, or by asking on WhatsApp | S3 |
| engine/s04-safety | Fixed-rule safety check; safety route first | S4 |
| engine/s05-secrets | Possible passwords or codes: warn, never store or repeat | S5 |
| engine/s06-matcher | Exact, synonym and menu match against the active pack | S6 |
| engine/s07-search | Search the pack’s pre-built index (audience and event filtered) | S7 |
| engine/s08-lookup | Calls helpdesk_api.lookup() with the user’s token; fills an approved template | S8 |
| engine/s09-ai | Switched off (CF-01) | S9 |
| engine/s10-guard | Audience filter, personal-data scan, freshness labels, refusal templates | S10 |
| engine/s11-handover | Help-request preview; calls api createAssistanceRequest with the user’s token after confirmation | S11 |
| engine/s12-delivery | Returns the reply; WhatsApp sends through Meta within the rate limit | S12 |
| pack/ | Load, verify (hash and HMAC), validate, activate, keep last good (stages P1 to P7) | P1–P7 |
| ops/ | Scan, health, sweeper, counter flush | — |

## 4. What belongs to the backend side (ISFApp)

| **Piece** | **Where in ISFApp** | **Status** |
|---|---|---|
| Content and approval | Admin screens and public content tables (FAQs extended for the Help Desk, event info with safety route) | To build (HDP-29 R-02, R-03) |
| Pack builder | functions/src/content/helpdeskPack.ts, run after every content publish and on demand by Super Admin | To build (R-01) |
| Lookup function | helpdesk_api.lookup(kind, event) in a migration; security definer; allow-listed fields only | To build (R-04) |
| Help requests | Existing createAssistanceRequest operation plus a source field | Small change (R-05) |
| Identity | Existing Supabase Auth and live profiles role | Exists |
| Multi-event | Events table and event IDs; remove hard-coded event values | To build (R-07) |

## 5. Data ownership

| **Data** | **Owner** | **Help Desk holds** |
|---|---|---|
| Event facts, FAQs, schedule, venues, contacts, safety route | Backend content tables (published versions) | Copy inside the JSON file |
| Help Desk answers, variants, synonyms, quick prompts, templates | Backend content tables (new, HDP-08) | Copy inside the JSON file |
| Accounts, registrations, passes, assignments, help requests | Backend public tables | Nothing stored; read through the lookup function only |
| Conversations, WhatsApp queue, counters, failures | helpdesk schema | Yes, with retention limits (HDP-18) |

## 6. Trust boundaries

- **Internet to Help Desk functions:** untrusted. Meta signature (WhatsApp), bot check plus origin plus anonymous token (website), Supabase token verification (app).
- **Help Desk to database:** through the data API with either the **user’s own token** (lookups, so row-level security and the lookup function’s checks apply) or a **Help Desk service role limited to the** **helpdesk** **schema** (counters, queue). The Help Desk’s database role has **no privileges on** **public** **business tables**.
- **Backend to Help Desk:** only the JSON file and its release record. The Help Desk verifies the content hash and HMAC before use.
- **AI provider (only if enabled):** approved public passages only (HDP-20).

## 7. How isolation gives fast fault-finding inside one backend

| **If this fails** | **Effect on the other side** |
|---|---|
| api function crashes or is redeployed | Help Desk keeps answering public questions; personal answers and help requests say “unavailable” with the human route |
| Help Desk functions crash or are redeployed | App’s own screens (schedule, pass, Help tab with human requests) keep working |
| Database unreachable | Help Desk answers public questions from the JSON file in memory; app shows its offline cache |
| Storage unreachable | Help Desk keeps the pack already in memory; new workers use the fallback copy bundled in the function |
| Whole Supabase project down | Static fallback page outside Supabase, app’s bundled fallback, printed contacts (HDP-11, HDP-30) |

## 8. Environments

ISFApp’s two Supabase projects (development, production), plus a **staging** project for load tests (a paid plan project with the same compute size as production). Each has its own keys, WhatsApp test number and website test page.
