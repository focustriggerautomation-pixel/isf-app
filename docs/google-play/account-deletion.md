# Google Play Compliance — Account Deletion and User Data Removal

**Application Name:** ISF Jathara (`org.isf.jathara`)  
**Publisher:** International Startup Foundation (ISF); Play developer account: focus-trigger-automation  
**Standard:** Google Play User Data Policy — Account Deletion Requirement (Effective 2024–2026)  
**Verification Date:** November 17, 2026  
**Status:** FULLY COMPLIANT (Implementation & Automated Verification Complete)  

---

## 1. Executive Summary & Google Play Policy Alignment

Under Google Play's User Data policy, any application that allows users to create an account must also provide:
1. **An in-app path** for users to easily find and delete their app account and associated personal data.
2. **An external web link resource** where users can request account and data deletion without needing to reinstall the app or log in if they have uninstalled the app.
3. **Explicit disclosure** of what data is deleted, what data is retained, and the legitimate retention basis (such as legal, regulatory, security, or audit obligations).

The ISF Jathara application (`org.isf.jathara`) and its Supabase backend have been brought into complete technical compliance across all tiers.

---

## 2. End-to-End Deletion Architecture

```mermaid
sequenceDiagram
    autonumber
    actor User as Attendee / Volunteer / Lead
    participant Mobile as Android Client (@isf/mobile)
    participant Edge as Edge Function (deleteMyAccount)
    participant DB as PostgreSQL (Supabase DB)
    participant Storage as Supabase Storage (evidence bucket)
    participant Auth as Supabase Auth (authAdmin)

    User->>Mobile: Navigates to Profile -> Privacy -> "Delete my account"
    Mobile->>User: Displays confirmation dialog & explains consequences
    User->>Mobile: Confirms permanent deletion
    Mobile->>Edge: POST /functions/v1/deleteMyAccount { confirmation: "DELETE" } (Bearer JWT)
    
    critical Atomic Database Transaction
        Edge->>DB: Verify actor is not the sole active Super Admin
        Edge->>DB: Record immutable audit event (action: 'user.account_deleted', actor: uid)
        Edge->>DB: Delete volunteer assignments (assignments, task_assignments)
        Edge->>DB: Anonymize attendee assignments & check-in records
        Edge->>DB: Remove user from tasks.assignee_ids array & nullify responsible_faculty_id
        Edge->>DB: Delete staff directory, team memberships, & attendance
        Edge->>DB: Deactivate active passes (registration_passes.active = false)
        Edge->>DB: Cancel registration & purge contact phone/arrival notes
        Edge->>DB: Remove jury scores & unassign from jury rounds
        Edge->>Storage: Purge uploaded evidence photos (taskEvidence/*/{uid}/*)
        Edge->>DB: Delete FCM push tokens (devices), inbox messages, consents, & data requests
        Edge->>DB: Delete profile (public.profiles)
    end

    Edge->>Auth: admin.deleteUser(uid) (revokes refresh tokens & deletes auth.users row)
    Edge-->>Mobile: 200 OK { ok: true, uid, deletedAt }
    Mobile->>Mobile: queue.clear() (purges offline mutation queue)
    Mobile->>Mobile: signOut() (clears local secure tokens & resets state)
    Mobile-->>User: Redirected to unauthenticated Welcome/Login screen
```

---

## 3. Detailed Component Implementations

### 3.1. Mobile Android Client (`apps/mobile`)

1. **Profile Navigation Link:**
   - File: `apps/mobile/src/features/auth/components/ProfileScreen.tsx`
   - Row: `Privacy and your data`
   - Subtitle: `WhatsApp updates, copies and account deletion`
   - Route: Redirects to `/(role)/privacy` where users manage consents, data requests, and account closure.

