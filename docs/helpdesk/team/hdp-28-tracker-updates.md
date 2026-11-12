# HDP-28 tracker updates (repository addendum)

Additions to [HDP-28 Decision and Open-Question Tracker](hdp-28-decision-and-question-tracker.md) found
while building phases 1 to 4. The original `HDP-28_Decision_and_Question_Tracker.docx` and its generated
Markdown copy are not edited (originals are preserved; the copy is regenerated from the `.docx`). Merge
these rows into the next version of the pack.

HDP-28's rule applies: **statuses change only on the owner's explicit approval.** Rows are Proposed or Open
unless a row says the owner approved or answered it, with the date.

## 2. Proposed decisions (additions)

| **ID** | **Decision** | **Document** | **Status** | **Next action** |
|---|---|---|---|---|
| HD-23 | The Help Desk reads each pack from `helpdesk.pack_files`, a byte-identical copy the pack builder writes in the same transaction as the release row. Storage (`helpdesk-packs`) stays the canonical copy for audit, rollback and the static fallback. The HMAC and hash checks (P1, P3) are unchanged. **Deviates from HD-03, HD-18 and HDP-06 section 3** (Help Desk reads Storage). Reason: on Supabase, Storage's database role `supabase_storage_admin` is reserved and cannot be granted `helpdesk_service` (seen on the local stack, 7 Nov 2026: `"supabase_storage_admin" is a reserved role, only superusers can modify it`), so Storage cannot serve files to the Help Desk's own role. Alternatives: signed URLs created by the builder (expire; rollback to an old version may fail), or the service-role key in Help Desk functions (forbidden by HDP-19 section 4). | 05, 06, 11 | Proposed | Owner and tech lead approve or choose an alternative; see CF-16 |
| HD-24 | Least privilege inside the module: split `helpdesk_service` into a chat role (read active pack and pack copies; add counters and failures only through functions) and an ops role (activation, rejection, scan). Today one role and one key serve both functions, with insert, update and delete on every `helpdesk.*` table, so the chat function could change `active_packs` or delete failure rows directly. **Refines HDP-19 section 3**, which defines one role; adds one secret (an ops service key). | 19 | Proposed | Tech lead review before hosted deployment |
| HD-25 | Short-lived audience cache for app requests (for example 60 seconds per token in each worker), so that public answers do not call the database on every request (HDP-10 section 1). Today every app request calls `helpdesk_api.whoami()` once. **Trade-off with "live role"** (D-013a, HDP-09 section 2): a role change or suspension would reach the Help Desk up to 60 seconds later; personal lookups and help requests still check the live role in the backend on every call. | 04, 09, 10 | Proposed | Owner decides before load tests (HT-L1, HT-L2) |
| HD-27 | WhatsApp OTP limits not given in HDP-09: at most **6 codes per number per day** and **500 codes per hour across all numbers** (TH-13 cost control). The per-hour (3), wrong-try (5), lockout (30 min) and code-life (5 min) rules follow HDP-09 section 4.4. | 09, 17 | **Approved 7 Nov 2026** as initial limits, configurable (`WHATSAPP_OTP_MAX_PER_DAY`, `WHATSAPP_OTP_MAX_GLOBAL_PER_HOUR`) | Done in code; revisit after the first event |
| HD-28 | A message sent while a WhatsApp code is still valid gets the "enter your code" prompt again instead of a new code, so repeated messages do not each cost a template. | 09 | **Approved 7 Nov 2026** | Done in code |
| HD-26 | Keep the last 20 pack versions per event (Storage and `helpdesk.pack_files`) for rollback (FM-15); prune older versions. Packs hold no personal data, so this does not wait for HQ-11. Without pruning, every publish adds up to 2 MB to the database. | 06, 08 | Proposed | Owner or tech lead confirms the number |

## 3. Open questions (additions)

| **ID** | **Question** | **Owner group** | **Status** | **Safe default meanwhile** |
|---|---|---|---|---|
| HQ-27 | Which JWT signing mode will the event project use? `HELPDESK_SERVICE_KEY` is a custom-role JWT signed with the project's legacy JWT secret (`scripts/helpdesk-service-key.ts`). If the project uses asymmetric signing keys only, such a key cannot be issued, and the Help Desk must use the other option in HDP-29 section 3 (security-definer functions in `helpdesk` called with the ops secret). Not yet verified on a real project. | Owner, tech lead | Open; **blocks hosted deployment** of `helpdesk` and `helpdesk-ops`, not phase 4 coding | Help Desk functions not deployed |
| HQ-29 | Staff takeover of a WhatsApp conversation (HR-H-04) needs the message text stored for staff to read. How long may it be kept? | Owner, privacy | **Approved 7 Nov 2026 by the owner.** Retention policy, as agreed: (1) store message content only when staff takeover is needed; (2) delete it within 24 hours after the handover is closed; (3) keep only necessary redacted audit metadata; (4) a handover that is never closed has its content hard-deleted 7 days after it was opened (rule 4 stated by the owner on 7 Nov 2026, after rules 1 to 3). Not covered: rate-bucket cleanup (stays with HQ-11). | Implemented: see `build-plan/phase-4-notes.md` section 4 |
| HQ-30 | Should the app's Ask screen work in the app's web build? A browser sends an Origin header, so the Help Desk treats it as the website channel. Options: native builds only (today), or add the web app's origin and let a signed-in user's token take precedence. | Owner, tech lead | **Answered 7 Nov 2026**: the Ask screen in the web build uses the authenticated app channel (`HELPDESK_APP_ORIGINS`); the public hosted help page stays separate | Done in code |
| HQ-31 | Events outside India: the app's date helpers are IST-only, so every event must use Asia/Kolkata (database check). Widen when an event outside India is planned. | Owner | Open | Asia/Kolkata only |
| HQ-32 | GitHub Pages for the static fallback (R-15): the repository is private, so Pages needs a paid GitHub plan or a public repository; who enables it? | Repository owner | Open | Workflow idle until `SUPABASE_URL` is set |
| HQ-28 | May the team create one synthetic attendee account with a synthetic registration in the event project, for the scan's LOOKUP and API lines (HDP-21 section 5 "synthetic users only")? Access tokens expire after about an hour, so the scan needs the account's sign-in secret as a function secret, not a stored token (`HELPDESK_SCAN_USER_TOKEN` cannot work for long). | Owner, organisers | Open | Scan lines LOOKUP and API stay SKIP |

