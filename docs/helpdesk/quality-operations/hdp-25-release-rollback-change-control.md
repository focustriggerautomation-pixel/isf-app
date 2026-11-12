# 25 · Release, Rollback and Change Control

> Generated from `helpdesk-docs/ISF_AI_Help_Desk_Pack_v0.3_2/HDP-25_Release_Rollback_Change_Control.docx` by `scripts/convert-helpdesk-docs.py`. The .docx is authoritative; do not edit this copy.

*ISF AI Help Desk document pack*

| **Document** | **HDP-25 Release, Rollback and Change Control** |
|---|---|
| Version | 0.3 draft for team review, 7 November 2026 |
| Reusable | Yes |
| Status | **Proposed**, following D-029f **[P]** |

## 1. Three things that change, three different routes

| **What** | **Who approves** | **Route** | **Rollback** |
|---|---|---|---|
| **Code** (Help Desk functions, backend changes) | Reviewer plus release manager | Pull request in ISFApp → ISFApp CI (format, lint, typecheck, unit, row-level security, contract, security, golden, bundles) → migrations and functions to staging → production | Redeploy the previous function version (target: 5 minutes); migrations are written to be backward-compatible so a function rollback never needs a database rollback |
| **Content** (JSON file) | Content owner and approver | ISFApp admin publish → pack builder writes a new file → validation P1 to P7 → activation | Re-activate the previous file version (target: under 1 minute) |
| **Protected settings** (thresholds, slowing, AI switch) | Security administrator plus a second approver | Separate signed change | Revert the setting (logged) |

## 2. Release rules for code

- No release without passing unit, contract, security and golden tests.
- Help Desk functions and ISFApp’s api function are deployed separately (supabase functions deploy <name>), never together in one step; watch the board for 10 minutes after each.
- Automatic rollback if the error rate or p95 crosses the alert line during rollout.
- Every release has release notes and its test evidence stored.
- Code written with AI tools follows the same rules; a person reviews and approves every change (OS-16; HDP-27 section 5).

## 3. Change freeze

From one week before the event until it ends, only urgent fixes: safety, security, wrong content, outage. Each urgent fix needs the incident lead’s approval and a note.

## 4. Contract changes

A change to the pack schema or lookup interface needs: a version bump, contract tests for both sides updated in ISFApp’s CI, and support for the previous major version during the current event cycle (HDP-06 section 10).

## 5. Environments

ISFApp’s development and production Supabase projects, plus a paid staging project of the production size for load tests. Each has separate keys, data and WhatsApp numbers where Meta allows. Mobile builds follow ISFApp’s EAS profiles.
