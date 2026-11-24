# Application Data Inventory & Flow Specification

**Target Platform:** ISF Startup Jathara 2026 Mobile Application & Supabase Cloud Backend  
**Audit Standard:** Google Play Developer Program Policies (User Data, Data Safety, Permissions), India Digital Personal Data Protection (DPDP) Act 2023, GDPR Principles  
**Specification Version:** 1.0.0  
**Effective Date:** 17 November 2026  
**Status:** Verified against source code and active database migrations  

---

## 1. Overview & Verification Methodology

This data inventory documents every data category collected, processed, stored, and transmitted by the ISF Jathara Android client (`@isf/mobile`), its backend Edge Functions (`@isf/functions`), and the underlying Supabase PostgreSQL database (`supabase/migrations/`).

Each category is analyzed across seven mandatory dimensions:
1. **Purpose:** Why the data is collected.
2. **Storage Location:** Exact database tables, storage buckets, or device-local files.
3. **Processing Components:** Backend Edge Functions, triggers, or mobile repositories.
4. **Third-Party Sharing:** Disclosures of external data processors or confirmation of zero sharing.
5. **Data Classification:** Legal classification under Google Play and data protection laws.
6. **Retention & Deletion Lifecycle:** Concrete database deletion rules, automated jobs, or manual governance gates.
7. **Security & Encryption:** Cryptographic controls in transit and at rest.

---

## 2. In-Depth Data Category Inventory

### 2.1. Names and Personal Information

| Dimension | Implementation Details |
|---|---|
| **Fields** | `profiles.display_name`, `staff_directory.display_name`, `registrations.full_name`, `registrations.full_name_lower`, `registrations.category`, `registrations.organisation`, `assignments.visitor_name`, `assistance_requests.requester_name`, `auth.users.raw_user_meta_data->>'display_name'`. |
| **Why Collected** | Essential for user identification, badge generation, on-site QR pass check-in, team task assignment, emergency assistance, and public/staff directory listing. |
| **Storage Location** | Supabase PostgreSQL tables: `public.profiles`, `public.staff_directory`, `public.registrations`, `public.assignments`, `public.assistance_requests`. |
| **Processing Components** | Edge Functions: `importRegistrations`, `checkIn`, `assignVolunteer`, `createAssistanceRequest`. DB Trigger: `app.sync_staff_directory()`. Mobile Client: `ProfileScreen.tsx`, `ScanScreen.tsx`, `TaskDetailScreen.tsx`. |
| **Third-Party Sharing** | **None.** User names and personal information are never sold, rented, or shared with third-party advertisers or external analytics providers. |
| **Data Classification** | **Personal Data (PII).** Directly identifiable personal information. |
| **Retention & Deletion** | - When a user profile is deleted from `auth.users`, foreign keys on `public.profiles` and `public.staff_directory` cascade delete immediately.<br>- Attendee records in `public.registrations` are maintained for the event lifecycle. Manual deletion requests via `public.data_requests` are processed by Super Admin (automated purge paused under governance ticket HQ-11). |
| **Encryption** | - **In Transit:** Enforced TLS 1.3 / HTTPS encryption for all API and WebSocket interactions.<br>- **At Rest:** AES-256 storage volume encryption on Supabase PostgreSQL. |

---

### 2.2. Email Addresses and Telephone Numbers

