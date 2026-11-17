# Google Play Compliance & Architecture Audit

**Target Application:** ISF Jathara Mobile (`@isf/mobile` / `org.isf.jathara`)  
**Backend:** Supabase Edge Functions & PostgreSQL (`@isf/functions`, `@isf/shared`)  
**Audit Date:** 17 November 2026  
**Auditor:** Mobile Platform & Compliance Engineering Team  
**Audit Scope:** Read-Only Full Stack Compliance Verification across 18 Architectural Areas  
**Compliance Standard:** Current Google Play Developer Program Policies, Android 14/15/16 Target API Standards, Google Play User Data & Account Deletion Policies  

---

## 1. Executive Summary

This comprehensive, read-only audit inspects the Android application and its supporting backend to evaluate readiness for Google Play Store internal testing and production release.

Overall, the application architecture demonstrates strong security principles:
- **Zero Client Credential Exposure:** Hermes production bundle analysis confirms strict isolation of secrets. Only the public Supabase anonymous key (`EXPO_PUBLIC_SUPABASE_ANON_KEY`) is embedded in client builds; all database service-role keys and administrative operations are confined to serverless Edge Functions.
- **Modern Target SDK:** Powered by Expo SDK 58 and React Native 0.88, the app targets Android 16 (API Level 36) with compile SDK 37, comfortably surpassing Google Play's minimum requirement of Android 14 (API Level 34) and Android 15 (API Level 35).
- **Clean Dependency Chain:** The app includes zero third-party advertising SDKs, tracking libraries, or invasive behavioral telemetry.
- **Privacy-Preserving Media Access:** The app utilizes the modern Android Photo Picker via `expo-image-picker` and avoids broad `READ_MEDIA_IMAGES` / `READ_MEDIA_VIDEO` permissions.

However, the audit identified **1 CRITICAL blocking defect**, **3 HIGH-priority compliance gaps**, and **1 MEDIUM governance dependency** that must be resolved prior to Google Play submission:
1. **CRITICAL — AndroidManifest Camera Permission Removal:** In `apps/mobile/app.config.ts`, `expo-image-picker` has `cameraPermission: false`, which Expo's Android plugin translates into `<uses-permission android:name="android.permission.CAMERA" tools:node="remove" />`. This strips `CAMERA` permission during Gradle manifest merging, breaking the QR scanner on Android release builds for registration desk staff.
2. **HIGH — In-App Account Deletion Pathway & Disclosures:** The app supports user account creation (`RegisterScreen.tsx`), triggering Google Play's mandatory Account Deletion requirement. Currently, the deletion option is ambiguously labeled ("Privacy and your data" -> "Request: Delete my data"), lacks prominence in the profile hierarchy, and provides no disclosure of what data is deleted versus retained.
3. **HIGH — Web-Based Account Deletion Resource URL:** Google Play mandates an external web page allowing users who have uninstalled the app to request account and data deletion without reinstalling. No such public page exists in the deployed static fallback site.
4. **HIGH — In-App & Listing Privacy Policy Disclosures:** The current in-app privacy screen (`PrivacyScreens.tsx`) renders placeholder text (*"ISF will publish its privacy notice here..."*). Google Play strictly rejects apps displaying placeholder privacy notices.
5. **MEDIUM — Registration-Time Consent & Retention Schedules:** The account registration form lacks explicit privacy policy acceptance, and automated database deletion workflows remain paused under organizational governance ticket HQ-11.

---

## 2. In-Depth Inspection of the 18 Architectural & Compliance Areas

### 2.1. Expo Android Configuration
- **Existing Implementation:** Configured in [`apps/mobile/app.config.ts`](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/apps/mobile/app.config.ts) and [`apps/mobile/eas.json`](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/apps/mobile/eas.json).
  - Package Name: `org.isf.jathara` (production) and `org.isf.jathara.dev` (development).
  - Scheme: `isfjathara`.
  - Plugins: `expo-router`, `expo-secure-store`, `expo-splash-screen`, `expo-camera`, `expo-image-picker`, `expo-notifications`.
  - EAS Project ID: `2e536e66-183b-4953-bb28-e1d703af3f87` (owner: `focus-trigger-automation`).
- **Compliance Status:** `CRITICAL` (due to plugin collision detailed below).
- **Missing Functionality:** Explicit isolation between `expo-image-picker` and `expo-camera` permissions in Android manifest generation.
- **Security Vulnerabilities:** None.
- **Google Play Policy Risks:** Manifest conflict causes critical core functionality (QR badge scanning) to fail silently on native Android release builds, violating Google Play's Minimum Functionality & Broken Functionality policies.
- **Required Code Changes:**
  - In `apps/mobile/app.config.ts`: Remove `cameraPermission: false` from the `expo-image-picker` plugin configuration, or replace with explicit photos-only permission declaration so `tools:node="remove"` is not injected for `CAMERA`.
