# MOB-038 — Google Play Readiness Sign-Off & Submission Ledger (`GP01`–`GP10`)

## Submission Metadata
- **Application:** NileLink Logistics (`com.nilelink.logistics`)
- **App Version / Version Code:** `1.0.0` / `versionCode: 1` (monotonic increment enforced via `NILELINK_ANDROID_VERSION_CODE`)
- **Policy Review Date:** `2026-12-28`
- **Publisher Account Type:** *[Record at Play Console sign-off: Organization (D-U-N-S verified) OR Personal (post-Nov 13, 2023 -> 12+ opted-in testers × 14 consecutive days required)]*
- **Auto-Submit Policy:** **DISABLED** (`eas.json` targets `internal` track only on manual submit; CI never auto-publishes).
- **Automated Gate Command:** `npm --prefix mobile run verify:google-play`

---

## Acceptance Criteria Ledger (`GP01`–`GP10`)

| ID | Criterion | Code & Config Implementation | Verification Status & Evidence |
|---|---|---|---|
| **GP01** | **Publisher Identity & Closed Testing Eligibility** | `eas.json` pins manual `internal` track first (no auto-production publish). Submission gate records publisher account type (Organization vs Personal post-Nov 13, 2023 requiring **12+ continuously opted-in testers for 14 days** before Production access). | **CONFIG READY · CONSOLE SIGN-OFF REQUIRED ON UPLOAD DAY** (record Play Console verification badge & closed-track eligibility screenshot at submission). |
| **GP02** | **Target SDK (`targetSdk 36` / Android 16)** | `mobile/plugins/withGooglePlayReadiness.js` & `mobile/app.config.ts` pin **`compileSdkVersion = 36`**, **`targetSdkVersion = 36`** (meets Play's August 31, 2026 API 36 mandate), explicitly decoupled from **`minSdkVersion = 24`** (Android 7.0). | **AUTOMATED PASS** (`verify:google-play` verifies `targetSdk === 36`, `compileSdk === 36`, `minSdk === 24`, `targetSdk > minSdk`). |
| **GP03** | **Signed AAB, Package ID & Play App Signing** | `eas.json` production Android profile builds **`app-bundle` (`.aab`)** with final package **`com.nilelink.logistics`** and monotonic integer `versionCode`. Upload key managed exclusively in EAS Credentials + Play App Signing (never in repo). | **AUTOMATED PASS** (`verify:google-play` + `verify:security` = 0 secrets; verify install + versionCode upgrade via Play Internal Testing track). |
| **GP04** | **Stability, 16 KB Memory Page Sizes & Pre-Launch** | `withGooglePlayReadiness.js` enforces **NDK r27 (`27.1.12297006`)**, `android:extractNativeLibs="false"`, and `packagingOptions.jniLibs.useLegacyPackaging = false` on RN `0.76.6` / Expo `52` (16 KB ELF aligned). | **CONFIG & DEPENDENCY AUDIT PASS** (run `verify-google-play.mjs --aab <file.aab>` on EAS `.aab` + review Play Console Pre-launch report & 2–3 GB low-RAM device resume test). |
| **GP05** | **Data Safety Form & Privacy Parity (`MOB-040`)** | Machine-readable `docs/store/google-play/data-safety-declaration.json` matches `MOB-040` inventory & public `/en/privacy` + `/ar/privacy` pages; `usesCleartextTraffic="false"` & `AD_ID` blocked. | **AUTOMATED PASS** (`verify:google-play` cross-checks `data-safety-declaration.json`, public privacy routes & zero cleartext traffic). |
| **GP06** | **In-App & Public Web Account Deletion (`MOB-040`)** | Verified in-app (`Settings -> Delete Account`) AND unauthenticated public web URLs (`https://nilelinklogistics.com/en/delete-account` & `/ar/delete-account`) usable even after app uninstall. | **AUTOMATED PASS** (`MOB-040` `3/3` D1 tests PASS + `verify:google-play` verifies both routes exist and match manifest). |
| **GP07** | **Minimal Permissions (No Gallery/SMS/Contacts/AD_ID)** | `app.config.ts` & `AndroidManifest.xml` allow ONLY `INTERNET`, `POST_NOTIFICATIONS`, `VIBRATE`, `USE_BIOMETRIC`, `USE_FINGERPRINT`, and optional `CAMERA` (`required="false"`). Explicitly strips `READ_MEDIA_*`, `READ_EXTERNAL_STORAGE`, `READ_SMS`, `READ_CONTACTS`, `ACCESS_*_LOCATION`, `AD_ID`, and `ACCESS_NOTIFICATION_POLICY` via `tools:node="remove"`. | **AUTOMATED PASS** (`verify:google-play` fails on any forbidden permission in `app.config.ts` or `AndroidManifest.xml`). |
| **GP08** | **Android 13+ Notifications & `Stamp-362622.wav` (`MOB-041`)** | `POST_NOTIFICATIONS` requested in-context via `NotificationPermissionPrimer` on API 33+; 3 versioned channels in `NileLinkNotificationChannels.kt` bound to `res/raw/stamp_362622.wav`; denying permission keeps in-app Notifications inbox functional. | **AUTOMATED PASS** (`verify:sound` SHA-256 PASS + `MOB-041` tests PASS; physical Android 13–16 sound & settings-change verification recorded before production promotion). |
| **GP09** | **Reviewer App Access Instructions (English)** | Copy-paste English guide in `docs/store/google-play/app-access-reviewer-guide.md` covering Guest, Customer, and Staff flows with isolated demo accounts requiring zero employee phone or personal rotating OTP; zero passwords committed in repo. | **AUTOMATED PASS** (`verify:google-play` checks guide completeness & zero committed credentials). |
| **GP10** | **Bilingual Store Listing, Assets & Rating (`MOB-036`)** | `docs/store/google-play/store-listing-bilingual.md` validates exact EN & AR title (`<= 30`), short description (`<= 80`), full description (`<= 4,000`), `No ads`, `18+ Business`, `Everyone` rating, and `MOB-036` 512 icon + 1024×500 Feature Graphic + 12 Android 1080×1920 screenshots. | **AUTOMATED PASS** (`verify:google-play` + `verify:store-assets` validate all dimensions, char limits & zero unshipped feature claims). |

---

## Pre-Upload Physical Device & Play Console Checklist (Day of Upload)
1. Confirm Play Console API target table still matches `targetSdk 36` (Android 16) on upload date.
2. Run `npm --prefix mobile run eas:android:prod` to generate signed production `.aab` (never auto-submitted).
3. Run `node mobile/scripts/verify-google-play.mjs --aab <downloaded.aab>` to verify 16 KB alignment & manifest inside the built bundle.
4. Upload `.aab` to **Internal Testing** track first -> verify fresh install + upgrade over previous `versionCode` + Pre-launch report (0 crashes/ANRs) + low-RAM resume + hardware camera/biometric/FCM `Stamp-362622.wav` check.
5. Paste `app-access-reviewer-guide.md` + vault demo credentials into **App Access**, paste `data-safety-declaration.json` answers into **Data Safety**, attach `https://nilelinklogistics.com/en/privacy` and `https://nilelinklogistics.com/en/delete-account`, and verify publisher closed-testing requirement (`GP01`) before promoting to Production.
6. Note: Google Play approval is an external review decision separate from submission readiness; re-run `verify:google-play` whenever SDK, permissions, or collected data types change.
