# 19 · Access Control and Secrets Management

> Generated from `helpdesk-docs/ISF_AI_Help_Desk_Pack_v0.3_2/HDP-19_Access_Control_and_Secrets.docx` by `scripts/convert-helpdesk-docs.py`. The .docx is authoritative; do not edit this copy.

*ISF AI Help Desk document pack*

| **Document** | **HDP-19 Access Control and Secrets Management (one backend on Supabase)** |
|---|---|
| Version | 0.3 draft for team review, 7 November 2026 |
| Reusable | Yes |
| Status | **Proposed**, following ISFApp’s existing model (row-level security, live role checks, no secrets in the app) and D-001e, D-008b, D-028 |

## 1. What ISFApp already does well (kept)

- Every new account starts as visitor; roles change only through audited api operations.
- Role and account status are read **live** on every request; suspended accounts fail closed.
- Row-level security on every table; clients cannot write business tables directly.
- No service-role key or other secret ships in the app; the anon key grants only what row-level security allows.
- Generic error messages to users; details only in server logs.

## 2. Who can access Help Desk data

| **Access** | **Who** | **How** | **Audited** |
|---|---|---|---|
| Use the Help Desk | Everyone, by channel and audience | Help Desk functions | Counts only |
| See counters, releases, scan results | Super Admin; on-call engineers | Admin views in ISFApp; Supabase dashboard | Yes |
| Read WhatsApp conversations | Assigned agents only | New capability helpdeskInbox (ISFApp capability pattern) | Yes |
| Change Help Desk feature switches | Super Admin | api operation | Yes |
| Change protected settings (thresholds, AI switch) | Super Admin plus a second approver | api operation requiring two approvals | Yes |
| Publish Help Desk content | Content approver (role or capability added by the team, OS-19) | api publish operations | Yes |
| Deploy functions and migrations | Release managers | ISFApp CI plus supabase CLI with approvals | Yes |
| Production database console | Nobody by default | Break-glass, time-limited, two people, reviewed | Yes |

## 3. Database roles

| **Role** | **Rights** |
|---|---|
| helpdesk_service | Read/write helpdesk.*; read bucket helpdesk-packs; **no rights on** **public** |
| Backend service code (api, pack builder) | Existing rights; write bucket helpdesk-packs and helpdesk.pack_releases |
| authenticated (user’s token) | Existing ISFApp rights; execute helpdesk_api.lookup() |
| anon | Published content (existing); nothing in helpdesk |

A test proves helpdesk_service cannot read public.registrations or any other business table.

## 4. Secrets (Supabase Edge Function secrets unless stated)

| **Secret** | **Used by** | **Rotation (Proposed)** |
|---|---|---|
| HELPDESK_PACK_SECRET (HMAC for JSON files) | Pack builder, Help Desk pack loader | Yearly or on suspicion (two values valid during change) |
| HELPDESK_SERVICE_KEY (scoped to helpdesk_service) | Help Desk functions | Every 90 days |
| HELPDESK_SESSION_SECRET (website anonymous tokens) | helpdesk function | Every 90 days |
| WHATSAPP_APP_SECRET (webhook signatures) | helpdesk-whatsapp | On suspicion and yearly |
| WHATSAPP_VERIFY_TOKEN (one-time webhook check) | helpdesk-whatsapp | When the webhook is re-registered |
| WHATSAPP_ACCESS_TOKEN (sending) | helpdesk-whatsapp | Per Meta guidance |
| TURNSTILE_SECRET (bot check) | helpdesk | Yearly |
| HELPDESK_OPS_SECRET (scan and internal calls) | helpdesk-ops, pg_cron jobs | Every 90 days |
| AI provider key (only if enabled) | AI step | Every 90 days |
| Existing ISFApp secrets (IMPORT_API_KEY, PUSH_WEBHOOK_SECRET) | Unchanged | Unchanged |

Rules: no secrets in code, the app, the website, logs or chat; separate secrets for development, staging and production; secret scanning in CI; the service-role key is never used by Help Desk functions (they use the scoped key).

## 5. Tightening items found in ISFApp

| **Item** | **Change** |
|---|---|
| api answers any origin (access-control-allow-origin: *) | Acceptable because it uses bearer tokens, but restrict to known origins where possible; the helpdesk function’s public path **must** check origins |
| Single role per account (ISFApp design decision) | Keep; Help Desk audience comes from that role |
| Seeded test accounts share one password | Dev only (the seed script refuses production); keep it that way |