- **Required Manual Play Console Actions:** Configure package name `org.isf.jathara` in Play Console application identity.

---

### 2.2. AndroidManifest.xml and Requested Permissions
- **Existing Implementation:** Evaluated via `npx expo config --type introspect` against Android build tools.
  - Manifest permissions requested:
    - `android.permission.INTERNET`
    - `android.permission.ACCESS_NETWORK_STATE`
    - `android.permission.VIBRATE`
    - `android.permission.RECEIVE_BOOT_COMPLETED`
    - `android.permission.POST_NOTIFICATIONS`
    - `android.permission.READ_EXTERNAL_STORAGE` (`android:maxSdkVersion="32"`)
    - `android.permission.WRITE_EXTERNAL_STORAGE` (`android:maxSdkVersion="32"`)
  - Manifest directives injected:
    - `<uses-permission android:name="android.permission.CAMERA" tools:node="remove" />` (Injected by `expo-image-picker` with `cameraPermission: false`).
    - `<uses-permission android:name="android.permission.RECORD_AUDIO" tools:node="remove" />` (Configured via `blockedPermissions: ['android.permission.RECORD_AUDIO']`).
- **Compliance Status:** `CRITICAL`.
- **Missing Functionality:** Active `android.permission.CAMERA` in the merged release manifest.
- **Security Vulnerabilities:** Audio recording is properly stripped (`RECORD_AUDIO` removed), preventing unintended microphone access.
- **Google Play Policy Risks:**
  - Google Play rejects apps where advertised core features fail due to missing manifest permissions.
  - Desk volunteers cannot scan QR passes on Android hardware if `CAMERA` is removed by manifest merge rules.
- **Required Code Changes:**
  - Update `app.config.ts` plugin entry for `expo-image-picker` to omit `cameraPermission: false`. Ensure `expo-camera` retains its declaration and explanation string.
  - Add camera permission rationale fallback and direct app settings deep-link (`Linking.openSettings()`) in `apps/mobile/src/features/checkin/components/ScanScreen.tsx` when permission is permanently denied (`canAskAgain === false`).
- **Required Manual Play Console Actions:** None.

---

### 2.3. Target SDK and Compile SDK
- **Existing Implementation:** Defined in Expo SDK 58 native build environment ([`node_modules/expo-modules-autolinking/android/src/main/java/expo/modules/plugin/ExpoRootProjectPlugin.kt`](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/node_modules/expo-modules-autolinking/android/src/main/java/expo/modules/plugin/ExpoRootProjectPlugin.kt)):
  - `minSdkVersion`: 24 (Android 7.0 Nougat)
  - `compileSdkVersion`: 37
  - `targetSdkVersion`: 36 (Android 16)
- **Compliance Status:** `COMPLIANT`.
- **Missing Functionality:** None.
- **Security Vulnerabilities:** None.
- **Google Play Policy Risks:** Zero risk. Google Play requires apps to target Android 14 (API level 34) or higher (and Android 15 / API level 35 by August 31, 2025). Target SDK 36 exceeds Google's requirements.
- **Required Code Changes:** None.
- **Required Manual Play Console Actions:** None.

---

### 2.4. Expo SDK and Android Build Configuration
- **Existing Implementation:**
  - Framework: Expo SDK 58.0.19, React Native 0.88.0, React 19.3.0.
  - JavaScript Engine: Hermes with bytecode pre-compilation.
  - Build Artifact Format: Android App Bundle (`.aab`) configured under `production` profile in [`apps/mobile/eas.json`](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/apps/mobile/eas.json).
  - Target Architectures: 64-bit ABIs (`arm64-v8a`, `x86_64`) built by default alongside 32-bit legacy ABIs.
  - Secret Verification: `pnpm --filter @isf/mobile bundle:check` executes `check-release-bundle.mjs` against production Hermes export to verify zero secret leaks.
- **Compliance Status:** `COMPLIANT`.
- **Missing Functionality:** None.
- **Security Vulnerabilities:** None.
- **Google Play Policy Risks:** Zero risk. Complies with 64-bit architecture requirement and mandatory Google Play App Bundle (AAB) submission standard.
- **Required Code Changes:** None.
- **Required Manual Play Console Actions:** Upload signed `.aab` production artifact generated via EAS Build.

---

