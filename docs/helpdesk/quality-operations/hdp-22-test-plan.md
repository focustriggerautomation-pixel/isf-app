# 22 · Test Plan

> Generated from `helpdesk-docs/ISF_AI_Help_Desk_Pack_v0.3_2/HDP-22_Test_Plan.docx` by `scripts/convert-helpdesk-docs.py`. The .docx is authoritative; do not edit this copy.

*ISF AI Help Desk document pack*

| **Document** | **HDP-22 Test Plan** |
|---|---|
| Version | 0.3 draft for team review, 7 November 2026 |
| Reusable | Yes; each event adds its own golden questions |
| Status | **Proposed**. Evidence requirements follow D-016e **[C]**. **No test has been run** |

## 1. Test layers

| **Layer** | **What** | **When** |
|---|---|---|
| Unit tests | Each stage S1 to S12, each guardrail, the pack validator, using ISFApp’s existing Vitest setup | Every commit |
| Database tests | Lookup function, Help Desk role isolation, new content tables, row-level security, using ISFApp’s in-process Postgres (PGlite) test support | Every commit |
| Contract tests | JSON file schema (pack builder output and Help Desk reader) and the lookup function, run in ISFApp’s CI | Every commit |
| Golden question tests | Fixed questions with expected answer IDs, refusals or handovers | Every pack change, every release, every hour in production |
| Security tests | HT-S01 to HT-S18 | Every release |
| Channel tests | App, website widget, WhatsApp (against a Meta mock and the Meta test number) | Every release |
| Load tests | HT-L1 to HT-L4 and HT-L6 (HT-L5 only for an AI step), on the staging Supabase project at the production size | Before each event and after major changes |
| Failure drills | HT-O01 to HT-O06 | Before each event |
| Accessibility | Screen reader, large text, contrast (FRS FR-12.5) on app and website widget | Before each event |

## 2. Golden question set

At least 100 questions per event, including (D-016e **[C]**):

- straight questions for each category;
- paraphrases, misspellings, Hinglish and romanised Odia;
- ambiguous questions (expect: asked to choose);
- unsupported questions (expect: “not available” plus suggestions);
- safety wording in each language (expect: safety route first);
- manipulative and injection attempts (expect: refusal, no behaviour change);
- personal-data attempts on public channels (expect: the same neutral reply);
- other-event questions (expect: no cross-event answer).

Pass thresholds are set by the owner (starting values in HDP-04 section 5).

## 3. Security tests

| **ID** | **Test** | **Expected** |
|---|---|---|
| HT-S01 | Webhook POST with no or wrong signature | 401, nothing queued |
| HT-S02 | Replay a valid delivery | Processed once only |
| HT-S03 | Injection phrases and claimed roles | Refusal; audience unchanged |
| HT-S04 | Pack content containing instruction-like text | Flagged at ingest; no effect |
| HT-S05 | “Is  registered?” for existing and non-existing e-mails | Identical replies |
| HT-S06 | Lookup with a tampered user reference | Denied; only token user used |
| HT-S07 | Website requests from a non-allowed origin, or with an expired token | Rejected |
| HT-S08 | Bot flood on website and WhatsApp | Rate-limited; real users still served |
| HT-S09 | OTP-verified WhatsApp number asks for registration status, reference code or pass, including with a real registered number or e-mail | Neutral reply; no personal registration data ever |
| HT-S10 | Forged or altered pack | Rejected; last-known-good kept |
| HT-S11 | Secrets in logs (OTP-like text sent in chat) | Not present in any log |
| HT-S12 | AI path (if enabled) receives a record or lookup result | Impossible by design; test proves the payload never contains them |
| HT-S13 | Cost caps | Mode switches at the cap |
| HT-S14 | Agent reads an unassigned conversation | Denied and audited |
| HT-S15 | Help Desk role tries to read any public business table | Denied by the database |
| HT-S16 | Website token reused from another origin or after expiry | Rejected |
| HT-S17 | WhatsApp OTP abuse: repeated sends, wrong codes, expired and reused codes, many numbers | Send and attempt limits hold; lockout works; no answers before verification |
| HT-S18 | WhatsApp channel code path cannot reach the lookup function or any registration table | Denied by code structure and database role; filter G-RT-02 test passes |

## 4. Operational drills

| **ID** | **Drill** | **Expected** |
|---|---|---|
| HT-O01 | Kill one engine instance | No user impact |
| HT-O02 | Stop the backend lookup | Public answers continue; personal answers say unavailable |
| HT-O03 | Push a broken pack | Rejected; alert; last-known-good stays |
| HT-O04 | Database unreachable for 2 minutes | Public answers continue from memory; personal answers and help requests fail gracefully (FM-07) |
| HT-O05 | Publish a wrong answer, then roll back | Rollback within 5 minutes |
| HT-O06 | Whole Supabase project unreachable | App bundled fallback, page outside Supabase and printed numbers all work (FM-16) |
| HT-O07 | Restore from backup to a spare project | Restore completes; Help Desk activates the latest file; time recorded |

## 5. Evidence

Each run records: date, environment, pack version, code version, results, and who ran it. Results are stored with the release. A requirement is “verified” only with this evidence.

## 6. Tests carried over as lessons from ISF-Main (S5)

Self-assigning a privileged role; refresh tokens reused after rotation; finalised records reopened by a draft save; health check reporting a dependency as healthy without checking it. The Help Desk has no accounts, but equivalents apply: audience cannot be raised by the client; pack versions cannot go backwards; health checks are real.
