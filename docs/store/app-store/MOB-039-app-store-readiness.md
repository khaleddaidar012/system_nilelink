# MOB-039 — Apple App Store Readiness Sign-Off & Submission Ledger (`AS01`–`AS10`)

## Submission Metadata
- **Application:** NileLink Logistics (`com.nilelink.logistics`)
- **Version / Build Number:** `1.0.0` / `buildNumber: 1` (`NILELINK_IOS_BUILD_NUMBER`)
- **Policy Review Date:** `2026-12-28`
- **Build Toolchain Target (`AS01`):** **Xcode 26+ / iOS 26 SDK** (mandatory from April 28, 2026), explicitly decoupled from **Minimum Deployment Target `iOS 15.1`**.
- **Auto-Submit Policy:** **DISABLED** (`eas.json` never auto-submits to App Store Connect; every TestFlight / App Review submission is manual).
- **Automated Gate Command:** `npm --prefix mobile run verify:app-store`

---

## Acceptance Criteria Ledger (`AS01`–`AS10`)

| ID | Guideline / Criterion | Code & Config Implementation | Verification Status & Evidence |
|---|---|---|---|
| **AS01** | **Build, Signing, APNs & Xcode 26 / iOS 26 SDK** | `mobile/plugins/withAppStoreReadiness.js` & `mobile/app.config.ts` declare `com.nilelink.logistics`, APNs `aps-environment`, and Xcode 26 / iOS 26 SDK policy (April 28, 2026 deadline) cleanly separated from minimum device target `iOS 15.1`. | **CONFIG READY · BUILD ON XCODE 26+ / EAS AT UPLOAD DAY** (`verify:app-store` verifies Bundle ID, APNs, SDK policy & `eas.json` production IPA). |
| **AS02** | **App Completeness (2.1) & TestFlight Physical QA** | Shared D1 `A–H` journeys verified end-to-end (`MOB-037` `7/7` D1 PASS), zero placeholder screens, zero dead buttons, HTTPS-only `nilelinklogistics.com` backend. | **D1 E2E PASS · TESTFLIGHT PHYSICAL RUN REQUIRED** (record TestFlight build #, iPhone/iPad OS versions & 0-crash confirmation before pressing Submit for Review). |
| **AS03** | **App Review Access (2.1)** | Copy-paste English guide in `docs/store/app-store/app-review-information-guide.md` covering Guest, Customer & Staff roles with fictitious data and verifiable sign-in; credentials placed ONLY in App Store Connect App Review Information (0 passwords in Git). | **AUTOMATED PASS** (`verify:app-store` + `verify:security` = 0 secrets). |
| **AS04** | **Native Mobile Utility (4.2)** | Hardware Camera document scan & 4-corner edge crop (`MOB-024`), persistent resumable Offline Upload Queue (`MOB-013`/`MOB-025`), `nilelink://` deep links (`MOB-016`), biometric Face ID (`MOB-006`), and graceful permission-denial fallbacks + Reviewer Demo Video script. | **AUTOMATED PASS · ATTACH 30–60s IPHONE RECORDING IF REQUESTED**. |
| **AS05** | **Privacy Policy, App Privacy Details & ATT (5.1)** | Live public EN/AR Privacy Policy linked in-app (`Settings`) & App Store Connect; `docs/store/app-store/app-privacy-details.json` matches `MOB-040`; `NSPrivacyTracking: false`, zero IDFA, `NSUserTrackingUsageDescription` stripped (ATT not applicable — zero tracking). | **AUTOMATED PASS** (`verify:app-store` enforces zero `NSUserTrackingUsageDescription` & App Privacy parity). |
| **AS06** | **Third-Party SDKs & `PrivacyInfo.xcprivacy`** | Valid Apple XML `mobile/ios/NileLinkLogistics/PrivacyInfo.xcprivacy` + `app.config.ts` `ios.privacyManifests` + `withAppStoreReadiness.js` Xcode resource registration declaring `CA92.1`, `C617.1`, `35F9.1`, `E174.1` and zero tracking. | **AUTOMATED PASS** (regenerate Xcode Privacy Report in Organizer after any native camera/notification/analytics package upgrade). |
| **AS07** | **In-App Account Deletion (5.1.1(v))** | Real permanent deletion inside `Account -> Settings -> Delete Account` (`DeleteAccountScreen.tsx` -> `POST /api/auth/account-deletion`) + shared web impact & timeline disclosure + public `/en/delete-account` (not logout or temporary deactivation). | **AUTOMATED PASS** (`MOB-040` `3/3` D1 PASS + `verify:app-store` checks screen & API routes). |
| **AS08** | **Bilingual Camera & Face ID Purpose Strings (5.1.1)** | Specific Arabic (`mobile/src/i18n/native/ar.json`) AND English (`en.json` + `Info.plist`) descriptions for `NSCameraUsageDescription`, `NSFaceIDUsageDescription`, `NSPhotoLibraryUsageDescription`; requested strictly in-context with File Picker & Password fallbacks tested. | **AUTOMATED PASS** (`verify:app-store` verifies non-empty AR & EN strings for Camera, Face ID & Photo Library). |
| **AS09** | **Optional Notifications & Zero Sensitive Payload (4.5.4)** | `NileLinkNotificationDelegate.swift` requests ONLY standard `.alert`, `.sound`, `.badge` (never `.criticalAlert`); denying permission never blocks app use; push payloads carry generic summaries without confidential shipment/invoice amounts and re-verify session/tenant on tap; zero unsolicited marketing pushes. | **AUTOMATED PASS** (`verify:sound` + `verify:app-store` + `MOB-041` tests PASS). |
| **AS10** | **Metadata Accuracy, Export Compliance, Licensing & 3.1.3(e) (2.3 / 5.2)** | `docs/store/app-store/store-listing-bilingual.md` matches shipped `v1.0.0`, `ITSAppUsesNonExemptEncryption = false`, `NSAllowsArbitraryLoads = false`, 12 EN/AR `1290×2796` screenshots + opaque `1024×1024` icon (`MOB-036`), font/sound/icon rights documented, and **Guideline 3.1.3(e)** physical freight services explanation included. | **AUTOMATED PASS** (`verify:app-store` + `verify:store-assets` + `verify:sound` PASS). |

---

## Third-Party Native SDK Privacy Audit (`AS06`)
| Package | Native iOS Impact | Privacy Manifest Status |
|---|---|---|
| `react-native` `0.88.2` / Hermes | Core runtime (`UserDefaults`, `FileTimestamp`, `SystemBootTime`) | Ships upstream Apple-compliant privacy manifest |
| `expo` `~58.1.5` & `expo-constants` | Expo SDK 58 core runtime | Ships upstream privacy manifest |
| `expo-notifications` `~58.1.12` | Standard APNs registration & local presentation | Zero tracking; no critical alerts |
| `expo-local-authentication` `~58.0.3` | Hardware Face ID / Touch ID (`LocalAuthentication`) | Zero biometric data leaves Secure Enclave |
| `expo-audio` `~58.0.12` | Audio playback preview in Settings | Zero microphone recording requested |
| `expo-splash-screen` `~58.0.16` | Native light/dark launch splash screen | Zero data collection; ships upstream privacy manifest |
| `@react-native-async-storage/async-storage` `2.2.0` | Local non-secret app container storage | `FileTimestamp` / `UserDefaults` covered in `PrivacyInfo.xcprivacy` |
| `react-native-svg` / `react-native-safe-area-context` | UI vector icons & safe areas | Zero data collection |

> **Action on Dependency Updates:** Whenever any native iOS dependency is upgraded, archive with Xcode 26+, run **Product -> Generate Privacy Report**, and verify zero missing Required Reason API declarations or invalid SDK signatures before uploading to TestFlight.

## Pre-Submission TestFlight & App Store Connect Checklist (Day of Upload)
1. Re-check [Apple Upcoming Requirements](https://developer.apple.com/support/upcoming-requirements/) and [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/) on submission day.
2. Run `npm --prefix mobile run eas:ios:prod` (runs `verify:sound`, `verify:security`, `verify:store-assets`, and `verify:app-store` automatically before building signed `.ipa` on Xcode 26+ / iOS 26 SDK).
3. Upload processed build to **TestFlight** -> test Journeys `A–H`, Face ID denial -> password, Camera denial -> File Picker, Offline upload resume, `nilelink://` deep links, and `Stamp-362622.wav` on physical iPhone & iPad.
4. Paste `app-review-information-guide.md` + vault sandbox passwords ONLY into **App Review Information**, verify **App Privacy** matches `app-privacy-details.json`, confirm **Export Compliance** (`false`), and manually submit for App Review (note: Apple Review approval is an external decision separate from submission readiness).