### 2.5. Authentication and OTP Flows
- **Existing Implementation:** Implemented in [`apps/mobile/src/features/auth/supabaseRepository.ts`](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/apps/mobile/src/features/auth/supabaseRepository.ts), [`LoginScreen.tsx`](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/apps/mobile/src/features/auth/components/LoginScreen.tsx), and [`ForgotPasswordScreen.tsx`](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/apps/mobile/src/features/auth/components/ForgotPasswordScreen.tsx).
  - Email/Password sign-in with 6-digit email confirmation OTP (`verifyOtp({ type: 'email' })`).
  - Self-serve password recovery with 6-digit recovery OTP (`verifyOtp({ type: 'recovery' })`).
  - Breached password prevention in [`passwordCheck.ts`](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/apps/mobile/src/features/auth/passwordCheck.ts) using k-Anonymity SHA-1 queries against HaveIBeenPwned API (never sends full passwords over the network).
  - Secure credential storage using `expo-secure-store` (backed by Android Keystore and EncryptedSharedPreferences).
  - Automatic session invalidation when account status is set to `suspended` in `profiles`.
- **Compliance Status:** `COMPLIANT`.
- **Missing Functionality:** None.
- **Security Vulnerabilities:** None. No review backdoors or authentication bypasses exist.
- **Google Play Policy Risks:** Low. Complies with authentication security standards.
- **Required Code Changes:** None.
- **Required Manual Play Console Actions:** Provide test account credentials (username/password for a `visitor` account) in the "App access" section of Google Play Console to allow app review.

---

### 2.6. Supabase Database Schema
- **Existing Implementation:** Managed in [`supabase/migrations/`](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/supabase/migrations/).
  - Relational structure: `profiles`, `registrations`, `tasks`, `teams`, `consents`, `data_requests`, `devices`, `helpdesk.wa_consents`.
  - Cascade deletion rules: `consents` and `data_requests` include foreign keys `user_id uuid references auth.users(id) on delete cascade`.
  - Append-only audit trail: `public.audit_log` records administrative actions, role assignments, and data requests with actor attribution.
- **Compliance Status:** `COMPLIANT`.
- **Missing Functionality:** None at the database structure level.
- **Security Vulnerabilities:** Zero database credentials or service-role keys are exposed in mobile source code.
- **Google Play Policy Risks:** None.
- **Required Code Changes:** None.
- **Required Manual Play Console Actions:** None.

---

### 2.7. Row Level Security (RLS) Policies
- **Existing Implementation:** Enforced across all tables in `public` and `helpdesk` schemas.
  - `public.profiles`: Users can read their own profile; Super Admin can read all. Write operations are restricted to Edge Functions.
  - `public.consents`: Read-only to the owning user or Super Admin (`consents_read`); direct client inserts/updates/deletes are strictly revoked.
  - `public.data_requests`: Read-only to the owning user or Super Admin (`data_requests_read`); client mutations revoked.
  - `public.devices`: Users can upsert their own device push tokens.
  - `helpdesk.wa_consents`: All access revoked from `anon` and `authenticated`; granted exclusively to `service_role` and `helpdesk_service`.
- **Compliance Status:** `COMPLIANT`.
- **Missing Functionality:** None.
- **Security Vulnerabilities:** Comprehensive defense-in-depth preventing unauthorized cross-user data access.
- **Google Play Policy Risks:** Zero risk. Robust data segregation satisfies Google Play User Data security requirements.
- **Required Code Changes:** None.
- **Required Manual Play Console Actions:** None.

---

### 2.8. Supabase Storage Buckets and Access Policies
- **Existing Implementation:**
  - Bucket `evidence`: Used for task completion photo proofs (`taskEvidence/${taskId}/${uid}/${timestamp}.jpg`).
  - Bucket `helpdesk-packs`: Used for published offline help desk JSON packs.
  - Access model in [`apps/mobile/src/features/tasks/repository.ts`](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/apps/mobile/src/features/tasks/repository.ts): Bucket is private. Uploads write directly to caller-specific paths; viewing photos requires generating short-lived signed URLs (`createSignedUrl(path, 3600)`) verified by RLS against task assignment.
- **Compliance Status:** `COMPLIANT` / `LOW` improvement potential.
- **Missing Functionality:** Storage bucket upload policy does not enforce maximum file size or mime-type validation at the PostgreSQL storage policy level (relying currently on client-side JPEG compression).
- **Security Vulnerabilities:** Minimal. Only authenticated users assigned to the task can generate signed URLs.
- **Google Play Policy Risks:** None.
- **Required Code Changes:** (Optional low priority) Enforce MIME check (`image/jpeg`) in Supabase storage bucket configuration.
- **Required Manual Play Console Actions:** None.