| Dimension | Implementation Details |
|---|---|
| **Fields** | - Email: `auth.users.email`, `profiles.email`, `registration_contacts.email`, `registration_contacts.email_lower`.<br>- Phone: `profiles.phone`, `registration_contacts.phone`, `staff_directory.contact_phone`, `helpdesk.wa_consents.number_hash`, `helpdesk.wa_takeovers.to_number`, `helpdesk.wa_outbound.to_number`. |
| **Why Collected** | - Email: Primary authentication identifier, account verification OTPs, password recovery, registration ticket confirmations.<br>- Phone: Optional attendee contact, emergency event updates, WhatsApp opt-in communications (separate consent), and staff helpdesk takeovers. |
| **Storage Location** | `auth.users`, `public.profiles`, `public.registration_contacts`, `public.staff_directory`, `helpdesk.wa_consents`, `helpdesk.wa_takeovers`, `helpdesk.wa_outbound`. |
| **Processing Components** | Supabase Auth (GoTrue service), Edge Functions (`setMyConsent`, `importRegistrations`, `helpdeskTakeover`), mobile `supabaseRepository.ts`. |
| **Third-Party Sharing** | - **Meta WhatsApp Cloud API:** Strictly for users who voluntarily opt into WhatsApp event updates or initiate a helpdesk takeover request.<br>- **Supabase Auth / Transactional Email Provider:** For delivery of 6-digit confirmation and password recovery OTPs.<br>- **No sharing for advertising, marketing, or tracking.** |
| **Data Classification** | **Personal & Contact Data.** Subject to heightened protection under Google Play User Data policies. |
| **Retention & Deletion** | - `profiles.phone` and `profiles.email` delete with account cascade.<br>- `helpdesk.wa_consents` stores only the SHA-256 hash of the phone number (`number_hash`), without linking to an account identity.<br>- WhatsApp human takeover sessions (`helpdesk.wa_takeovers`) are automatically purged after 24 hours of inactivity or upon closure via automated pg_cron job `wa_takeover_purge` (HQ-29). |
| **Encryption** | - **In Transit:** TLS 1.3 encryption across all network calls.<br>- **At Rest:** DB AES-256 encryption. Phone numbers in `helpdesk.wa_takeover_messages` and `helpdesk.wa_outbound` are additionally application-level encrypted (AES-GCM base64). Phone numbers in `helpdesk.wa_consents` are one-way hashed (`sha256(phone)`). |

---

### 2.3. Authentication Identifiers & Credentials

| Dimension | Implementation Details |
|---|---|
| **Fields** | - User ID: `auth.users.id` (UUIDv4), `public.profiles.id`.<br>- Passwords: Salted password hashes (Argon2id/bcrypt handled entirely within Supabase Auth; never accessible to application code).<br>- Session Tokens: JWT access tokens, refresh tokens.<br>- Device Storage: Encrypted session cache. |
| **Why Collected** | Authenticating user identity, enforcing role-based access control (RBAC), and maintaining secure persistent login states across mobile app launches. |
| **Storage Location** | Server: `auth.users`. Device: Secure storage managed by `expo-secure-store` (backed by Android Keystore and EncryptedSharedPreferences). |
| **Processing Components** | Supabase Auth server, client `supabaseRepository.ts`, `apps/mobile/src/lib/sessionStorage.ts`. Breached password verification via `passwordCheck.ts` (HaveIBeenPwned API). |
| **Third-Party Sharing** | - **HaveIBeenPwned API:** Uses k-Anonymity (sends only the first 5 characters of the SHA-1 hash of the password; plaintext passwords are never transmitted).<br>- **No other third-party sharing.** |
| **Data Classification** | **Authentication & Security Data.** Highly sensitive credential material. |
| **Retention & Deletion** | - Client tokens are purged immediately upon signing out (`queue.clear()` + `signOut()`).<br>- Server authentication credentials are deleted when user account is deleted from `auth.users`. Session tokens are immediately invalidated if the user's `profiles.account_status` is updated to `suspended`. |
| **Encryption** | - **In Transit:** TLS 1.3 / HTTPS.<br>- **At Rest (Server):** Salted cryptographic hashes (Argon2id/bcrypt).<br>- **At Rest (Device):** Android Keystore AES-256 GCM hardware-backed encryption. |

---

### 2.4. College and Education Information

| Dimension | Implementation Details |
|---|---|
| **Fields** | `registrations.organisation` (captures college, university, polytechnic, or school name), `registrations.category` (`'student'`, `'faculty'`). |
| **Why Collected** | Student ticket category verification, institutional delegation tracking, and faculty coordinator scoping. |
| **Storage Location** | `public.registrations`. |
| **Processing Components** | Edge Functions: `importRegistrations`. Client: Registration desk check-in screens, Super Admin registrations list. |
| **Third-Party Sharing** | **None.** Not shared with third parties. |
| **Data Classification** | **Personal Data (Educational Background).** |
| **Retention & Deletion** | Stored within `public.registrations`. Deletions handled through Super Admin privacy requests (`data_requests` table). Automated database purging subject to open governance decision HQ-11. |
| **Encryption** | TLS 1.3 in transit; AES-256 at rest. |

---

### 2.5. Startup and Founder Information

