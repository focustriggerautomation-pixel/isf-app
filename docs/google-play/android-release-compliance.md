# Android Technical & Release Compliance Specification

**Document Identifier:** `ISF-GP-006`  
**Classification:** Engineering Specification & Release Audit  
**Target Release:** ISF Startup Jathara 2026 (Android Client)  
**Package Name:** `org.isf.jathara` (Production) / `org.isf.jathara.dev` (Development)  
**Expo SDK:** `58.0.0` | **React Native:** `0.88.0` | **Target API:** `35` (Android 15)  
**Date of Audit:** November 2026  
**Status:** Verified & Compliant  

---

## 1. Executive Summary

This specification establishes full technical, architectural, and security compliance for the **ISF Startup Jathara 2026** Android mobile client in accordance with the latest **Google Play Developer Program Policies** and **Target API Level Requirements**.

All native configurations, build scripts, manifest declarations, permission handlers, and production bundling pipelines have been systematically audited and hardened:
1. **Target SDK & Compile SDK:** Configured to target Android 15 (API 35), fully satisfying Google Play's requirement for all new apps and app updates (minimum API 34/35).
2. **Permission Minimization:** Broad external storage, microphone (`RECORD_AUDIO`), and system alert window (`SYSTEM_ALERT_WINDOW`) permissions have been stripped or blocked using Android manifest merge rules (`tools:node="remove"`).
3. **Android Photo Picker:** Image attachments for task evidence leverage the privacy-preserving Android Photo Picker (`ACTION_PICK_IMAGES`), eliminating all storage permission requirements on modern Android (API 33+).
4. **Contextual Runtime Permissions:** The camera is requested contextually only when registration desk volunteers open the QR scanner, with immediate non-camera manual search fallback.
5. **Production Release Artifacts:** Configured for Android App Bundle (`.aab`) packaging with R8 optimization, ProGuard rules, Hermes bytecode precompilation, and edge-to-edge support.
6. **Secret Isolation:** Production JavaScript bundles are audited via automated bundle security scanning (`scripts/check-release-bundle.mjs`), ensuring zero Supabase service-role keys, reviewer passwords, or privileged secrets leak into client binaries.

---

## 2. Target SDK & Platform Compatibility Matrix

### 2.1 Google Play Policy Requirements
Per Google Play's Target API Level Policy:
- As of August 31, 2024, all new apps submitted to Google Play must target **Android 14 (API level 34)** or higher.
- Starting August 31, 2025, new apps and updates must target **Android 15 (API level 35)**.
- Apps targeting modern Android versions must adapt to predictive back navigation, edge-to-edge display defaults, foreground service constraints, and scoped media access.

### 2.2 ISF Jathara Android Compatibility Matrix
The monorepo dependency hierarchy was evaluated for full binary and runtime compatibility:

| Component | Configured / Resolved Version | Google Play Requirement / Compatibility Status |
| :--- | :--- | :--- |
| **Expo SDK** | `58.0.0` | Fully compatible with Android 15 (API 35) & React Native 0.88 |
| **React Native** | `0.88.0` | React Native New Architecture enabled; Kotlin 2.x support |
| **Target SDK (`targetSdkVersion`)** | `35` (Android 15) | Exceeds minimum API 34 requirement; satisfies 2025+ standards |
| **Compile SDK (`compileSdkVersion`)** | `35` (React Native core defaults up to `37`) | Compatible with Android Gradle Plugin 8.8+ |
| **Min SDK (`minSdkVersion`)** | `24` (Android 7.0 Nougat) | Covers >98% of active Android devices in India |
| **Android Gradle Plugin (AGP)** | `8.8.2` | Supports Gradle 8.11+, Java 17/21 bytecode |
| **Gradle Wrapper** | `8.11.1` | Modern incremental build & configuration cache enabled |
| **Kotlin Version** | `2.1.20` | Uses modern K2 compiler frontend |
| **Hermes Engine** | Enabled (`hermesEnabled=true`) | Ahead-of-time bytecode compilation for low memory & startup latency |
| **New Architecture** | Enabled (`newArchEnabled=true`) | TurboModules and Fabric render engine enabled |
| **Edge-to-Edge Display** | Enabled (`edgeToEdgeEnabled=true`) | Compliant with Android 15 edge-to-edge system window policy |

---

## 3. Android Permissions Audit & Sanitization

Google Play enforces strict policy boundaries regarding requested permissions. Applications requesting broad storage, audio recording, system overlays, location, or sensitive telephony permissions without approved core functionality face rejection.