## 3a. Answers given at the start of phase 4 (7 Nov 2026)

Asked of the owner when phase 4 started, as HDP-28 and OS-34 say. To merge into the main tracker.

| **ID** | **Question** | **Answer** | **Status** |
|---|---|---|---|
| HQ-26 | How the WhatsApp OTP code reaches the person | **WhatsApp authentication template** (Meta's own message; per-message cost; one approved template needed) | Closed 7 Nov 2026 by the owner |
| HQ-26 (session) | Length of a verified WhatsApp session | **Event days only**: valid until the end of the event's last day in its timezone (20 Dec 2026 IST for Startup Jathara) | Closed 7 Nov 2026 by the owner |
| HQ-15 | Website option and bot check | **Option A, hosted help page** linked from the website, with **Cloudflare Turnstile** as the bot check | Closed 7 Nov 2026 by the owner |
| HQ-14 | WhatsApp Business account and test number | Not available yet; phase 4 builds and tests against a Meta mock; the real number is connected when it exists | Open (external) |

## 3b. Answers given at the start of phase 5 (7 Nov 2026)

| **ID** | **Question** | **Answer** | **Status** |
|---|---|---|---|
| HQ-05 (R-08) | Which roles the team adds | **The OS-19 list:** jury, startup/exhibitor and speaker/mentor roles, plus a content-approver capability, each mapped to its HDP-02 audience. Their screens stay minimal until their features are specified. No teacher role. | Closed 7 Nov 2026 by the owner |
| R-15 host | Where the static fallback page (and the hosted help page) live outside Supabase | **GitHub Pages**, refreshed by a scheduled GitHub Action every 15 minutes | Closed 7 Nov 2026 by the owner |
| R-07 model | How several events work | **One current event:** many events stored; Super Admin marks one current; app, Help Desk and WhatsApp follow it | Closed 7 Nov 2026 by the owner |
| R-10 scope | Privacy work while HQ-11 is open | **Consent records** (including WhatsApp opt-in, opt-out and STOP) and a **data-request route**; no deletion jobs beyond HQ-29; privacy notice text left for ISF | Closed 7 Nov 2026 by the owner; HQ-11 still blocked |

## 4. Conflicts register (addition)

| **ID** | **Conflict** | **Status** |
|---|---|---|
| CF-16 | HDP-06 section 3, HD-03 and HD-18 (the Help Desk reads pack files from Storage with its own role) against a Supabase platform restriction (Storage's database role is reserved and cannot switch to a custom role). | Open; proposed resolution HD-23 |

## 6. Change log (addition)

| **Date** | **Change** |
|---|---|
| 7 Nov 2026 (repository addendum, phase 3 review) | HD-23 to HD-26, HQ-27, HQ-28 and CF-16 added, all Proposed or Open. No existing status changed. |
| 7 Nov 2026 (phase 4 start) | HQ-26 and HQ-15 answered by the owner (section 3a); HQ-14 still open. |
| 7 Nov 2026 (phase 4 build) | HD-27, HD-28, HQ-29 and HQ-30 added, all Proposed or Open. See `build-plan/phase-4-notes.md`. |
| 7 Nov 2026 (owner decisions) | HD-27 and HD-28 approved; HQ-29 and HQ-30 answered by the owner. HQ-29 leaves one detail open (content kept when a handover never closes). |
| 7 Nov 2026 (HQ-29 approval) | HQ-29 approved by the owner; retention policy recorded word for word in the HQ-29 row. Staff takeover built to it. |
| 7 Nov 2026 (phase 5 start) | Section 3b: HQ-05 answered (OS-19 roles), R-15 host, R-07 model and R-10 scope chosen by the owner. |
| 7 Nov 2026 (phase 5 build) | HQ-31 and HQ-32 added (Open). See `build-plan/phase-5-notes.md`. |
| 7 Nov 2026 (HQ-29 rule 4) | Owner stated the approved 7-day hard-deletion deadline for handovers never closed; recorded in the HQ-29 row and implemented (migration `20261109000100`). |