| Dimension | Implementation Details |
|---|---|
| **Fields** | `jury_entries.name`, `jury_entries.team_names`, `jury_entries.sector`, `jury_entries.abstract`, `jury_entries.metadata`, `registrations.organisation` (where `category = 'startup'`). |
| **Why Collected** | Organizing startup pitch competitions, jury evaluation rounds, exhibition stall allocation, and event schedule speaker attribution. |
| **Storage Location** | `public.jury_entries`, `public.jury_rounds`, `public.registrations`. |
| **Processing Components** | Edge Functions: `importJuryEntries`, `createJuryRound`. Client: `JuryScreen.tsx`, Super Admin jury management. |
| **Third-Party Sharing** | **None.** Confidential pitch abstracts and scores are kept private. Public business summaries may appear on published event schedules. |
| **Data Classification** | **Commercial & Personal Information.** Founder names are PII; business details are commercial data. |
| **Retention & Deletion** | Cascade deleted when a `jury_round` or `jury_entry` is removed by Super Admin. Retained post-event for award validation. |
| **Encryption** | TLS 1.3 in transit; AES-256 at rest. |

---

### 2.6. Application Submissions

| Dimension | Implementation Details |
|---|---|
| **Fields** | - Registrations: `registrations.reference_code`, `registrations.status`, `registrations.status_reason`, `registration_history`.<br>- Privacy Requests: `data_requests.kind` (`export`, `delete`, `correct`), `data_requests.status`, `data_requests.operation_id`.<br>- Assistance Requests: `assistance_requests.kind`, `assistance_requests.requester_name`, `assistance_updates`. |
| **Why Collected** | Facilitating the registration review lifecycle, executing legal data subject requests (GDPR/DPDP/Google Play), and resolving on-site staff/attendee assistance requests. |
| **Storage Location** | `public.registrations`, `public.registration_history`, `public.data_requests`, `public.assistance_requests`, `public.assistance_updates`. |
| **Processing Components** | Edge Functions: `createDataRequest`, `updateDataRequest`, `createAssistanceRequest`, `importRegistrations`. |
| **Third-Party Sharing** | **None.** |
| **Data Classification** | **User Submissions & Operational Records.** |
| **Retention & Deletion** | - `data_requests` cascade delete when the requesting user profile is deleted.<br>- `registrations` deletion handled via Super Admin manual processing. |
| **Encryption** | TLS 1.3 in transit; AES-256 at rest. |

---

### 2.7. Uploaded Documents & Media Files

| Dimension | Implementation Details |
|---|---|
| **Fields** | Storage path: `taskEvidence/${taskId}/${uid}/${timestamp}.jpg`. MIME types allowed: `image/jpeg`, `image/png`, `image/webp`, `image/heic`, `image/heif`. |
| **Why Collected** | Volunteer and team lead task verification (attaching photographic proof of completed physical tasks, e.g., stage setup, signage, crowd barriers). |
| **Storage Location** | Supabase Storage private bucket `evidence`. Local cache: temporary photo picker cache in device sandbox. |
| **Processing Components** | Client: `TaskDetailScreen.tsx` (calls `expo-image-picker` via system photo picker). Client repo: `tasksRepository.uploadEvidence`. Server: Supabase Storage S3-compatible service with RLS policy `evidence_upload`. |
| **Third-Party Sharing** | **None.** Uploaded task photos are private to event staff. |
| **Data Classification** | **Photos / User Files.** Protected under Google Play Photo & Video permissions policy. |
| **Retention & Deletion** | Stored during the operational duration of the event. Access requires generating a 60-minute signed URL verified by RLS against the caller's assigned tasks. |
| **Encryption** | - **In Transit:** TLS 1.3 HTTPS upload via ArrayBuffer.<br>- **At Rest:** S3-compatible storage volume encryption (AES-256). Private bucket: public URLs are disabled. |

---

### 2.8. Jury Assessments and Scores

| Dimension | Implementation Details |
|---|---|
| **Fields** | `jury_scores.marks` (JSONB mapping criteria UUIDs to integer scores), `jury_scores.feedback` (evaluator comments up to 1000 characters), `jury_scores.round_id`, `jury_scores.entry_id`, `jury_scores.juror_id`, `jury_scores.submitted_at`. |
| **Why Collected** | Objective evaluation, weighted scoring, and prize determination for startup pitch competitions. |
| **Storage Location** | `public.jury_scores`, `public.jury_rounds`, `public.jury_criteria`. |
| **Processing Components** | Edge Function: `submitJuryScore`. Client: `JuryEvaluateScreen.tsx`. Super Admin reporting dashboard. |
| **Third-Party Sharing** | **None.** Individual jurors cannot view other jurors' marks. Results are accessible only by Super Admin. |
| **Data Classification** | **Confidential Assessment Data.** |
| **Retention & Deletion** | Cascade deleted if `jury_rounds` or `jury_entries` are deleted. Historical competition rankings preserved for event records. |
| **Encryption** | TLS 1.3 in transit; AES-256 at rest. |

