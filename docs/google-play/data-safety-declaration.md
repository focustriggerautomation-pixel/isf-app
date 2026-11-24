# Google Play Console — Data Safety Declaration Worksheet

**Application Name:** ISF Jathara (`org.isf.jathara`)  
**Publisher:** International Startup Foundation (ISF); Play developer account: focus-trigger-automation  
**Standard:** Google Play Data Safety Policy (Updated 2025/2026)  
**Document Purpose:** Exact question-by-question mapping for completing the mandatory Data Safety form in Google Play Console.  
**Verification Status:** Verified against `@isf/mobile` dependencies, network calls, and PostgreSQL database schema.  

---

## 1. Data Collection and Security Overview

| Play Console Question | Required Response | Implementation Justification |
|---|---|---|
| **Does your app collect or share any of the required user data types?** | **Yes** | The app collects names, emails, phone numbers (optional), college/organization info, task photos, and push tokens. |
| **Is all of the user data collected by your app encrypted in transit?** | **Yes** | All network traffic between the mobile client and Supabase Edge Functions uses enforced HTTPS/TLS 1.3 encryption. |
| **Do you provide a way for users to request that their data be deleted?** | **Yes** | Both an in-app deletion request workflow and an external public web deletion URL are provided. |
| **If yes, does your app allow users to delete their account entirely?** | **Yes** | Users can request complete deletion of their login account and personal profile data. |
| **Account deletion URL** | `https://<organization>.github.io/ISFApp-main/delete-account.html` | Public web resource accessible to users who have uninstalled the app or do not have the app installed. |
| **Do you offer a way for users to request deletion of specific data without deleting their entire account?** | **Yes** | Users can toggle off WhatsApp updates, withdraw optional phone contact sharing, or file data correction requests without closing their account. |

---

## 2. Data Types Declared as COLLECTED

Below is the exhaustive list of data types collected by the ISF Jathara application. Any data type not listed in this section must be declared as **NOT COLLECTED**.

### 2.1. Personal Info

#### A. Name
- **Collected?** Yes
- **Shared?** No (Transferred to backend service provider Supabase for storage only; not shared with third parties).
- **Is this data processed ephemerally?** No (Stored in database).
- **Is this data required or optional?** Required for account registration and event attendance pass generation.
- **Why is this data collected?**
  - [x] **App functionality** (Event badge generation, check-in verification, task assignments)
  - [x] **Account management** (User profile identity)

#### B. Email Address
- **Collected?** Yes
- **Shared?** No
- **Is this data processed ephemerally?** No
- **Is this data required or optional?** Required for account creation and login.
- **Why is this data collected?**
  - [x] **App functionality** (Transactional ticket delivery, registration status)
  - [x] **Account management** (Primary authentication credential, OTP verification, password recovery)

#### C. Phone Number
- **Collected?** Yes
- **Shared?** No (Processed via Meta WhatsApp Cloud API only when user explicitly opts in or requests helpdesk takeover).
- **Is this data processed ephemerally?** No (Stored in profile and consent tables).
- **Is this data required or optional?** **Optional.** Users can create an account and attend without providing a telephone number.
- **Why is this data collected?**
  - [x] **App functionality** (Event communications, voluntary WhatsApp updates, urgent staff assistance)
  - [x] **Account management** (Contact verification)

#### D. Other Personal Info (College / Institution / Organization)
- **Collected?** Yes
- **Shared?** No
- **Is this data processed ephemerally?** No
- **Is this data required or optional?** Optional (collected during registration import or profile setup).
- **Why is this data collected?**
  - [x] **App functionality** (Student pass validation, delegation tracking, faculty team assignment)

---

### 2.2. Photos and Videos

#### Photos
- **Collected?** Yes
- **Shared?** No (Stored in private Supabase Storage bucket `evidence`).
- **Is this data processed ephemerally?** No
- **Is this data required or optional?** **Optional.** Only utilized when a volunteer or lead submits photographic proof of task completion.
- **Why is this data collected?**
  - [x] **App functionality** (Task completion verification and operational audit)
- **Permissions Note:** Captured via the modern Android Photo Picker (`expo-image-picker`). The app does **NOT** request broad storage permissions (`READ_MEDIA_IMAGES` / `READ_MEDIA_VIDEO`).