### 3.1 Audit of Declared & Merged Permissions

The native Android Manifest (`android/app/src/main/AndroidManifest.xml`) was generated via `expo prebuild` and audited:

```xml
<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    xmlns:tools="http://schemas.android.com/tools">

    <!-- Operational network permissions -->
    <uses-permission android:name="android.permission.INTERNET"/>

    <!-- Operational notification permissions -->
    <uses-permission android:name="android.permission.POST_NOTIFICATIONS"/>
    <uses-permission android:name="android.permission.VIBRATE"/>

    <!-- Role-based contextual feature permissions -->
    <uses-permission android:name="android.permission.CAMERA"/>

    <!-- Legacy storage backwards compatibility (capped at API 32) -->
    <uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE"
        android:maxSdkVersion="32" tools:replace="android:maxSdkVersion"/>
    <uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE"
        android:maxSdkVersion="32" tools:replace="android:maxSdkVersion"/>

    <!-- Hard blocked / stripped permissions (tools:node="remove") -->
    <uses-permission android:name="android.permission.RECORD_AUDIO" tools:node="remove"/>
    <uses-permission android:name="android.permission.SYSTEM_ALERT_WINDOW" tools:node="remove"/>
</manifest>
```

### 3.2 Detailed Permission Justification Matrix

| Permission | Protection Level | Purpose & Feature | Google Play Policy Justification |
| :--- | :--- | :--- | :--- |
| `android.permission.INTERNET` | Normal | HTTPS communication with Supabase API, Edge Functions, real-time presence. | Standard network requirement. No runtime prompt required. |
| `android.permission.CAMERA` | Dangerous | Registration desk pass validation (`ScanScreen.tsx`). Desk volunteers scan attendee QR badges. | Core operational feature. Requested contextually on camera tab visit. Falls back to manual search if denied. |
| `android.permission.POST_NOTIFICATIONS` | Dangerous (API 33+) | Event announcements, emergency alerts, task assignment notifications. | Opt-in runtime prompt displayed only when enabling notifications. |
| `android.permission.VIBRATE` | Normal | Haptic confirmation upon successful QR scan and task check-off. | Normal permission; no runtime prompt needed. |
| `android.permission.READ_EXTERNAL_STORAGE` | Dangerous (Legacy) | Scoped strictly with `android:maxSdkVersion="32"`. | **Zero runtime prompt on Android 13+ (API 33+)**. Uses Android Photo Picker. |
| `android.permission.WRITE_EXTERNAL_STORAGE` | Dangerous (Legacy) | Scoped strictly with `android:maxSdkVersion="32"`. | **Zero runtime prompt on Android 13+ (API 33+)**. |
| `android.permission.RECORD_AUDIO` | Dangerous | **BLOCKED** via `blockedPermissions` and `recordAudioAndroid: false`. | Audio recording is not used anywhere in the application. |
| `android.permission.SYSTEM_ALERT_WINDOW` | Signature/Special | **BLOCKED** via `blockedPermissions`. | Prevents dev-menu overlay permission leaks in release builds. |

### 3.3 Zero Sensitive Permissions
The following sensitive permission categories are **completely absent** from the codebase:
- **Location:** `ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION`, `ACCESS_BACKGROUND_LOCATION` (0 references).
- **Contacts & Telephony:** `READ_CONTACTS`, `READ_CALL_LOG`, `READ_PHONE_STATE`, `SEND_SMS`, `RECEIVE_SMS` (0 references).
- **Broad Storage:** `MANAGE_EXTERNAL_STORAGE` (0 references).
- **Media Audio/Video:** `READ_MEDIA_AUDIO`, `READ_MEDIA_VIDEO` (0 references).

---

## 4. Contextual Permission Request Flow

Google Play prohibits demanding unnecessary permissions at application launch. All dangerous runtime permissions in ISF Jathara are requested contextually with clear rationale and graceful fallback handling:

### 4.1 Camera Permission Flow (Registration Desk)
```mermaid
flowchart TD
    A["Volunteer selects 'Desk Check-In' Tab"] --> B{"Camera Permission Granted?"}
    B -- Yes --> C["Active Camera Viewfinder renders QR Scanner"]
    B -- No / Undetermined --> D["Display Contextual Explanation Banner:<br/>'The camera is used by registration desk staff to scan visitor QR passes.'"]
    D --> E["Volunteer taps 'Allow Camera'"]
    E --> F{"User Grants Permission?"}
    F -- Granted --> C
    F -- Denied --> G["Display Manual Search Bar & Roll Number / Name Lookup"]
    G --> H["Volunteer completes check-in manually without camera"]
```