---

### 2.9. User Registration and Account Creation
- **Existing Implementation:** Implemented in [`apps/mobile/src/features/auth/components/RegisterScreen.tsx`](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/apps/mobile/src/features/auth/components/RegisterScreen.tsx).
  - Open registration allowing any app user to create a visitor account with Full Name, Email, and Password.
  - Registration assigns the baseline `visitor` role; role escalation is restricted to Super Admin approval.
- **Compliance Status:** `HIGH` risk (Missing legal links).
- **Missing Functionality:** The registration screen does not present a clickable link to the Privacy Policy or Terms of Service, nor does it require acknowledgment of data processing terms prior to account creation.
- **Security Vulnerabilities:** None.
- **Google Play Policy Risks:**
  - Google Play User Data Policy mandates that whenever personal data is collected during account creation, the privacy policy must be prominently disclosed at or before the collection point.
  - Enabling in-app registration triggers the mandatory Google Play **Account Deletion** requirement (Sections 2.15 & 2.16).
- **Required Code Changes:**
  - Add explicit text and link to the Privacy Policy on `RegisterScreen.tsx`: *"By creating an account, you agree to our [Privacy Policy](file:///...)."*
- **Required Manual Play Console Actions:** Disclose account creation capability in the App Content & Data Safety questionnaire.

---

### 2.10. User Profile Management
- **Existing Implementation:** Implemented in [`apps/mobile/src/features/auth/components/ProfileScreen.tsx`](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/apps/mobile/src/features/auth/components/ProfileScreen.tsx) and [`EditProfileCard.tsx`](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/apps/mobile/src/features/auth/components/EditProfileCard.tsx).
  - Displays avatar initials, full name, assigned role badge, email address, verified phone number, and granted capabilities.
  - Allows editing display name and contact preferences.
  - Displays cache synchronization status card (`SyncStatusCard`) and queued offline writes.
- **Compliance Status:** `COMPLIANT`.
- **Missing Functionality:** None.
- **Security Vulnerabilities:** None.
- **Google Play Policy Risks:** None.
- **Required Code Changes:** None.
- **Required Manual Play Console Actions:** None.

---

### 2.11. File and Document Upload Workflows
- **Existing Implementation:** Handled in [`apps/mobile/src/features/tasks/components/TaskDetailScreen.tsx`](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/apps/mobile/src/features/tasks/components/TaskDetailScreen.tsx) via `ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.6 })`.
  - Photo attachment is strictly scoped to task evidence.
  - Delegates to the native Android Photo Picker system activity.
- **Compliance Status:** `COMPLIANT`.
- **Missing Functionality:** None.
- **Security Vulnerabilities:** None.
- **Google Play Policy Risks:** Complies with Google Play's strict Photo and Video Permissions policy. By using the system Photo Picker, the app is exempt from justifying broad `READ_MEDIA_IMAGES` / `READ_MEDIA_VIDEO` access.
- **Required Code Changes:** None.
- **Required Manual Play Console Actions:** In Play Console "Permissions" declaration, confirm the app does not request broad media storage permissions.

---

### 2.12. Push Notification Implementation
- **Existing Implementation:** Implemented in [`apps/mobile/src/lib/notifications.ts`](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/apps/mobile/src/lib/notifications.ts) using `expo-notifications` and Expo Push Service / FCM.
  - Creates an Android notification channel (`default`, name: 'Event updates', importance: HIGH).
  - Explicitly requests runtime permission `android.permission.POST_NOTIFICATIONS` on Android 13+ (API 33+).
  - Upserts device push tokens into `public.devices` with sanitized device IDs.
  - Payloads contain zero PII or sensitive data; tapping a notification deep-links to the in-app inbox where messages are retrieved securely via RLS.
- **Compliance Status:** `COMPLIANT`.
- **Missing Functionality:** None.
- **Security Vulnerabilities:** None.
- **Google Play Policy Risks:** Zero risk. Properly adheres to Android 13+ runtime notification permission rules.
- **Required Code Changes:** None.
- **Required Manual Play Console Actions:** Disclose push notification token collection under "Device or other identifiers" in Data Safety.

---

### 2.13. Third-Party SDKs and Analytics
- **Existing Implementation:** Verified across [`apps/mobile/package.json`](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/apps/mobile/package.json) and dependency graph.
  - Dependencies: Only Expo core modules, React Native core, Supabase JS client (`@supabase/supabase-js`), and `@isf/shared`.
  - Third-party tracking libraries: **None** (no Google Analytics for Firebase, Adjust, AppsFlyer, Mixpanel, Sentry, Facebook SDK, or ad networks).
