# 24 · Audit Guide

> Generated from `helpdesk-docs/ISF_AI_Help_Desk_Pack_v0.3_2/HDP-24_Audit_Guide.docx` by `scripts/convert-helpdesk-docs.py`. The .docx is authoritative; do not edit this copy.

*ISF AI Help Desk document pack*

| **Document** | **HDP-24 Audit Guide (how to audit the Help Desk without auditing the whole codebase)** |
|---|---|
| Version | 0.3 draft for team review, 7 November 2026 |
| Reusable | Yes |
| Status | **Proposed**; serves OS-12 |

## 1. Two kinds of audit

| **Kind** | **Question** | **When** |
|---|---|---|
| Fault audit | “Something broke. Where?” | During or after an incident |
| Compliance audit | “Does the Help Desk follow its rules (privacy, security, content)?” | Before each event and yearly |

## 2. Fault audit in five steps

- **Get a trace ID** (from the user’s error message, the board or the scan).
- **Read the stage line that failed.** The stage code says which step (HDP-21 section 2).
- **Decide the side.** P-stages and S8 lookup codes point to the backend; S1 to S7 and S9 to S12 point to the Help Desk.
- **Open only that module.** The Help Desk code is organised one folder per stage (section 4), so the auditor reads one folder, not the codebase.
- **Reproduce with the golden test runner** using the same pack version.

## 3. Compliance audit checklist

| **Area** | **Check** | **Evidence** |
|---|---|---|
| Content | Every active answer has owner, audience, status; no drafts | Pack validation report |
| Safety | Safety route present in every enabled language | Scan output |
| Privacy | Logs contain no message text, no lookup results, no full phone numbers | Log sample review (synthetic plus redacted production sample under exceptional access) |
| Privacy | Retention jobs ran | Job reports |
| Security | Webhook signature rejection rate; secret scanning clean; keys rotated on schedule | CI reports, key inventory |
| Access | Who read logs and conversations; any break-glass use reviewed | Audit log |
| AI | AI step disabled, or enabled with recorded owner approval and its tests | Protected-setting history, HT-L5 report |
| Guardrails | Security golden set passing | Test report |
| Isolation | Cross-event tests passing | Test report |

## 4. Code organisation that makes audits small (HD-15)

Inside the ISFApp repository (one backend, isolated module):

```text
functions/src/helpdesk/          Help Desk module (own bundle: _shared/helpdesk.js)
  adapters/app/  adapters/website/  adapters/whatsapp/
  engine/s02-identity/ s03-event/ s04-safety/ s05-secrets/ s06-matcher/
         s07-search/ s08-lookup/ s09-ai/ s10-guard/ s11-handover/ s12-delivery/
  pack/   (load, verify, validate P1-P7, activate)
  ops/    (scan, health, sweeper, counter flush)
functions/test/helpdesk/         unit, contract, golden, security tests
supabase/functions/helpdesk/            app and website chat entry point
supabase/functions/helpdesk-whatsapp/   Meta webhook entry point
supabase/functions/helpdesk-ops/        scan, health, activation, sweeper
supabase/migrations/<date>_helpdesk.sql helpdesk schema, role, bucket, cron jobs
packages/shared/src/helpdesk/    JSON file schema (the only shared code)
-- backend side --
functions/src/content/helpdeskPack.ts   pack builder (writes the JSON file)
supabase/migrations/<date>_helpdesk_api.sql  lookup function, content changes
```

For a Help Desk fault, auditors open only functions/src/helpdesk/ (and the stage folder the code names). For a backend-side fault, only the pack builder, the lookup function or createAssistanceRequest.

Each stage folder has its own README stating its inputs, outputs, fail codes and tests. A stage may only call the next stage through the engine’s pipeline, never another stage’s internals.

## 5. What auditors must not need

Access to the rest of ISFApp’s code (only the contract pieces: pack builder, lookup function, createAssistanceRequest), production personal data (synthetic data and redacted samples are enough), or the AI provider (the AI step is logged without content).