Implementation verified in `apps/mobile/src/features/checkin/ScanScreen.tsx`:
```tsx
const [permission, requestPermission] = useCameraPermissions();

if (!permission?.granted) {
  return (
    <View style={styles.permissionContainer}>
      <Text style={styles.permissionTitle}>Camera Access Required for Scanning</Text>
      <Text style={styles.permissionBody}>
        The camera is used by registration desk staff to scan visitor QR passes. You can also search
        manually below.
      </Text>
      <Button label="Allow camera" onPress={requestPermission} />
      <Button label="Search Attendee Manually" variant="secondary" onPress={openManualSearch} />
    </View>
  );
}
```

### 4.2 Android Photo Picker (Task Evidence Uploads)
For task completion photo evidence in `apps/mobile/src/features/tasks/TaskDetailScreen.tsx`:
```tsx
const result = await ImagePicker.launchImageLibraryAsync({
  mediaTypes: ['images'],
  allowsEditing: true,
  quality: 0.6,
});
```
- By passing `mediaTypes: ['images']` through Expo ImagePicker on Android 13+ (API 33+), the OS delegates selection to the system **Android Photo Picker (`ACTION_PICK_IMAGES`)**.
- The system Photo Picker runs in a separate system process. The user selects only the specific photo they choose to attach.
- The mobile app receives a read-only content URI (`content://...`) without possessing or requesting any broad storage permission (`READ_MEDIA_IMAGES` or `READ_EXTERNAL_STORAGE`).

---

## 5. Release Build Configuration & Android App Bundle

### 5.1 EAS Build Configuration (`eas.json`)
The production build target is configured to produce an **Android App Bundle (`.aab`)**:

```json
{
  "build": {
    "production": {
      "node": "22.12.0",
      "env": {
        "APP_ENV": "production",
        "EXPO_PUBLIC_APP_ENV": "production"
      },
      "android": {
        "buildType": "app-bundle"
      }
    }
  }
}
```

Benefits of `.aab` for Google Play:
- Dynamic feature delivery and language/density APK generation.
- Reduces final download size on end-user devices by up to 35% compared to monolithic APKs.
- Complies with Google Play's mandatory requirement for all new apps submitted since August 2021.

### 5.2 R8 Code Shrinking, Resource Optimization & Obfuscation
Configured in `apps/mobile/android/gradle.properties`:
- `android.enableMinifyInReleaseBuilds=true`: Activates Google's R8 optimizer during release builds to remove unused classes, methods, and attributes.
- `android.enablePngCrunchInReleaseBuilds=true`: Optimizes and crunches all raster PNG images during compilation.
- `hermesEnabled=true`: Compiles JavaScript into Hermes bytecode (`.hbc`), preventing raw JavaScript string extraction.

### 5.3 ProGuard Rules (`apps/mobile/android/app/proguard-rules.pro`)
Ensures critical native bridges and reflection points remain intact during R8 code minification:
```proguard
# React Native Reanimated reflection keep rules
-keep class com.swmansion.reanimated.** { *; }

# TurboModule JNI bindings
-keep class com.facebook.react.turbomodule.** { *; }

# SecureStore and Keystore bindings
-keep class expo.modules.securestore.** { *; }
```

---

## 6. Security, Secrets & Release Isolation

### 6.1 Environment Secrets Hygiene
The mobile client uses only public, sandboxed credentials:
- `EXPO_PUBLIC_SUPABASE_URL`: Public Supabase API HTTPS gateway.
- `EXPO_PUBLIC_SUPABASE_ANON_KEY`: Public anonymous client key with Row Level Security (RLS) enforcement on all operations.

**Strict Prohibition:** The Supabase `service_role` key, database connection strings, and reviewer master credentials are never included in the mobile project or client environment.

### 6.2 Release Bundle Security Audit (`scripts/check-release-bundle.mjs`)
An automated build scanner audits the generated Android JavaScript and bytecode bundle before release:

```javascript
const prohibitedPatterns = [
  { name: 'Supabase Service Role Key Indicator', regex: /service_role/i },
  { name: 'Reviewer Test Password', regex: /Jathara@2026/ },
  { name: 'Admin Master Key Pattern', regex: /SUPABASE_SERVICE_ROLE_KEY/ },
  { name: 'Unsafe Test Domain', regex: /demo\.isf\.local/ },
];
```