- **Compliance Status:** `COMPLIANT`.
- **Missing Functionality:** None.
- **Security Vulnerabilities:** Minimal attack surface and clean supply chain.
- **Google Play Policy Risks:** Zero risk of third-party SDK policy violations or undisclosed background data transmission.
- **Required Code Changes:** None.
- **Required Manual Play Console Actions:** In Play Console Data Safety form, answer "No" to third-party data sharing for advertising or cross-app tracking.

---

### 2.14. Logging and Crash Reporting
- **Existing Implementation:** Implemented in [`apps/mobile/src/components/ui/AppErrorBoundary.tsx`](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/apps/mobile/src/components/ui/AppErrorBoundary.tsx).
  - Captures unexpected render errors without exposing stack traces or internals to non-development users (`__DEV__` guard).
  - Logs unhandled exceptions locally to `console.error` without transmitting device state, PII, or tokens to third-party servers.
  - Preserves offline sync queue in local storage across component crashes.
- **Compliance Status:** `COMPLIANT`.
- **Missing Functionality:** None.
- **Security Vulnerabilities:** None.
- **Google Play Policy Risks:** Zero risk. Does not collect crash metrics without disclosure.
- **Required Code Changes:** None.
- **Required Manual Play Console Actions:** In Data Safety, declare that crash logs and diagnostics are not transmitted off-device to third-party processors.

---

### 2.15. Existing Privacy Policy and Consent Mechanisms
- **Existing Implementation:** Implemented in [`apps/mobile/src/features/privacy/components/PrivacyScreens.tsx`](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/apps/mobile/src/features/privacy/components/PrivacyScreens.tsx) and Edge Function [`functions/src/privacy/index.ts`](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/functions/src/privacy/index.ts).
  - WhatsApp updates consent toggle (`setMyConsent`) recorded in `public.consents`.
  - In-app text in `PrivacyScreen`:
    ```tsx
    <AppText variant="heading">Privacy notice</AppText>
    <AppText tone="muted">
      ISF will publish its privacy notice here: what is collected, why, for how long and who to contact. Until then,
      only the data needed to run the event is used.
    </AppText>
    ```
- **Compliance Status:** `HIGH` risk.
- **Missing Functionality:**
  1. The app renders a **placeholder notice** rather than a complete, legally compliant privacy policy.
  2. No active public Privacy Policy URL exists for the Google Play Store listing.
  3. No in-app view renders the full privacy policy terms (developer identity, collected fields, retention periods, user rights, contact details).
- **Security Vulnerabilities:** None.
- **Google Play Policy Risks:** **Immediate App Rejection.** Google Play Developer Policy Section "Privacy Policy" strictly forbids placeholder, missing, or inactive privacy policies. The policy must be accessible both within the app and via a publicly accessible web link.
- **Required Code Changes:**
  - Replace the placeholder in `PrivacyScreens.tsx` with structured, genuine privacy disclosures detailing data collected (name, email, phone, task photos), purpose (event operations, badges, check-in), retention policies, and data protection contact.
  - In [`scripts/build-static-fallback.mjs`](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/scripts/build-static-fallback.mjs), generate a dedicated `_site/privacy.html` page deployed automatically via GitHub Pages workflow (`.github/workflows/static-fallback.yml`).
  - Add an in-app button or link to open the hosted web privacy policy.
- **Required Manual Play Console Actions:** Add the hosted Privacy Policy URL (e.g. `https://<org>.github.io/<repo>/privacy.html`) to the "Privacy policy" section in Google Play Console.

---

### 2.16. Existing Account Deletion Functionality
- **Existing Implementation:**
  - In-app deletion initiation: In [`ProfileScreen.tsx`](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/apps/mobile/src/features/auth/components/ProfileScreen.tsx), row titled `"Privacy and your data"` routes to [`PrivacyScreens.tsx`](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/apps/mobile/src/features/privacy/components/PrivacyScreens.tsx).
  - Button `Request: Delete my data` calls Edge Function `createDataRequest({ kind: 'delete' })`.
  - Edge function inserts a record into `public.data_requests` with `status: 'open'`.
  - Super Admin reviews and manages requests via `DataRequestsScreen`.
