# ADR-001 — Mobile Framework Decision & Environment Architecture (MOB-001)

- **Status:** Accepted
- **Date:** 2026-12-26
- **Scope:** NileLink Logistics Mobile Application (`iOS` & `Android`, shared codebase under `mobile/`)

## 1. Context

NileLink Logistics requires a single mobile application for Guests, Customers, and Staff (including authorized Accounting workflows) on both **iOS** and **Android**, connected exclusively to the existing NileLink Cloudflare Workers + D1 backend (`https://nilelinklogistics.com`) without duplicating accounts or creating a separate mobile database.

## 2. Framework Decision: React Native 0.76 + Expo SDK 52 (TypeScript)

We selected **React Native + Expo (Managed/CNG with custom native config plugins)** over native dual-codebase Swift/Kotlin or Flutter for the following verified engineering criteria:

| Requirement | Evaluation with Expo / React Native |
|---|---|
| **Camera & Document Scanning (MOB-024/025)** | Mature native access via `expo-camera`, `expo-image-manipulator`, and custom native plugins when edge-detection is added, with consistent permission primers on iOS & Android. |
| **Biometrics (MOB-006)** | Native Face ID / Touch ID / Android BiometricPrompt support via `expo-local-authentication` with OS fallback policies. |
| **Secure Storage (MOB-005)** | Hardware-backed iOS Keychain & Android Keystore storage via `expo-secure-store` (zero secrets in plain storage). |
| **Arabic RTL & English LTR (MOB-003/029)** | First-class RTL layout control (`I18nManager`, directional flexbox, explicit Latin numerals for financial/reference figures) plus instant locale switching. |
| **Push Notifications & Custom Sound (MOB-015/041)** | Full control over Android `res/raw/stamp_362622.wav`, versioned `NotificationChannel` creation (`NileLinkNotificationChannels.kt`), and iOS `Stamp-362622.wav` bundle + `UNUserNotificationCenterDelegate` (`NileLinkNotificationDelegate.swift`) via `withNileLinkNotificationSound.js` config plugin. |
| **Shared TypeScript Contracts (MOB-002)** | Same TypeScript language and validation conventions as the Next.js + Cloudflare D1 backend, minimizing contract drift. |
| **Daily UI Review Velocity** | Local Expo Web preview (`npm run preview:web` on `http://localhost:8181/`) enables fast visual review without triggering cloud APK builds on every UI edit. |

## 3. Environment Separation & Security Rules

| Environment | `NILELINK_APP_ENV` | Android Package | iOS Bundle ID | Default API Base URL |
|---|---|---|---|---|
| **Staging / Preview** | `staging` | `com.nilelink.logistics.staging` | `com.nilelink.logistics.staging` | `https://staging.nilelinklogistics.com` *(EAS `preview` explicitly targets live HTTPS API only for read/push testing with non-destructive isolation)* |
| **Production** | `production` | `com.nilelink.logistics` | `com.nilelink.logistics` | `https://nilelinklogistics.com` |

### Enforced Guardrails

1. **HTTPS & Host Allowlist (`mobile/src/config/environment.ts`):** Every non-local API URL MUST use `https:` and match the approved allowlist (`nilelinklogistics.com`, `staging.nilelinklogistics.com`).
2. **Zero Server Secrets in Client Bundles (`mobile/scripts/verify-bundle-security.mjs`):** Automated CI and pre-build checks guarantee zero Cloudflare D1 IDs/tokens, R2 keys, JWT secrets, MongoDB URIs, or FCM/APNs private keys exist in mobile source code or exported bundles.
3. **Browser Preview Isolation:** Local browser preview (`http://localhost:8181/`) disables native push/login forms (`DeviceLink.web.tsx`, `expoNotificationsRuntime.web.ts`) and keeps diagnostics probes strictly isolated from production writes.
4. **Diagnostics Visibility (`mobile/src/screens/DiagnosticsScreen.tsx`):** Displays app version, Android `versionCode`, iOS `buildNumber`, active environment, bundle/package IDs, Expo EAS project ID, allowlist verification, and a safe read-only connectivity probe (`GET /api/settings/document-categories`).