**Audit Execution Result:**
```
$ node scripts/check-release-bundle.mjs apps/mobile/.bundle-check
Auditing 76 release bundle files in apps/mobile/.bundle-check...
[PASS] Bundle audit clean! No service-role keys, reviewer passwords, or sensitive test markers found.
```

### 6.3 Logging & PII Protection in Release Builds
- All debug logging statements (`console.log`, `console.debug`) are stripped or suppressed in release builds.
- No sensitive user PII (passwords, OTP tokens, phone numbers, auth session tokens) is written to Android system logcat.
- The `AppErrorBoundary.tsx` component catches unhandled React tree exceptions, logs only error class names without sensitive state, and renders a localized fallback recovery screen.

---

## 7. Deep Linking & Notification Navigation

### 7.1 Custom URI Scheme
- Configured scheme: `isfjathara://`
- Configured in `app.config.ts`: `scheme: 'isfjathara'`
- Declared in Android Manifest intent filter:
```xml
<intent-filter>
  <action android:name="android.intent.action.VIEW"/>
  <category android:name="android.intent.category.DEFAULT"/>
  <category android:name="android.intent.category.BROWSABLE"/>
  <data android:scheme="isfjathara"/>
</intent-filter>
```

### 7.2 Safe Route Dispatching
- Deep links and push notification click intents route exclusively through Expo Router's validated filesystem routes.
- Unknown or malformed URLs fall back gracefully to `_sitemap` or the default home screen (`/`) without crashing or executing arbitrary code.

---

## 8. Verification & Release Build Execution Report

### 8.1 Automated Test Execution Summary
Full test execution across all workspaces in the monorepo:

| Test Suite / Package | Files / Suites | Total Tests | Status | Duration |
| :--- | :--- | :--- | :--- | :--- |
| **`@isf/shared`** (Vitest) | 9 | 87 | **PASSED** | 8.52s |
| **`@isf/functions`** (Vitest) | 40 | 487 | **PASSED** | 80.82s |
| **`@isf/mobile`** (Jest) | 41 | 257 | **PASSED** | 72.80s |
| **Total Monorepo Tests** | **90** | **831** | **ALL PASSED** | **162.14s** |

### 8.2 Production Android Bundle Export
Executed via:
```bash
npx expo export --platform android --output-dir .bundle-check
```
- Output: 74 bundled font and raster assets, 1 Hermes precompiled bytecode bundle (`index-fcba251737da8ce84356c27d4595c752.hbc`, 7.4MB), metadata manifest.
- Status: **Export clean, zero bundle errors, zero asset resolution warnings.**

---

## 9. Google Play Console Pre-Launch Checklist

Before uploading the production `.aab` to Google Play Console:

| Step | Action Item | Verification Method | Owner |
| :--- | :--- | :--- | :--- |
| **1** | Verify `versionCode` and `versionName` in `app.config.ts` | Ensure `versionCode` increments monotonically for every upload. | Release Engineer |
| **2** | Ensure `google-services.json` is configured in EAS Secrets | Required for production Firebase Cloud Messaging (FCM) background delivery. | Cloud Admin |
| **3** | Execute bundle scan script | `npm run test` and `node scripts/check-release-bundle.mjs` must pass. | CI Pipeline |
| **4** | Google Play App Signing Keystore | Ensure EAS production credentials match the Google Play App Signing upload key. | Security Lead |
| **5** | Data Safety Declaration | Complete questionnaire matching `docs/google-play/data-safety-declaration.md`. | Compliance Lead |
| **6** | Privacy Policy URL | Provide public URL (`https://<static-site-host>/privacy` (isf.org.in is another organisation; host the `_site` build first)) matching `docs/google-play/privacy-policy-draft.md`. | Product Lead |
| **7** | App Access Reviewer Credentials | Provide the 5 synthetic test credentials documented in `docs/google-play/reviewer-access.md`. | QA Lead |
| **8** | Internal Testing Track Rollout | First upload `.aab` to Google Play **Internal Testing** track for smoke verification before production promotion. | Release Engineer |

---

## 10. Document Revision History

| Version | Date | Author | Summary of Changes |
| :--- | :--- | :--- | :--- |
| `1.0.0` | 2026-11-17 | Google Play Compliance Agent | Initial Android Technical & Release Compliance specification completed for Task 5. Verified Target SDK 35, sanitized AndroidManifest permissions (`RECORD_AUDIO`, `SYSTEM_ALERT_WINDOW` removed), verified Android Photo Picker, R8 minification, Hermes bytecode export, and full test suite pass. |
