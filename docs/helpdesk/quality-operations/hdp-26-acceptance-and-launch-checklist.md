# 26 · Acceptance Criteria and Launch Checklist

> Generated from `helpdesk-docs/ISF_AI_Help_Desk_Pack_v0.3_2/HDP-26_Acceptance_and_Launch_Checklist.docx` by `scripts/convert-helpdesk-docs.py`. The .docx is authoritative; do not edit this copy.

*ISF AI Help Desk document pack*

| **Document** | **HDP-26 Acceptance Criteria and Launch Checklist** |
|---|---|
| Version | 0.3 draft for team review, 7 November 2026 |
| Reusable | Yes; one signed copy per event |
| Status | Every box below is currently **unticked**. A box is ticked only with the evidence named next to it |

## 1. Launch blockers (organiser and legal)

| **#** | **Item** | **Source** | **Evidence** | **Done** |
|---|---|---|---|---|
| L-01 | At least one published official support route | D-013e **[C]**, OQ-24 **[B]** | Published page and pack entry | ☐ |
| L-02 | Published urgent-safety route | D-015f **[C]**, OQ-31 **[B]** | Published page and pack entry in every language | ☐ |
| L-03 | Content owners and approver named | OQ-25 **[B]** | Named roles in the admin console | ☐ |
| L-04 | Privacy notice and consent text approved | OQ-16 **[B]** | Approved text, counsel sign-off | ☐ |
| L-05 | Retention periods set | OQ-16, HQ-11 | Approved table | ☐ |
| L-06 | WhatsApp Business account verified, number live, templates approved per language | HQ-14 **[X]** | Meta screens | ☐ |
| L-07 | Owner decisions recorded: HQ-01 (AI on or off), HQ-07 (provider, only if AI is on), HQ-19 (SF-1). Already recorded by OS-23 to OS-37: WhatsApp rule, meaning of 3,000, languages, costs | Tracker | HDP-28 updated | ☐ |
| L-08 | Event project on a paid Supabase plan at the compute size proven by load tests; Realtime add-on; backups on; spend settings reviewed | HDP-29 R-13, HDP-30 | Supabase settings screenshot | ☐ |
| L-09 | Static fallback page outside Supabase live; app fallback bundled; help numbers and safety route printed on badges and posters | HDP-11, R-15 | Drill HT-O06 record | ☐ |
| L-10 | Owner signs acceptance of the remaining single-point-of-failure risk (HDP-30, P-05) | HDP-30 | Signature | ☐ |
| L-11 | Backend readiness items R-00 to R-11, R-13, R-15 done and R-14 (WhatsApp OTP, public-only) | HDP-29 | Pull requests merged, CI green | ☐ |

## 2. Functional acceptance

| **#** | **Criterion** | **Evidence** | **Done** |
|---|---|---|---|
| A-01 | Every Must requirement in HDP-02 has a passing test | Test report | ☐ |
| A-02 | Golden set meets the owner’s thresholds on all channels | Golden report | ☐ |
| A-03 | Same neutral reply for existence questions on public channels | HT-S05 | ☐ |
| A-04 | Help-request preview equals what is sent; secrets withheld | Handover tests (D-016e(7)) | ☐ |
| A-05 | Feedback accepts no free text | D-017b test | ☐ |
| A-06 | Cross-event isolation | Isolation test | ☐ |
| A-07 | Languages: every enabled language has safety, contacts, disclosure, templates | Pack validation | ☐ |

## 3. Non-functional acceptance

| **#** | **Criterion** | **Evidence** | **Done** |
|---|---|---|---|
| N-01 | HT-L1 sustained 3,000 active users | Load report | ☐ |
| N-02 | HT-L2 burst 3,000 in flight | Load report | ☐ |
| N-03 | HT-L3 WhatsApp burst | Load report | ☐ |
| N-04 | HT-L4 failure under load | Load report | ☐ |
| N-04a | HT-L6 cold starts, connection-limit burst, log volume | Load report | ☐ |
| N-05 | Security tests HT-S01 to HT-S14 | Security report | ☐ |
| N-06 | Drills HT-O01 to HT-O07 (including project outage and restore) | Drill report | ☐ |
| N-06a | Security tests HT-S15 (Help Desk role cannot read business tables), HT-S16, HT-S17 and HT-S18 (WhatsApp OTP and no personal data) | Security report | ☐ |
| N-06b | “No problems from the Help Desk” measures in HDP-30 section 3 all met | Evidence list | ☐ |
| N-07 | Accessibility checks on app and website widget | Report | ☐ |
| N-08 | Scan and health board working; alerts routed to named people | Demo record | ☐ |
| N-09 | Backups restored once successfully | Restore record | ☐ |

## 4. If an AI step is enabled (only after HQ-01)

| **#** | **Criterion** | **Done** |
|---|---|---|
| AI-01 | Owner’s written amendment of D-016a / D-016c recorded | ☐ |
| AI-02 | Provider agreement and privacy review | ☐ |
| AI-03 | HT-L5 and AI golden tests pass; kill switch tested | ☐ |
| AI-04 | Label and disclosure re-approved (CF-02) | ☐ |

## 5. Sign-off

| **Role** | **Name** | **Date** | **Signature** |
|---|---|---|---|
| Owner |  |  |  |
| Tech lead |  |  |  |
| Content approver |  |  |  |
| Security owner |  |  |  |