---

### 2.9. Volunteer Assignments & Staff Rosters

| Dimension | Implementation Details |
|---|---|
| **Fields** | `tasks.assignee_ids`, `task_assignments.volunteer_user_id`, `shifts.team_id`, `attendance.status`, `attendance.check_in_at`, `attendance.user_id`, `assignments.volunteer_user_id`. |
| **Why Collected** | Coordinating volunteer shifts, tracking staff duty attendance, assigning event zones, and delegating logistical tasks. |
| **Storage Location** | `public.tasks`, `public.task_assignments`, `public.shifts`, `public.attendance`, `public.assignments`. |
| **Processing Components** | Edge Functions: `createTask`, `assignTask`, `checkInShift`. Client: Volunteer and Lead tab screens. |
| **Third-Party Sharing** | **None.** Internal operational records only. |
| **Data Classification** | **Operational & Personnel Data.** |
| **Retention & Deletion** | Kept for post-event volunteer certification and audit trails. Associated with user UUIDs. |
| **Encryption** | TLS 1.3 in transit; AES-256 at rest. |

---

### 2.10. Notification Push Tokens

| Dimension | Implementation Details |
|---|---|
| **Fields** | `devices.token` (Expo Push Token / FCM token string), `devices.platform` (`'android'`, `'ios'`), `devices.updated_at`. |
| **Why Collected** | Delivering transactional notifications to physical devices (e.g. task assignment, schedule change, announcement broadcast, registration status). |
| **Storage Location** | `public.devices`. |
| **Processing Components** | Client: `apps/mobile/src/lib/notifications.ts` (`registerForPush`). Server: Supabase Edge Function `push` sender. |
| **Third-Party Sharing** | **Expo Push Service & Google Firebase Cloud Messaging (FCM):** Push tokens and non-sensitive alert titles are routed through FCM for native Android delivery. Payload data contains no PII. |
| **Data Classification** | **Device Identifiers / Communication Tokens.** |
| **Retention & Deletion** | Deleted immediately upon user account deletion cascade (`devices.user_id references profiles(id) on delete cascade`). Overwritten when a device re-registers. |
| **Encryption** | TLS 1.3 in transit; AES-256 at rest. |

---

### 2.11. Device Identifiers

| Dimension | Implementation Details |
|---|---|
| **Fields** | `devices.device_id` (derived via `token.replace(/[^A-Za-z0-9]/g, '').slice(0, 140)`). |
| **Why Collected** | De-duplicating multiple active sessions or token updates per user in `public.devices`. |
| **Storage Location** | `public.devices`. |
| **Hardware Tracking** | **None.** The app **does NOT collect** hardware serial numbers, IMEI, MAC addresses, Android ID (`SSAID`), or Advertising ID (`AD_ID`). No Google Play Advertising ID permission (`com.google.android.gms.permission.AD_ID`) is requested. |
| **Third-Party Sharing** | **None.** |
| **Data Classification** | **Technical Identifier.** Pseudonymous synthetic string. |
| **Retention & Deletion** | Cascades on user deletion. |
| **Encryption** | TLS 1.3 in transit; AES-256 at rest. |

---

### 2.12. Analytics & Crash-Reporting Information

| Dimension | Implementation Details |
|---|---|
| **Error Handling** | Caught by [`AppErrorBoundary.tsx`](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/apps/mobile/src/components/ui/AppErrorBoundary.tsx) via `console.error`. Non-development builds render a sanitized fallback screen and do not expose stack traces. |
| **Telemetry / Tracking** | **None.** The mobile application contains zero third-party telemetry, behavioral analytics, or crash monitoring SDKs (no Firebase Crashlytics, Sentry, Bugsnag, Datadog, Mixpanel, or Google Analytics). |
| **Storage Location** | Ephemeral device console only. No crash reports or diagnostics are saved to external servers. |
| **Third-Party Sharing** | **None.** |
| **Data Classification** | **Diagnostics (Local Only).** Zero remote data collection. |
| **Retention & Deletion** | N/A (not stored). |
| **Encryption** | N/A. |

