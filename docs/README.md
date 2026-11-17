# ISF Jathara 2026 — Documentation Hub

This directory (`docs/`) is the central, unified repository for all architectural, operational, design, compliance, and specification documents for the **ISF Startup Jathara 2026** platform.

---

## Directory Organization & Map

```
docs/
├── README.md                                # Master documentation index (this document)
├── data-model.md                            # Database schema, state machines, callable Edge Functions
├── frontend-handoff.md                      # Mobile app layout, navigation, offline engine, theme
├── permissions.md                           # Role-based access control (RBAC), capabilities, enforcement
├── testing-checklist.md                     # Per-role manual testing checklist & release criteria
│
├── google-play/                             # Google Play Store compliance & release readiness
│   ├── compliance-audit.md                  # Comprehensive compliance audit, policy risks & roadmap
│   ├── data-inventory.md                    # Full inventory of all 13 data categories & transmission flows
│   ├── data-safety-declaration.md           # Play Console Data Safety questionnaire declaration worksheet
│   ├── privacy-policy-draft.md              # Official Privacy Policy legal draft for app & listing
│   ├── account-deletion.md                  # End-to-end account deletion architecture, policy & test matrix
│   ├── reviewer-access.md                   # Google Play Reviewer access architecture, App Access config & test matrix
│   ├── android-release-compliance.md        # Target SDK 35, permission audit, Photo Picker, release build & security checklist
│   ├── qa-report.md                         # Pre-release QA report, test execution metrics, security findings & verification matrix
│   └── production-readiness-report.md       # Final Google Play production readiness review, release checklist & owner actions
│
├── helpdesk/                                # AI Help Desk Pack specifications (AI-readable Markdown)
│   ├── README.md                            # Help Desk pack structure, build workflow, and converter
│   ├── foundation/                          # Core definitions, targets, requirements, and scope
│   │   ├── hdp-00-index-and-reading-guide.md
│   │   ├── hdp-01-scope-change-record.md
│   │   ├── hdp-02-help-desk-requirements.md
│   │   ├── hdp-03-glossary.md
│   │   └── hdp-04-targets-and-definitions.md
│   ├── architecture/                        # Engine architecture, contracts, answer ladder, scaling
│   │   ├── hdp-05-architecture-and-boundaries.md
│   │   ├── hdp-06-backend-helpdesk-json-contract.md
│   │   ├── hdp-07-answer-ladder.md
│   │   ├── hdp-08-data-model.md
│   │   ├── hdp-09-channel-specifications.md
│   │   ├── hdp-10-capacity-and-scaling-plan.md
│   │   └── hdp-11-failure-and-fallback-matrix.md
│   ├── content/                             # FAQ question bank, pack spec, authoring workflow
│   │   ├── hdp-12-event-pack-specification.md
│   │   ├── hdp-13-content-authoring-and-approval-guide.md
│   │   ├── hdp-14-startup-jathara-question-bank.md
│   │   └── hdp-15-new-event-onboarding-checklist.md
│   ├── security-privacy/                    # Threat models, guardrails, privacy, access control
│   │   ├── hdp-16-threat-model.md
│   │   ├── hdp-17-guardrails-specification.md
│   │   ├── hdp-18-privacy-and-data-handling.md
│   │   ├── hdp-19-access-control-and-secrets.md
│   │   └── hdp-20-ai-provider-policy.md
│   ├── quality-operations/                  # Observability, test plan, runbooks, rollback, checklists
│   │   ├── hdp-21-diagnostics-and-observability.md
│   │   ├── hdp-22-test-plan.md
│   │   ├── hdp-23-event-day-runbook.md
│   │   ├── hdp-24-audit-guide.md
│   │   ├── hdp-25-release-rollback-change-control.md
│   │   └── hdp-26-acceptance-and-launch-checklist.md
│   ├── team/                                # Onboarding, decisions, and question tracking
│   │   ├── hdp-27-overview-and-team-onboarding.md
│   │   ├── hdp-28-decision-and-question-tracker.md
│   │   └── hdp-28-tracker-updates.md
│   ├── build-plan/                          # Readiness plans, platform limits, phase execution notes
│   │   ├── hdp-29-backend-readiness-plan.md
│   │   ├── hdp-30-platform-limits-and-tradeoff-register.md
│   │   ├── hdp-31-implementation-plan.md
│   │   └── phase-3-review.md ... phase-10-notes.md
│   ├── evidence/                            # Execution drills, security test logs, checklists
│   │   ├── 2026-11-07-failure-drills.md
│   │   ├── 2026-11-07-security-tests.md
│   │   ├── 2026-11-08-failure-drills.md
│   │   ├── 2026-11-08-launch-checklist.md
│   │   └── 2026-11-08-security-tests.md
│   └── owner-input/                         # Founder & owner guidance
│       └── owner-statements.md
│
├── originals/                               # Authoritative source documents (.docx & .pdf)
│   ├── ISF_AI_Help_Desk_Pack_v0.3_Complete_1.pdf  # Complete compiled specification bundle
│   ├── ISF_AI_Help_Desk_Pack_v0.3_Complete_1.docx # Complete editable specification bundle
│   ├── Everything_the_Owner_Has_Said_1.docx       # Owner guidance & requirements transcript
│   └── ISF_AI_Help_Desk_Pack_v0.3_2/              # 33 individual original Word specifications
│       ├── HDP-00_Index_and_Reading_Guide.docx
│       └── ... (HDP-01 through HDP-31)
│
├── samples/                                 # Sample data and import files
│   └── registrations-import-sample.csv      # CSV format for bulk registration import
│
└── superpowers/plans/                       # Design and UI motion development plans
    ├── 2026-11-10-motion-and-jatha-foundation.md
    └── 2026-11-11-ikat-weave-and-hero-polish.md
```