2. **In-App Account Deletion UI:**
   - File: `apps/mobile/src/features/privacy/components/PrivacyScreens.tsx`
   - UI Card: Styled with high-visibility danger theme (`tone="danger"`).
   - Explanation: Clearly explains consequences before action:
     > *"Permanently delete your login account, credentials, personal profile, and notification tokens. Active event passes will be cancelled. This action cannot be undone."*
   - Interactive Guard: Two-step confirmation dialog via `confirmAction()`:
     - Title: *"Delete your account?"*
     - Message: Explains immediate pass cancellation and token revocation.
     - Confirm button label: *"Delete Account"* (destructive styling).
   - Local Storage & Queue Cleanup:
     - On successful deletion response, executes `queue?.clear()` to invalidate any queued offline mutations.
     - Calls `signOut()` to purge all cached JWTs and refresh tokens from `expo-secure-store`.
     - Immediately drops back to the public onboarding/login navigation gate.

3. **Repository Client:**
   - File: `apps/mobile/src/features/privacy/repository.ts`
   - Method: `deleteAccount(input: DeleteMyAccountInput): Promise<DeleteMyAccountResult>`
   - Invokes backend callable `deleteMyAccount` securely with session JWT headers.

---

### 3.2. External Web Deletion Resource

1. **Public URL for Play Console:**
   - URL: `https://<organization-domain>/delete-account.html` (or project fallback site `_site/delete-account.html`)
   - Accessibility: Publicly accessible without requiring the user to have the Android app installed, and without requiring prior login.
2. **Static Generator Script:**
   - Script: `scripts/build-static-fallback.mjs`
   - Deploys static HTML containing:
     - Steps to delete directly inside the Android application.
     - Alternative request form / verified email channel (`privacy@isf2026.org`) for users who have uninstalled the app or lost access to their device.
     - Clear timeline: Automated backend execution or manual administrator turnaround within 7 business days.
     - Explicit list of data categories removed vs retained.

---

### 3.3. Secure Backend Edge Function (`functions/src/privacy/deleteMyAccount.ts`)

1. **Zero Privileged Client Credentials:**
   - The Android client never possesses or uses Supabase `service_role` keys.
   - Deletion is performed via trusted server-side execution where privileged operations are handled by backend service role.

2. **Strict Identity & Ownership Enforcement:**
   - `deleteMyAccount` takes input `{ confirmation: 'DELETE', reason?: string }`.
   - The user ID is **never accepted from client parameters**. The user ID is strictly extracted from `actor.uid` validated from the cryptographic JWT header. Users can only delete their own authenticated account.

3. **Sole Super Admin Lockout Prevention:**
   - If `actor.role === 'super_admin'`, a pre-flight database check queries `public.profiles` for other active Super Admins.
   - If no other active Super Admin exists, the request fails with code `last_admin` (`failed-precondition`), preventing catastrophic organizational lockout.

4. **Atomic Multi-Table Database Transaction:**
   All database modifications execute within a single PostgreSQL transaction (`db().transaction`):
   - **Audit Record:** Emits `user.account_deleted` event to `public.audit_logs`. The log contains the opaque UUID and reason, but **zero PII** (no names, emails, or phone numbers).
   - **Workforce & Volunteer Assignments:**
     - Deletes volunteer assignments (`public.assignments where volunteer_user_id = uid`).
     - Anonymizes attendee assignments (`visitor_uid = null, visitor_name = 'Deleted Attendee'`).
     - Purges user from task assignments (`public.task_assignments where volunteer_user_id = uid`).
     - Cleans task assignee arrays (`tasks set assignee_ids = array_remove(assignee_ids, uid)`).
     - Nullifies faculty responsibility (`tasks set responsible_faculty_id = null`).
     - Clears directory, shift rosters, team memberships, and attendance.
   - **Attendance & Event Check-In Security:**
     - Clears user references in `public.checkins`.
     - Anonymizes assistance request records (`assistance_requests.requester_name = 'Deleted User'`).
     - **Pass Invalidation:** Sets `public.registration_passes.active = false` for all passes owned by the user. If the QR code is scanned at a physical venue desk, the check-in scanner immediately rejects the pass as revoked.
     - Sets `public.registrations.status = 'cancelled'`, `owner_uid = null`.
     - Wipes phone numbers and arrival logistical notes from `public.registration_contacts`.
   - **Jury System:**
     - Purges juror scores from `public.jury_scores`.
     - Removes juror ID from `public.jury_rounds.juror_ids`.
   - **Supabase Storage (Evidence Photos):**
     - Executes scoped deletion on `storage.objects` for bucket `'evidence'` matching path prefix `taskEvidence/*/{uid}/*`.
   - **User Privacy & Communications:**
     - Deletes records in `public.inbox`, `public.devices` (FCM push notification tokens), `public.consents`, and `public.data_requests`.
   - **Core Profile:**
     - Deletes row from `public.profiles`.

