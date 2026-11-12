# 08 · Data Model

> Generated from `helpdesk-docs/ISF_AI_Help_Desk_Pack_v0.3_2/HDP-08_Data_Model.docx` by `scripts/convert-helpdesk-docs.py`. The .docx is authoritative; do not edit this copy.

*ISF AI Help Desk document pack*

| **Document** | **HDP-08 Data Model (Help Desk tables and the backend changes it needs, in ISFApp’s Supabase Postgres)** |
|---|---|
| Version | 0.3 draft for team review, 7 November 2026 |
| Reusable | Yes |
| Status | **Proposed.** Final columns are set in the migrations during build. Retention periods are **Open** (HQ-11). Follows ISFApp conventions: random UUIDs, timestamptz in UTC, snake_case, row-level security on every table, nothing hard-deleted except by retention jobs |

## 1. Two groups of tables

| **Group** | **Schema** | **Owned by** | **Help Desk access** |
|---|---|---|---|
| Backend content and events (new or extended) | public | Backend team | **None directly.** Reaches the Help Desk only through the JSON file |
| Help Desk operational data | helpdesk | Help Desk team | Full (through the helpdesk_service role); no client access except where stated |

## 2. Backend changes in public (built by the backend team, HDP-29)

| **Table** | **Change** | **Why** |
|---|---|---|
| events (new) | id, name, edition, organiser, host, timezone, start_date, end_date, status (draft, published, live, completed, archived), languages[], website_url, registration_url, created_at, updated_at | Replaces the hard-coded EVENT constant and the single event_info row (CF-13) |
| event_info | Key becomes event_id (one row per event); add safety_route (text per language), emergency_guidance, contact hours and languages in helpdesk_contacts | Safety route is a launch condition (D-015f) |
| faqs | Add event_id, audience text[], category int, language, question_variants text[], time_sensitive, valid_until, owner_role, source_ref, status (draft, published, withdrawn), version, published_at, published_by; publishing moves to an api operation with a history table faq_history, like ISFApp’s sessions | Predefined answers need these fields; approval and history (D-017a) |
| helpdesk_answers (new) | Answer items with requires_lookup templates, quick prompts, synonyms and Help Desk templates (refusal, sign-in, handover) per language; same publish-with-history pattern | Items that are not FAQs |
| sessions, venues, announcements | Add event_id; keep existing time_confirmed, is_tentative, is_confirmed, audience_roles | Multi-event; honest freshness |
| assistance_requests | Add source (app, helpdesk), channel (app, whatsapp) and event_id | Know which requests came from the Help Desk |
| protected_settings (new) | Key, value, approved_by (two roles), approved_at, reason | Thresholds and AI switch need two approvers (D-015a(5)) |
| whatsapp_consent (new, only when business-initiated messages are enabled) | user id, number (stored securely), opt_in, source, changed_at | Consent separate from phone verification (CF-09) |
| helpdesk.wa_sessions (new; replaces channel_links) | number hash, verified_at, expires_at, attempts, lockout_until | WhatsApp OTP sessions. Holds no user id and no registration link (OS-35) |

Row-level security follows ISFApp: content readable by anon only when published; drafts only by Super Admin and content roles; writes only through api operations.

## 3. Help Desk tables in helpdesk

| **Table** | **Purpose** | **Key fields** | **Personal data?** | **Retention (Proposed, Open)** |
|---|---|---|---|---|
| pack_releases | Every JSON file built | event_id, pack_version, path, content_hash, size_bytes, status (ready, active, rejected, superseded), error_code, error_detail, built_at | No | Event plus one year |
| active_packs | Current version per event | event_id, pack_version, activated_at | No | Current only |
| conversations | Short context for a chat and handover | id (random), event_id, channel, audience, started_at, last_activity_at, user_ref (pseudonymous, signed-in only), state | **Yes** (linkable) | Website: none stored; app: 24 hours; WhatsApp: 30 days |
| wa_inbound | WhatsApp queue and de-duplication | meta_message_id (unique), number_hash, received_at, status (queued, processing, answered, failed), attempts, trace_id | **Yes** | 7 days (Meta retries for up to 7 days) |
| wa_outbound | Replies waiting to be sent within Meta’s rate | to_number (encrypted), body_ref, status, attempts, sent_at | **Yes** | 7 days |
| stage_counters | Batched counts per stage, result code, channel, level, minute | event_id, minute, stage, code, channel, count, p95_ms | Aggregate | 90 days (Open) |
| failures | One row per failed request (not successes) | trace_id, event_id, channel, stage, code, at, pack_version | **Yes when linkable** | 30 days |
| answer_counts | Answers served per answer ID per hour | event_id, answer_id, level, channel, language, hour, count | Aggregate | Event plus one year |
| feedback_counts | Fixed-reason feedback (D-017b) | event_id, answer_id, reason, hour, count | Aggregate | Event plus one year |
| unmatched_counts | Unmatched questions by topic guess | event_id, channel, topic, hour, count | Aggregate | Event plus one year |
| rate_buckets | Short-lived rate-limit counters | key_hash, window_start, count | **Yes** while it exists | Minutes (deleted by pg_cron) |
| abuse_events | Refused or manipulative events of signed-in users (D-014j) | event_id, random id, user_ref, rule, count, at | **Yes** (pseudonymous) | Open (OQ-16, OQ-28) |
| scan_runs | Results of each scan | at, event_id, results jsonb, overall | No | 30 days |

## 4. Deliberately not stored

Lookup results; website message text; full phone numbers in any counter or failure row (keyed hash only); IP addresses; AI prompts or answers (only “AI used: yes/no”, D-016c(4)); QR pass tokens (never leave ISFApp’s own table).

## 5. Database roles and permissions

| **Role** | **Can** | **Cannot** |
|---|---|---|
| helpdesk_service (used by Help Desk functions) | Read and write helpdesk.*; read Storage bucket helpdesk-packs; execute nothing in public | Read or write any public table |
| User’s own token (authenticated) | Execute helpdesk_api.lookup(); call api operations it is allowed to | Read helpdesk.* |
| anon | Nothing in helpdesk | — |
| Super Admin (authenticated with role) | Read helpdesk counters, releases and scan results through admin views | Read conversations unless assigned as an agent |

## 6. Isolation between events

Every Help Desk table carries event_id; every query filters on it; a test proves that event A’s content is never served for event B (HR-E-03).