---

## Quick Navigation by Functional Area

### 1. Platform Architecture & Data Model
- [docs/data-model.md](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/data-model.md): Full PostgreSQL database schema, table definitions, foreign key relationships, state machines (Tasks, Registrations, Helpdesk Tickets), and callable Edge Functions.
- [docs/permissions.md](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/permissions.md): Complete 9-role authorization matrix (`visitor`, `volunteer`, `faculty`, `desk`, `lead`, `super_admin`, `jury`, `startup`, `speaker`), granular capabilities, and multi-tier enforcement (Client UI, Supabase Edge Functions, PostgreSQL RLS).
- [docs/frontend-handoff.md](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/frontend-handoff.md): Mobile client architecture, Expo Router file layout, offline write queue & sync engine, design tokens, color palette, typography, and component standards.

---

### 2. Google Play Store & Android Compliance
- [docs/google-play/compliance-audit.md](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/google-play/compliance-audit.md): Complete compliance audit across 18 architectural areas, policy gap analysis, and 5-phase remediation roadmap.
- [docs/google-play/data-inventory.md](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/google-play/data-inventory.md): Full data inventory examining 13 categories (purpose, storage, processing, third-party sharing, sensitivity, retention/deletion, encryption).
- [docs/google-play/data-safety-declaration.md](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/google-play/data-safety-declaration.md): Step-by-step worksheet for completing the Google Play Console Data Safety questionnaire.
- [docs/google-play/privacy-policy-draft.md](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/google-play/privacy-policy-draft.md): Complete, legally structured official Privacy Policy draft ready for app integration and store listing.
- [docs/google-play/account-deletion.md](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/google-play/account-deletion.md): Google Play-compliant account deletion and user data removal architecture, deletion vs retention matrix, security model, and verification results.
- [docs/google-play/reviewer-access.md](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/google-play/reviewer-access.md): Google Play reviewer authentication mechanism (zero external OTP dependency), isolated test accounts matrix (Student, Startup, Jury, Volunteer, Admin), Play Console App Access declaration, and automated security test suite.
- [docs/google-play/android-release-compliance.md](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/google-play/android-release-compliance.md): Android technical compliance audit (Target SDK 35, permission sanitization, contextual runtime permission UX, Android Photo Picker integration, R8 minification, secret isolation scan, and pre-launch checklist).
- [docs/google-play/qa-report.md](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/google-play/qa-report.md): Complete pre-release QA and security testing report (863 tests executed, 100% pass rate, functional testing across all 5 roles, RLS verification, IDOR prevention, Android viewport testing, and defect resolution log).
- [docs/google-play/production-readiness-report.md](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/google-play/production-readiness-report.md): Final Google Play production readiness review, comprehensive 22-point pre-release checklist, requirement classification, and owner action plan. Final release verdict: **READY FOR INTERNAL TESTING**.