5. **Authentication Credential Removal:**
   - Executes `authAdmin().deleteUser(uid)` against Supabase Auth (`auth.users`).
   - Invalidates all active JWT refresh tokens instantly, preventing subsequent authentication.

---

## 4. Data Deletion vs. Retention Matrix

| Data Category | Target Entity / Location | Action on Deletion | Retention Basis / Justification |
|---|---|---|---|
| **Account Credentials** | `auth.users` | **Permanently Deleted** | No retention. Credentials removed immediately. |
| **Personal Profile** (Name, Bio, College, Avatar) | `public.profiles` | **Permanently Deleted** | No retention. Profile completely erased. |
| **Contact Info** (Email, Phone, Arrival) | `public.registration_contacts` | **Wiped / Anonymized** | Phone set to `null`; arrival JSON emptied. |
| **Event Pass QR Token** | `public.registration_passes` | **Deactivated (`active = false`)** | Preserved solely as a cryptographic tombstone to prevent unauthorized entry. |
| **Event Registration Record** | `public.registrations` | **Anonymized & Cancelled** | `owner_uid` set to `null`; status marked `'cancelled'`. Kept for event capacity audit logs. |
| **Push Notification Tokens** | `public.devices` | **Permanently Deleted** | Tokens deleted to ensure no notifications are sent after deletion. |
| **Task Evidence Photos** | Supabase Storage (`evidence` bucket) | **Permanently Deleted** | Uploaded user task photos deleted from object storage. |
| **Volunteer Assignments** | `public.assignments`, `task_assignments` | **Permanently Deleted** | Assigned duties unlinked immediately. |
| **Jury Scores & Rounds** | `public.jury_scores`, `jury_rounds` | **Permanently Deleted** | Juror evaluation scores wiped; juror unlinked from rounds. |
| **User Consents & GDPR Requests** | `public.consents`, `data_requests` | **Permanently Deleted** | Personal consent rows removed. |
| **In-App Notifications** | `public.inbox` | **Permanently Deleted** | Personal notifications wiped. |
| **System Security Audit Logs** | `public.audit_logs` | **Retained (Opaque UUID Only)** | Retained for 12 months under legal and security compliance obligations. Contains zero PII. |

---

## 5. Security Analysis & Threat Model

1. **Impersonation & Unauthorized Deletion Prevention:**
   - **Threat:** Malicious caller attempts to delete another attendee's account.
   - **Mitigation:** The callable backend function does not take a `targetUserId` parameter. It reads `actor.uid` strictly from the cryptographically verified JWT token issued by Supabase Auth. A user can only delete themselves.

2. **Accidental Deletion Prevention:**
   - **Threat:** User accidentally taps delete and loses passes/account.
   - **Mitigation:** Two separate layers of confirmation:
     1. Client displays explicit confirmation dialog highlighting irrecoverability.
     2. Backend requires `{ confirmation: 'DELETE' }` string literal in the JSON payload. Missing or mismatched confirmation returns `invalid-argument`.

3. **Sole Super Admin Lockout Prevention:**
   - **Threat:** The only administrator deletes their account, making backend unmanageable.
   - **Mitigation:** Pre-flight query counts remaining active Super Admins. If count < 1, the deletion is rejected with `failed-precondition` (`last_admin`).