---

### 2.3. Device or Other Identifiers

#### Device or Other Identifiers (Push Notification Token)
- **Collected?** Yes
- **Shared?** **No** (Routed through Expo Push Service and Google Firebase Cloud Messaging for native delivery; FCM acts strictly as a delivery processor).
- **Is this data processed ephemerally?** No (Stored in `public.devices` to route messages).
- **Is this data required or optional?** Optional (User can deny Android 13+ `POST_NOTIFICATIONS` permission).
- **Why is this data collected?**
  - [x] **App functionality** (Delivery of operational push notifications, shift reminders, emergency alerts)

---

### 2.4. App Activity

#### App Interactions (Attendance, Check-ins, Task History)
- **Collected?** Yes
- **Shared?** No
- **Is this data processed ephemerally?** No
- **Is this data required or optional?** Required for operational staff roles; optional for general visitors.
- **Why is this data collected?**
  - [x] **App functionality** (Check-in verification, volunteer duty rosters, competition judging)

---

## 3. Data Types Declared as NOT COLLECTED

In the Google Play Console questionnaire, select **"No"** for all of the following categories:

| Category | Declared Status | Verification in Codebase |
|---|---|---|
| **Location (Precise or Approximate)** | **Not Collected** | `expo-location` is not installed; no GPS or network location permissions requested. |
| **Financial Info (Payment details, credit score, bank account)** | **Not Collected** | No in-app purchases, financial transactions, or credit card handling. |
| **Health and Fitness** | **Not Collected** | No health tracking or medical sensors used. |
| **Messages (SMS, In-app chat history)** | **Not Collected** | Helpdesk messages on WhatsApp are handled directly via WhatsApp; in-app AI answers are processed dynamically and not logged against user ad profiles. |
| **Audio Files / Recordings** | **Not Collected** | `RECORD_AUDIO` permission is explicitly blocked with `tools:node="remove"`. |
| **Files and Docs (Other than Task Photos)** | **Not Collected** | No general file system browsing or document uploads. |
| **Calendar** | **Not Collected** | No device calendar read/write permissions. |
| **Contacts** | **Not Collected** | `READ_CONTACTS` is not requested; device address book is never accessed. |
| **Web Browsing History** | **Not Collected** | No browser tracking or web history inspection. |
| **Crash Logs & Diagnostics** | **Not Collected** | Render errors caught locally by `AppErrorBoundary.tsx`; no remote crash telemetry SDK installed. |

---

## 4. Third-Party Sharing Declaration

In Google Play Console, **"Data Sharing"** specifically refers to transferring user data to a third party for advertising, data broker reselling, or cross-app tracking.

- **Does this app share user data with other companies or organizations?**  
  **Select: NO.**
- **Service Provider Exemption:** Under Google Play policy, transferring data to a cloud infrastructure vendor (such as **Supabase Inc.** for hosting or **Google Firebase Cloud Messaging / Expo** for push notification delivery) that acts strictly as a data processor under contract does not constitute "data sharing".

---

## 5. Security Practices Declaration

| Play Console Field | Value to Enter |
|---|---|
| **Data encrypted in transit** | **Yes** (All client communications require TLS 1.3 / HTTPS). |
| **Independent Security Review** | **No** (Select No unless an official third-party MASA / ISO-27001 audit has been completed by an authorized lab). |
| **Account deletion request mechanism** | **Yes** (App provides an in-app deletion workflow and an external public web page). |
| **Account deletion web link** | Provide public URL: `https://<org>.github.io/ISFApp-main/delete-account.html` |
| **Data retention disclosure** | Disclose that user credentials and personal profiles are deleted upon request, while anonymized event attendance statistics and security audit logs are retained for event governance. |

---

## 6. Pre-Submission Verification Checklist

Before publishing the Data Safety form in Play Console, verify:
- [x] Package name matches `org.isf.jathara`.
- [x] Target SDK is set to API 36 (compile SDK 37).
- [x] AndroidManifest does not contain `READ_MEDIA_IMAGES` or `READ_MEDIA_VIDEO`.
- [x] In-app privacy policy is live and accessible without login.
- [x] Web-based account deletion URL is live and publicly accessible.
- [x] Test credentials (visitor email and password) are prepared for the Google Play Review team.