---

### 3. AI Help Desk Specifications (HDP-00 to HDP-31)
The AI Help Desk documentation pack defines the hybrid multi-channel help desk (In-App AI Chat, WhatsApp bot, Staff Assist, and Offline GitHub Pages Fallback).
- [docs/helpdesk/README.md](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/helpdesk/README.md): Structure overview and Markdown generation instructions.
- **Foundation:**
  - [HDP-00 Index & Reading Guide](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/helpdesk/foundation/hdp-00-index-and-reading-guide.md)
  - [HDP-01 Scope Change Record](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/helpdesk/foundation/hdp-01-scope-change-record.md)
  - [HDP-02 Help Desk Requirements](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/helpdesk/foundation/hdp-02-help-desk-requirements.md)
  - [HDP-03 Glossary](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/helpdesk/foundation/hdp-03-glossary.md)
  - [HDP-04 Targets & Definitions](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/helpdesk/foundation/hdp-04-targets-and-definitions.md)
- **Architecture & System Contracts:**
  - [HDP-05 Architecture & Boundaries](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/helpdesk/architecture/hdp-05-architecture-and-boundaries.md)
  - [HDP-06 Backend JSON Contract](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/helpdesk/architecture/hdp-06-backend-helpdesk-json-contract.md)
  - [HDP-07 Answer Ladder](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/helpdesk/architecture/hdp-07-answer-ladder.md)
  - [HDP-08 Help Desk Data Model](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/helpdesk/architecture/hdp-08-data-model.md)
  - [HDP-09 Channel Specifications](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/helpdesk/architecture/hdp-09-channel-specifications.md)
  - [HDP-10 Capacity & Scaling Plan](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/helpdesk/architecture/hdp-10-capacity-and-scaling-plan.md)
  - [HDP-11 Failure & Fallback Matrix](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/helpdesk/architecture/hdp-11-failure-and-fallback-matrix.md)
- **Content & Knowledge Base:**
  - [HDP-12 Event Pack Specification](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/helpdesk/content/hdp-12-event-pack-specification.md)
  - [HDP-13 Content Authoring & Approval Guide](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/helpdesk/content/hdp-13-content-authoring-and-approval-guide.md)
  - [HDP-14 Startup Jathara Question Bank](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/helpdesk/content/hdp-14-startup-jathara-question-bank.md)
  - [HDP-15 New Event Onboarding Checklist](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/helpdesk/content/hdp-15-new-event-onboarding-checklist.md)
- **Security & Privacy:**
  - [HDP-16 Threat Model](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/helpdesk/security-privacy/hdp-16-threat-model.md)
  - [HDP-17 Guardrails Specification](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/helpdesk/security-privacy/hdp-17-guardrails-specification.md)
  - [HDP-18 Privacy & Data Handling](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/helpdesk/security-privacy/hdp-18-privacy-and-data-handling.md)
  - [HDP-19 Access Control & Secrets](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/helpdesk/security-privacy/hdp-19-access-control-and-secrets.md)
  - [HDP-20 AI Provider Policy](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/helpdesk/security-privacy/hdp-20-ai-provider-policy.md)