4. **Privilege Boundary:**
   - **Threat:** Mobile client tampering or APK decompilation to extract deletion keys.
   - **Mitigation:** Zero privileged keys in mobile app. The Edge Function runs with server-side environment variables and calls `authAdmin().deleteUser(uid)` in an isolated sandbox.

5. **Atomicity & Partial Failure Handling:**
   - **Threat:** Network blip or database failure halfway through deletion leaves orphaned profiles or active passes.
   - **Mitigation:** All database updates, pass revocations, and storage deletions occur inside a single atomic PostgreSQL transaction. If any query fails, the entire transaction rolls back cleanly.

---

## 6. Verification & Automated Test Results

The implementation was tested using automated test suites across mobile and backend workspaces:

### 6.1. Backend Test Suite (`functions/test/accountDeletion.test.ts`)

| Test Case | Scenario Verified | Result |
|---|---|:---:|
| `successfully deletes a visitor account` | Verifies full profile deletion, auth credential deletion, active pass deactivation, contact wiping, and audit log generation | **PASS** |
| `rejects unauthenticated deletion calls` | Unauthenticated requests are rejected with `unauthenticated` | **PASS** |
| `requires explicit "DELETE" confirmation` | Missing or invalid confirmation returns `invalid-argument` | **PASS** |
| `protects against duplicate requests` | Repeated call on already deleted profile returns `not-found` | **PASS** |
| `prevents deleting the sole Super Admin` | Sole admin cannot delete account; second admin creation allows deletion | **PASS** |
| `cleans up uploaded evidence documents` | User's storage objects in `evidence` bucket deleted; other users' objects untouched | **PASS** |
| `handles volunteer assignment cleanup` | Volunteer removed from tasks array without orphan foreign key constraint errors | **PASS** |
| `allows account re-registration` | User can create a new account with the same email address after deletion | **PASS** |

### 6.2. Mobile Test Suite (`apps/mobile/src/features/privacy/privacy.test.tsx`)

| Test Case | Scenario Verified | Result |
|---|---|:---:|
| `triggers account deletion & signs out` | User clicks "Delete my account", confirms via modal, calls repo, and signs out | **PASS** |
| `turns WhatsApp updates on as consent` | Opt-in toggles recorded consent row | **PASS** |
| `files a data request` | User submits export or deletion data request with operation ID | **PASS** |
| `renders privacy disclosures without session` | Unauthenticated public privacy view renders properly | **PASS** |

### 6.3. Profile Navigation Test (`apps/mobile/src/features/auth/components/ProfileScreen.test.tsx`)

| Test Case | Scenario Verified | Result |
|---|---|:---:|
| `ProfileScreen render & tour replay` | Profile screen renders updated subtitle and list rows cleanly | **PASS** |

### 6.4. TypeScript Static Typecheck

- `@isf/shared`: `npx tsc --noEmit` -> **0 errors**
- `@isf/functions`: `npx tsc --noEmit` -> **0 errors**
- `@isf/mobile`: `npx tsc --noEmit` -> **0 errors**

---

## 7. Play Console Form Input Answers

When completing the Google Play Console Data Safety questionnaire, input the following verified answers:

1. **Do you provide a way for users to request that their data be deleted?**
   - Select: **Yes**
2. **Does your app allow users to delete their account entirely?**
   - Select: **Yes**
3. **Account deletion URL:**
   - Input: `https://<organization-domain>/delete-account.html`
4. **Do you offer a way for users to request deletion of specific data without deleting their entire account?**
   - Select: **Yes** (Users can toggle off WhatsApp updates, remove optional phone numbers, and file data correction requests).
5. **Data retention statement:**
   > *"When a user deletes their account, all personal profile information, contact details, authentication credentials, and uploaded task photos are permanently deleted immediately. Active event passes are deactivated. Cryptographic audit log entries are retained for security compliance with zero personally identifiable information."*
