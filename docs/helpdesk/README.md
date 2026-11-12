# AI Help Desk — document pack index and reading guide

Planning documents for the **AI Help Desk** of ISFApp (first event: Startup Jathara, 17–20 December 2026). The pack is version 0.3, a **draft for team review**. Nothing described in it is built, tested or approved for launch.

## Where things live

| Location | What it holds | Edit it? |
|---|---|---|
| `helpdesk-docs/` | The 33 original `.docx` files (owner statements + HDP-00 to HDP-31), plus the combined `…_Complete_1.docx` / `.pdf` bundle. **Authoritative.** | No. Replace a file only when the owner issues a new version. |
| `docs/helpdesk/` (this folder) | Markdown copies of the 33 originals, grouped by topic. Meant for people, search and AI tools. | No. Generated; see below. |
| `scripts/convert-helpdesk-docs.py` | Regenerates `docs/helpdesk/` from `helpdesk-docs/`. | Yes, if the converter needs a fix. |

To regenerate after the originals change, run from the repo root: `python -I scripts/convert-helpdesk-docs.py`. The script overwrites every generated file, so never hand-edit them.

The `…_Complete_1.docx` and `.pdf` files are the 32 HDP documents (00–31) joined into one file (checked: every line of each part appears in it). They are **not converted**, to avoid a 200,000-word duplicate. Use them for printing or a single-file read. The owner-statements file is separate and is not part of that bundle.

## Folder structure

The folders follow the groups the pack itself uses in HDP-00.

| Folder | Documents | Purpose |
|---|---|---|
| `owner-input/` | owner-statements | Everything the owner has said (OS-01 to OS-37). Highest authority. |
| `foundation/` | HDP-00 to 04 | Scope, requirements, glossary, measurable targets. |
| `architecture/` | HDP-05 to 11 | How the Help Desk is built inside ISFApp's Supabase project. |
| `content/` | HDP-12 to 15 | Event packs, authoring and approval, question bank, onboarding a new event. |
| `security-privacy/` | HDP-16 to 20 | Threats, guardrails, privacy (DPDP), access control, AI provider rules. |
| `quality-operations/` | HDP-21 to 26 | Diagnostics, tests, runbook, audit, release control, launch acceptance. |
| `team/` | HDP-27 to 28 | One-page overview, onboarding by role, decisions and open questions. |
| `build-plan/` | HDP-29 to 31 | Backend changes needed, platform limits, phased implementation plan. |

## Documents

Each Markdown file keeps the original's name in lowercase (for example `HDP-07_Answer_Ladder.docx` becomes `architecture/hdp-07-answer-ladder.md`).