- **Quality & Operations:**
  - [HDP-21 Diagnostics & Observability](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/helpdesk/quality-operations/hdp-21-diagnostics-and-observability.md)
  - [HDP-22 Test Plan](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/helpdesk/quality-operations/hdp-22-test-plan.md)
  - [HDP-23 Event Day Runbook](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/helpdesk/quality-operations/hdp-23-event-day-runbook.md)
  - [HDP-24 Audit Guide](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/helpdesk/quality-operations/hdp-24-audit-guide.md)
  - [HDP-25 Release, Rollback & Change Control](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/helpdesk/quality-operations/hdp-25-release-rollback-change-control.md)
  - [HDP-26 Acceptance & Launch Checklist](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/helpdesk/quality-operations/hdp-26-acceptance-and-launch-checklist.md)
- **Team & Onboarding:**
  - [HDP-27 Overview & Team Onboarding](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/helpdesk/team/hdp-27-overview-and-team-onboarding.md)
  - [HDP-28 Decision & Question Tracker](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/helpdesk/team/hdp-28-decision-and-question-tracker.md)
  - [HDP-28 Tracker Updates](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/helpdesk/team/hdp-28-tracker-updates.md)
- **Build & Implementation Plans:**
  - [HDP-29 Backend Readiness Plan](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/helpdesk/build-plan/hdp-29-backend-readiness-plan.md)
  - [HDP-30 Platform Limits & Tradeoff Register](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/helpdesk/build-plan/hdp-30-platform-limits-and-tradeoff-register.md)
  - [HDP-31 Implementation Plan](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/helpdesk/build-plan/hdp-31-implementation-plan.md)
  - Phase notes: [Phase 3 Review](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/helpdesk/build-plan/phase-3-review.md), [Phase 4](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/helpdesk/build-plan/phase-4-notes.md), [Phase 5](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/helpdesk/build-plan/phase-5-notes.md), [Phase 6](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/helpdesk/build-plan/phase-6-notes.md), [Phase 7](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/helpdesk/build-plan/phase-7-notes.md), [Phase 8](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/helpdesk/build-plan/phase-8-notes.md), [Phase 9](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/helpdesk/build-plan/phase-9-notes.md), [Phase 10](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/helpdesk/build-plan/phase-10-notes.md).

---

### 4. Quality Assurance & Testing
- [docs/testing-checklist.md](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/testing-checklist.md): Comprehensive role-by-role manual test execution scenarios and cut-over release gate.
- [docs/helpdesk/quality-operations/hdp-22-test-plan.md](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/helpdesk/quality-operations/hdp-22-test-plan.md): Systematic test plan for AI Help Desk answers, accuracy thresholds, and fallback escalation.

---

### 5. Design Systems & UI Foundations
- [docs/superpowers/plans/2026-11-10-motion-and-jatha-foundation.md](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/superpowers/plans/2026-11-10-motion-and-jatha-foundation.md): Motion foundations, Jatha cultural motifs, and animation physics.
- [docs/superpowers/plans/2026-11-11-ikat-weave-and-hero-polish.md](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/superpowers/plans/2026-11-11-ikat-weave-and-hero-polish.md): Ikat weave motif integration, hero card refinements, and visual theme polish.

---

### 6. Sample Data & Import Formats
- [docs/samples/registrations-import-sample.csv](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/samples/registrations-import-sample.csv): Reference CSV template for bulk importing attendee registrations.

---

### 7. Authoritative Source Documents
The `docs/originals/` directory holds the original `.docx` and `.pdf` files provided by the project leadership:
- Complete Pack PDF: [`docs/originals/ISF_AI_Help_Desk_Pack_v0.3_Complete_1.pdf`](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/originals/ISF_AI_Help_Desk_Pack_v0.3_Complete_1.pdf)
- Complete Pack DOCX: [`docs/originals/ISF_AI_Help_Desk_Pack_v0.3_Complete_1.docx`](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/originals/ISF_AI_Help_Desk_Pack_v0.3_Complete_1.docx)
- Founder Input Transcript: [`docs/originals/Everything_the_Owner_Has_Said_1.docx`](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/originals/Everything_the_Owner_Has_Said_1.docx)
- Individual Word Specifications: [`docs/originals/ISF_AI_Help_Desk_Pack_v0.3_2/`](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/docs/originals/ISF_AI_Help_Desk_Pack_v0.3_2)