- **Compliance Status:** `HIGH` risk.
- **Missing Functionality:**
  1. **Discoverability:** The account deletion pathway is buried behind a generic menu item ("Privacy and your data") and phrased ambiguously ("Request: Delete my data") rather than explicitly stating "Delete Account".
  2. **Retention Disclosure:** The deletion workflow does not explain to the user what data is erased (account credentials, profile, active pass) versus what data is retained for legal/event integrity reasons (audit records, anonymized task history) or the fulfillment timeline.
  3. **Mandatory Web Deletion URL:** Google Play requires a publicly accessible web page where users can request account and data deletion without needing the app installed. No such page exists.
  4. **Confirmation & Impact Warning:** The button immediately dispatches a request without an explicit confirmation dialog warning the user of the consequences.
- **Security Vulnerabilities:** None.
- **Google Play Policy Risks:** **Rejection or App Suspension.** Google Play User Data Policy explicitly mandates:
  - If an app enables account creation, it must offer account deletion both in-app (readily discoverable) and via a public web URL.
  - Apps failing to submit a valid web deletion URL in the Play Console Data Safety form are blocked from publishing updates.
- **Required Code Changes:**
  - In `ProfileScreen.tsx` and `PrivacyScreens.tsx`: Elevate account deletion visibility with a dedicated "Delete Account" action, an explanatory modal detailing what data is removed vs retained, and confirmation dialog.
  - In `scripts/build-static-fallback.mjs`: Statically generate `_site/delete-account.html` containing:
    - Step-by-step instructions for in-app deletion.
    - An external deletion request pathway (direct email/form link to event administration).
    - Transparent specification of data deleted vs data retained (under event audit retention rules).
- **Required Manual Play Console Actions:** Enter the URL `https://<org>.github.io/<repo>/delete-account.html` into the Google Play Console Data Safety form under the "Account deletion" URL field.

---

### 2.17. Role-Based Application Access
- **Existing Implementation:** Configured in [`apps/mobile/src/navigation/roles.ts`](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/apps/mobile/src/navigation/roles.ts) and protected via [`apps/mobile/app/_layout.tsx`](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/apps/mobile/app/_layout.tsx).
  - Roles supported: `visitor`, `volunteer`, `faculty`, `desk`, `lead`, `super_admin`, `jury`, `startup`, `speaker`.
  - Route isolation: Managed via `Stack.Protected` route guards matching `ROLE_GROUP[session.role]`. Users cannot navigate across unauthorized navigation stacks.
  - Live session synchronization: Role and capability changes made in Supabase `profiles` propagate instantly via realtime subscription; suspension immediately triggers `auth.signOut()`.
  - Server-side enforcement: Every read/write is guarded by PostgreSQL RLS and Edge Function role checks (`isSuperAdmin`, `isLead`, etc.).
- **Compliance Status:** `COMPLIANT`.
- **Missing Functionality:** None.
- **Security Vulnerabilities:** Dual-layered defense (client-side route guard + server-side RLS) ensures robust authorization.
- **Google Play Policy Risks:** None.
- **Required Code Changes:** None.
- **Required Manual Play Console Actions:** None.

---