| Doc | File | What it answers |
|---|---|---|
| — | [owner-input/owner-statements.md](owner-input/owner-statements.md) | What the owner decided (OS-01 to OS-37) and what is still open |
| 00 | [foundation/hdp-00-index-and-reading-guide.md](foundation/hdp-00-index-and-reading-guide.md) | The pack's own index (this README supersedes it for the repo) |
| 01 | [foundation/hdp-01-scope-change-record.md](foundation/hdp-01-scope-change-record.md) | What changed on 6–7 Nov 2026, sources, owner requirements |
| 02 | [foundation/hdp-02-help-desk-requirements.md](foundation/hdp-02-help-desk-requirements.md) | What the Help Desk must do, per role and channel |
| 03 | [foundation/hdp-03-glossary.md](foundation/hdp-03-glossary.md) | Plain-English terms |
| 04 | [foundation/hdp-04-targets-and-definitions.md](foundation/hdp-04-targets-and-definitions.md) | "Fast", "3,000 concurrent", "no problems" made measurable |
| 05 | [architecture/hdp-05-architecture-and-boundaries.md](architecture/hdp-05-architecture-and-boundaries.md) | Isolated module inside one Supabase backend; stages S1–S12; trust boundaries |
| 06 | [architecture/hdp-06-backend-helpdesk-json-contract.md](architecture/hdp-06-backend-helpdesk-json-contract.md) | The JSON pack, lookup function, help-request call, counters |
| 07 | [architecture/hdp-07-answer-ladder.md](architecture/hdp-07-answer-ladder.md) | How an answer is chosen; when AI may run |
| 08 | [architecture/hdp-08-data-model.md](architecture/hdp-08-data-model.md) | Help Desk tables and ISFApp table changes |
| 09 | [architecture/hdp-09-channel-specifications.md](architecture/hdp-09-channel-specifications.md) | App "Ask" screen, website, WhatsApp webhook |
| 10 | [architecture/hdp-10-capacity-and-scaling-plan.md](architecture/hdp-10-capacity-and-scaling-plan.md) | Supabase plan, protections, load tests |
| 11 | [architecture/hdp-11-failure-and-fallback-matrix.md](architecture/hdp-11-failure-and-fallback-matrix.md) | What happens when each part fails |
| 12 | [content/hdp-12-event-pack-specification.md](content/hdp-12-event-pack-specification.md) | What one event needs to work |
| 13 | [content/hdp-13-content-authoring-and-approval-guide.md](content/hdp-13-content-authoring-and-approval-guide.md) | How organisers write and approve answers |
| 14 | [content/hdp-14-startup-jathara-question-bank.md](content/hdp-14-startup-jathara-question-bank.md) | Question categories and readiness (structure reusable; content is event-specific) |
| 15 | [content/hdp-15-new-event-onboarding-checklist.md](content/hdp-15-new-event-onboarding-checklist.md) | Launching the Help Desk for the next event |
| 16 | [security-privacy/hdp-16-threat-model.md](security-privacy/hdp-16-threat-model.md) | Threats and controls |
| 17 | [security-privacy/hdp-17-guardrails-specification.md](security-privacy/hdp-17-guardrails-specification.md) | Rules enforced on every request |
| 18 | [security-privacy/hdp-18-privacy-and-data-handling.md](security-privacy/hdp-18-privacy-and-data-handling.md) | DPDP, data, consent, retention |
| 19 | [security-privacy/hdp-19-access-control-and-secrets.md](security-privacy/hdp-19-access-control-and-secrets.md) | Database roles, secrets |
| 20 | [security-privacy/hdp-20-ai-provider-policy.md](security-privacy/hdp-20-ai-provider-policy.md) | Conditions for any AI step (off by default) |
| 21 | [quality-operations/hdp-21-diagnostics-and-observability.md](quality-operations/hdp-21-diagnostics-and-observability.md) | Trace IDs, stage codes, counters, the scan |
| 22 | [quality-operations/hdp-22-test-plan.md](quality-operations/hdp-22-test-plan.md) | Golden questions, security, load tests, drills |
| 23 | [quality-operations/hdp-23-event-day-runbook.md](quality-operations/hdp-23-event-day-runbook.md) | Daily checks and incident playbooks |
| 24 | [quality-operations/hdp-24-audit-guide.md](quality-operations/hdp-24-audit-guide.md) | Auditing only the Help Desk folder |
| 25 | [quality-operations/hdp-25-release-rollback-change-control.md](quality-operations/hdp-25-release-rollback-change-control.md) | Safe code, content and settings changes |
| 26 | [quality-operations/hdp-26-acceptance-and-launch-checklist.md](quality-operations/hdp-26-acceptance-and-launch-checklist.md) | Evidence required before launch |
| 27 | [team/hdp-27-overview-and-team-onboarding.md](team/hdp-27-overview-and-team-onboarding.md) | The project on one page; per-role onboarding; AI-assisted build rules |
| 28 | [team/hdp-28-decision-and-question-tracker.md](team/hdp-28-decision-and-question-tracker.md) | Decisions, open questions, conflicts |
| 29 | [build-plan/hdp-29-backend-readiness-plan.md](build-plan/hdp-29-backend-readiness-plan.md) | What ISFApp's backend must add (R-00 to R-15) |
| 30 | [build-plan/hdp-30-platform-limits-and-tradeoff-register.md](build-plan/hdp-30-platform-limits-and-tradeoff-register.md) | Supabase limits and how each trade-off is minimised |
| 31 | [build-plan/hdp-31-implementation-plan.md](build-plan/hdp-31-implementation-plan.md) | Phases 0–10 with exit criteria |