---

### 2.13. Third-Party SDK Data Collection

| Service Provider | Role / Purpose | Data Transmitted | Privacy & Compliance Controls |
|---|---|---|---|
| **Supabase Inc.** | Backend-as-a-Service (PostgreSQL, Auth, Edge Functions, Storage) | User profile, authentication credentials, registration data, task data. | Hosted on AWS infrastructure. Governed by enterprise Data Processing Agreement (DPA). Full Row Level Security (RLS) enforcement. |
| **Expo (60fps Inc.) & Google FCM** | Push Notification Delivery | Expo Push Token, generic notification message titles. | Does not receive user account details, passwords, or personal PII. Push messages route to inbox; details are fetched over authenticated RLS. |
| **Meta Platforms, Inc. (WhatsApp Cloud API)** | Event Updates & Staff Helpdesk Takeover (Opt-In only) | Phone number (for opted-in updates); user-initiated helpdesk messages. | Triggered exclusively when user gives explicit consent or messages the official helpdesk number. Messages and phone numbers are encrypted at rest in DB. |
| **HaveIBeenPwned (HIBP)** | Breached Password Screening | 5-character prefix of SHA-1 hash of password. | k-Anonymity design: plaintext passwords are never transmitted. |
| **Advertising / Tracking SDKs** | **None** | **None** | Zero ad networks or commercial tracker SDKs exist in the codebase. |

---

## 3. Summary Data Flow Diagram

```mermaid
flowchart TD
    subgraph Client ["Android Client (Expo / React Native)"]
        UI["User UI Screens"]
        SecureStore["expo-secure-store (Keystore Encrypted)"]
        LocalCache["AsyncStorage / Write Queue"]
        PhotoPicker["Android Photo Picker"]
    end

    subgraph Edge ["Supabase Edge Functions (Deno / HTTPS)"]
        AuthFn["Supabase Auth (GoTrue)"]
        ApiFn["api Callable Gateway (RBAC)"]
        PushFn["push Dispatcher"]
        HIBP["HaveIBeenPwned (k-Anonymity)"]
    end

    subgraph DB ["Supabase PostgreSQL (AWS AES-256)"]
        Profiles["public.profiles & auth.users"]
        Registrations["public.registrations & contacts"]
        Tasks["public.tasks & attendance"]
        Jury["public.jury_scores & entries"]
        Helpdesk["helpdesk.conversations & wa_takeovers"]
        Audit["public.audit_logs (Immutable)"]
    end

    subgraph Storage ["Supabase Storage"]
        EvidenceBucket["evidence (Private S3 Bucket)"]
    end

    subgraph ThirdParties ["External Services"]
        FCM["Expo Push / Google FCM"]
        WhatsApp["Meta WhatsApp Cloud API"]
    end

    UI -->|Session Credentials| SecureStore
    UI -->|Photo Evidence| PhotoPicker
    PhotoPicker -->|Signed Upload| EvidenceBucket
    UI -->|HTTPS / TLS 1.3| ApiFn
    UI -->|Auth Credentials| AuthFn
    AuthFn -.->|k-Anonymity Check| HIBP
    ApiFn -->|Enforce RLS & Roles| DB
    PushFn -->|Push Tokens| FCM
    ApiFn -.->|Opt-in Messages| WhatsApp
```

---

## 4. Open Governance & Legal Decision Points

The following items represent operational and legal policies requiring explicit sign-off by event leadership:

1. **HQ-11 Attendee Data Retention Schedule:**
   - Current status: Automated database-level purge jobs for attendee registrations are intentionally not configured. Data deletion requests are queued in `public.data_requests` for manual execution by Super Admin.
   - Required action: Event leadership must sign off on the official data retention window (e.g., 30 days post-event or 180 days for tax/compliance records).
2. **Designated Grievance & Data Protection Officer:**
   - Current status: Contact emails in code fall back to event helpdesk addresses.
   - Required action: Designate a specific Data Protection / Grievance email address (e.g. `focustriggerautomation@gmail.com`) for inclusion in the official Play Store listing and privacy notice.
3. **Meta WhatsApp Business Account DPA:**
   - Current status: Code implements encrypted storage and automated 24-hour takeover purging.
   - Required action: Formal acceptance of Meta Cloud API terms and Business Solution Agreement by the event entity.