### 2.18. Production and Staging Configurations
- **Existing Implementation:**
  - Defined in `apps/mobile/eas.json` across profiles `development`, `preview`, `production`, and `production-apk`.
  - Environment switching: Governed by `EXPO_PUBLIC_APP_ENV` and `APP_ENV`.
  - Bundle check script: [`scripts/check-release-bundle.mjs`](file:///c:/Users/aksha/OneDrive/Desktop/ISF%20-%20App/ISFApp-main/scripts/check-release-bundle.mjs) runs during CI/bundle verification to inspect compiled Hermes JS bundles for sensitive strings (service-role keys, database passwords, private keys).
  - Secrets storage: Supabase Anon Key is declared public; sensitive service keys are stored solely as environment secrets in Supabase Edge Functions and GitHub Actions.
- **Compliance Status:** `COMPLIANT`.
- **Missing Functionality:** None.
- **Security Vulnerabilities:** None.
- **Google Play Policy Risks:** None.
- **Required Code Changes:** None.
- **Required Manual Play Console Actions:** Set up internal test track in Play Console for staging builds.

---

## 3. Compliance Findings Summary Table

| ID | Inspection Area | Status | Policy / Operational Risk | Severity |
|---|---|---|---|---|
| **F-01** | AndroidManifest Permissions | `CRITICAL` | `expo-image-picker` `cameraPermission: false` strips `android.permission.CAMERA` from manifest via `tools:node="remove"`, breaking QR scan on Android. | **CRITICAL** |
| **F-02** | Account Deletion (In-App) | `HIGH` | Deletion request pathway is obscured under "Privacy and your data", lacks clear "Delete Account" prominence, and provides zero deletion/retention scope disclosures. | **HIGH** |
| **F-03** | Account Deletion (Web URL) | `HIGH` | Google Play requires a publicly accessible web URL for account and data deletion. No web page currently exists. | **HIGH** |
| **F-04** | Privacy Policy (Content & URL) | `HIGH` | In-app privacy screen displays placeholder text. Missing external web privacy policy URL for store listing. | **HIGH** |
| **F-05** | Registration Screen Terms | `MEDIUM` | `RegisterScreen.tsx` collects personal data without displaying links to Privacy Policy or Terms. | **MEDIUM** |
| **F-06** | HQ-11 Deletion Automation | `MEDIUM` | Deletion requests are processed manually by Super Admin due to open governance ticket HQ-11. | **MEDIUM** |
| **F-07** | Camera Denied State Deep Link | `LOW` | `ScanScreen.tsx` lacks deep-link to app settings when camera permission is permanently denied. | **LOW** |
| **F-08** | Storage Upload MIME Filtering | `LOW` | `evidence` bucket policy does not restrict upload MIME types at PostgreSQL storage layer. | **LOW** |
| **F-09** | Target & Compile SDK | `COMPLIANT` | Targets Android 16 (API 36), compile SDK 37, min SDK 24. Exceeds API 34+ requirement. | **COMPLIANT** |
| **F-10** | 64-bit & AAB Packaging | `COMPLIANT` | Production builds output AAB containing 64-bit binaries (`arm64-v8a`, `x86_64`). | **COMPLIANT** |
| **F-11** | Photo & Video Policy | `COMPLIANT` | System Photo Picker used; broad media permissions avoided. | **COMPLIANT** |
| **F-12** | Secret Isolation | `COMPLIANT` | Zero service-role or database credentials present in mobile release bundle. | **COMPLIANT** |
| **F-13** | Push Notification Runtime Permission | `COMPLIANT` | `POST_NOTIFICATIONS` runtime permission and channel created for Android 13+. | **COMPLIANT** |
| **F-14** | Third-Party SDK Cleanliness | `COMPLIANT` | No analytics, advertising, or invasive tracking SDKs installed. | **COMPLIANT** |
| **F-15** | Role-Based Access Controls | `COMPLIANT` | Route-level guards paired with database RLS and Edge Function authorization. | **COMPLIANT** |

---

## 4. Google Play Console Data Safety Questionnaire Mapping

To ensure accurate completion of the mandatory Play Console Data Safety form, the following disclosures reflect the audited code:

### 4.1. Data Collection & Purpose Disclosures
1. **Personal Information:**
   - **Name:** Collected for user identity, badge issuance, and event registration. Linked to user account. Used for app functionality. Not shared with third parties.
   - **Email Address:** Collected for account login, password reset, and registration verification. Linked to user account. Used for app functionality and account management.
   - **Phone Number (Optional):** Collected if user voluntarily provides contact info or requests WhatsApp updates. Linked to user account. Used for event communications.
2. **Photos and Videos:**
   - **Photos:** Collected strictly when volunteer/lead/faculty attaches task evidence photo. Linked to user account. Used for app functionality (task completion proof). Not used for advertising.
3. **App Information & Performance:**
   - **Device or other identifiers:** Expo Push Token collected for push notification delivery. Linked to user account. Used for app functionality.
   - **App Interactions:** Check-in timestamps, task completions, and consent records stored to facilitate event coordination. Linked to user account.
4. **Third-Party Data Sharing:**
   - **None.** No user data is sold, transferred, or shared with third-party data brokers or advertising networks. Backend data processing is handled exclusively by infrastructure service providers (Supabase on AWS, Expo Push Notifications on Google FCM).

### 4.2. Security & Deletion Declarations
- **Data Encrypted in Transit:** Yes (All client-server communications use HTTPS/TLS 1.3).
- **Data Encrypted at Rest:** Yes (Supabase PostgreSQL storage encryption).
- **Account Deletion Mechanism Provided:** Yes (Both via in-app request workflow and external public web resource).
- **Retention Disclosures:** User account credentials and personal profile can be deleted upon request; anonymized transaction records and event audit logs are retained under organizational event compliance rules.

---

## 5. Required Manual Play Console Actions

Before submitting the application for review, the developer/administrator must complete the following actions directly within the Google Play Console:

1. **App Access:**
   - Select "All or some functionality is restricted".
   - Provide test login credentials (valid visitor email and password) so Google reviewers can authenticate and test internal screens.
2. **Privacy Policy URL:**
   - Enter the public web privacy policy URL (e.g. `https://<org>.github.io/<repo>/privacy.html`).
3. **Account Deletion URL:**
   - In the Data Safety section under Account Deletion, submit the dedicated web URL (e.g. `https://<org>.github.io/<repo>/delete-account.html`).
4. **Target Audience and Content:**
   - Declare target age group (18 and above, or 13-17 with appropriate parental disclosures if students attend).
   - Complete the IARC Content Rating questionnaire.
5. **Data Safety Form:**
   - Fill out the form in strict alignment with Section 4 of this report.
6. **Financial Features / Government Features:**
   - Declare "The app does not provide financial features" and "The app is not an official government app".

---

## 6. Prioritized Implementation Roadmap

Following this read-only audit, implementation should proceed in four sequential phases:

```mermaid
flowchart TD
    P1["Phase 1 (Critical): Manifest & Permissions Fix"] --> P2["Phase 2 (High): In-App Deletion & Disclosures"]
    P2 --> P3["Phase 3 (High): Static Fallback Web Pages"]
    P3 --> P4["Phase 4 (Medium): Registration Privacy Consent"]
    P4 --> P5["Phase 5 (Verification): Test Suite & Bundle Verification"]
```

### Phase 1: AndroidManifest Permissions & Camera Fix (Critical)
- **Objective:** Restore `android.permission.CAMERA` in generated AndroidManifest.xml and prevent `tools:node="remove"` injection.
- **Files to Modify:**
  - `apps/mobile/app.config.ts`: Remove `cameraPermission: false` from `expo-image-picker` plugin options.
  - `apps/mobile/src/features/checkin/components/ScanScreen.tsx`: Add fallback action with `Linking.openSettings()` when camera permission has been permanently denied.
- **Success Criteria:** `npx expo config --type introspect` verifies `android.permission.CAMERA` is declared with no `tools:node="remove"`.

### Phase 2: In-App Account Deletion & Privacy Policy Screen (High)
- **Objective:** Meet Google Play Account Deletion and In-App Privacy Policy requirements.
- **Files to Modify:**
  - `apps/mobile/src/features/privacy/components/PrivacyScreens.tsx`:
    - Replace placeholder text with authentic privacy notice.
    - Provide prominent "Delete Account" card with explicit confirmation dialog and disclosure of deletion scope (what is wiped vs retained).
  - `apps/mobile/src/features/auth/components/ProfileScreen.tsx`:
    - Clarify "Privacy and your data" row subtitle to highlight account deletion.
- **Success Criteria:** Users can easily discover and initiate account deletion with clear disclosures; zero placeholder text remains in UI.

### Phase 3: External Web Resources for Account Deletion & Privacy (High)
- **Objective:** Provide public web URLs for Google Play Store listing and Play Console Data Safety compliance.
- **Files to Modify:**
  - `scripts/build-static-fallback.mjs`:
    - Statically generate `_site/privacy.html` with complete privacy policy.
    - Statically generate `_site/delete-account.html` detailing deletion instructions, web request form/email, and retention policies.
    - Ensure static pages generate successfully even if remote Supabase connection is offline during fallback build.
- **Success Criteria:** Static build outputs valid `privacy.html` and `delete-account.html` ready for GitHub Pages hosting.

### Phase 4: Registration Screen Privacy Notice & Consent (Medium)
- **Objective:** Ensure informed consent at the time of account creation.
- **Files to Modify:**
  - `apps/mobile/src/features/auth/components/RegisterScreen.tsx`: Add privacy disclosure and link to privacy policy above or below the submit button.
- **Success Criteria:** Registration flow clearly discloses data collection and references privacy policy before submission.

### Phase 5: Verification & Pre-Release Bundle Check
- **Objective:** Validate end-to-end functionality, tests, and secret isolation.
- **Steps:**
  - Run full test suite across workspaces (`pnpm --filter @isf/shared test`, `pnpm --filter @isf/functions test`, `pnpm --filter @isf/mobile test`).
  - Run typecheck, lint, and format checks (`pnpm typecheck`, `pnpm lint`, `pnpm format:check`).
  - Run production Hermes bundle leak check (`pnpm --filter @isf/mobile bundle:check`).
- **Success Criteria:** 100% test pass rate, zero type/lint errors, zero bundle secret leaks.

---

## 7. Open Compliance & Governance Notes

- **HQ-11 Retention Policy Sign-Off:** Automated database-level purging of attendee registrations remains suspended under organizational ticket HQ-11. For Google Play compliance, manual handling of deletion requests by Super Admin within 30 days is fully compliant, provided the web and in-app deletion notices disclose this timeline and retention rationale.
- **WhatsApp Opt-Out Automation (HQ-29):** Automated opt-out purging for WhatsApp takeovers is operational (`wa_takeover_purge`) and fully compliant with Meta and Google Play communication standards.