### Repository additions (not part of the original pack)

| File | What it holds |
|---|---|
| [team/hdp-28-tracker-updates.md](team/hdp-28-tracker-updates.md) | New Proposed decisions and Open questions (HD-23 to HD-26, HQ-27, HQ-28, CF-16) found while building; to merge into the next HDP-28 |
| [build-plan/phase-3-review.md](build-plan/phase-3-review.md) | Phase 3 review against HDP-31 and the architecture, contract, fallback, diagnostics and capacity documents |
| [build-plan/phase-4-notes.md](build-plan/phase-4-notes.md) | Phase 4 (channels): what was built, local-stack checks, and what is deferred or blocked |
| [build-plan/phase-5-notes.md](build-plan/phase-5-notes.md) | Phase 5 (platform readiness: events, roles, Realtime, privacy, static fallback): what was built, checks, owner actions |

## Reading guide

**Everyone, in this order:** [HDP-27](team/hdp-27-overview-and-team-onboarding.md) (one page), [HDP-01](foundation/hdp-01-scope-change-record.md) (what changed), [HDP-03](foundation/hdp-03-glossary.md) (terms), [HDP-31](build-plan/hdp-31-implementation-plan.md) (the plan).

| Role | Read first | Then |
|---|---|---|
| Backend developer (ISFApp) | 29, 06, 05 | 08, 19, 22 |
| Help Desk developer | 05, 07, 06 | 08, 09, 17, 21, 24, 30 |
| App and website developer | 09, 07 | 11, 17 |
| WhatsApp and operations | 09 (section 4), 21, 23 | 10, 11, 25, 30 |
| Content team and organisers | 12, 13, 14 | 15, 18 |
| Security and privacy | 16, 17, 18, 19 | 20, 22 |
| Tester | 22, 26, 04, 30 | 14 (golden questions) |
| Owner | 01, 28, 30, 31 | 20, 26 |

**For an AI coding tool:** load `/CLAUDE.md` first, then only the documents for the stage or work item at hand (HDP-27 section 5: one stage per brief, with its tests). Do not load the whole pack; it is about 200,000 words.

## Which document wins

1. `owner-input/owner-statements.md` and the OS-nn rows in HDP-01 (owner statements, treated as confirmed).
2. HDP-28 (decision and question tracker) for the current status of any decision.
3. The topic document (HDP-02 to 26, 29 to 31).
4. HDP-00 and this README, which only summarise.

Everything that is not an owner statement or marked confirmed is **Proposed** until the owner approves it. Status tags used throughout: **[OS]** owner-stated, **[C]** confirmed workbook decision, **[P]** proposed, **[O]** open, **[B]** blocked, **[X]** external dependency.

## ID prefixes

| Prefix | Meaning | Defined in |
|---|---|---|
| OS-nn | Owner statement | owner-statements, HDP-01 |
| HD-nn | Architecture decision | HDP-05 |
| HQ-nn, CF-nn | Open question, configuration flag (for example CF-01 = AI step on/off) | HDP-28 |
| HR-x-nn | Help Desk requirement (x = group letter) | HDP-02 |
| R-00 to R-15 | Backend work items | HDP-29 |
| S1–S12, P1–P7 | Answer stages, pack-loading stages | HDP-05 |
| HT-Sxx, HT-Oxx, HT-Lx | Security tests, operations drills, load tests | HDP-22 |
| P-nn | Platform risk | HDP-30 |

## Known gaps in the pack

- ISFApp's own source specification ("Application Architecture & Event Operations Specification v1.0") was not available to the pack's authors (HQ-24).
- Event timings and detailed schedules are pending from the owner (OS-25). The AI provider is undecided (OS-30); the AI step stays built but off.
- Launch blockers, not start blockers: support contacts, urgent-safety route, content owners, privacy text and retention (HQ-09 to HQ-11).
- The converted Markdown was checked for text completeness against the combined bundle, not for table layout of every wide table; when a table looks wrong, compare with the `.docx`.
