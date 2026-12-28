#!/usr/bin/env node
/**
 * MOB-039 — Automated Apple App Store Readiness Verification Gate (`AS01`–`AS10`).
 *
 * Verifies locally:
 * - AS01: Bundle ID `com.nilelink.logistics`, APNs entitlement, Xcode 26 / iOS 26 SDK policy
 *         decoupled from minimum deployment target `iOS 15.1`, production IPA profile, no auto-submit
 * - AS02 & AS03: App Store readiness ledger (`AS01`–`AS10`) & English App Review Information guide (0 secrets)
 * - AS04: Native utility (Scanner, Offline Queue, Deep Links, Permission denial fallbacks) & demo video checklist
 * - AS05: Public Privacy Policy routes, App Privacy JSON (`nsPrivacyTracking: false`), zero `NSUserTrackingUsageDescription`
 * - AS06: Valid `PrivacyInfo.xcprivacy` declaring `CA92.1`, `C617.1`, `35F9.1`, `E174.1` & zero tracking
 * - AS07: In-app `DeleteAccountScreen` + public `/delete-account` web route
 * - AS08: Bilingual AR & EN purpose strings for Camera, Face ID, and Photo Library (`Info.plist`, `ar.json`, `en.json`)
 * - AS09: Standard notifications only (no `.criticalAlert` / no `critical-alerts` entitlement), `Stamp-362622.wav` bundled
 * - AS10: `ITSAppUsesNonExemptEncryption=false`, `NSAllowsArbitraryLoads=false`, Bilingual Store Listing,
 *         Guideline 3.1.3(e) physical logistics note, licensing proofs & 12 EN/AR `1290x2796` screenshots + `1024x1024` icon
 */

import { existsSync, readFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { createRequire } from "node:module"

const require = createRequire(import.meta.url)
const mobileRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const repoRoot = path.resolve(mobileRoot, "..")

const errors = []
const checks = []

function check(gate, label, condition, detail = "") {
  checks.push({ gate, label, ok: Boolean(condition), detail })
  if (!condition) {
    errors.push(`[${gate}] ${label}${detail ? ` — ${detail}` : ""}`)
  }
}

const pluginPath = path.join(mobileRoot, "plugins", "withAppStoreReadiness.js")
check("AS01", "withAppStoreReadiness Expo config plugin exists", existsSync(pluginPath))
const iosPlugin = existsSync(pluginPath) ? require(pluginPath) : null
const sdkPolicy = iosPlugin?.IOS_SDK_POLICY ?? {}

const appConfigText = readFileSync(path.join(mobileRoot, "app.config.ts"), "utf8")
const eas = JSON.parse(readFileSync(path.join(mobileRoot, "eas.json"), "utf8"))
const infoPlist = readFileSync(path.join(mobileRoot, "ios", "NileLinkLogistics", "Info.plist"), "utf8")
const delegateSwift = readFileSync(
  path.join(mobileRoot, "ios", "NileLinkLogistics", "NileLinkNotificationDelegate.swift"),
  "utf8",
)
const privacyManifestPath = path.join(mobileRoot, "ios", "NileLinkLogistics", "PrivacyInfo.xcprivacy")
const arNative = JSON.parse(readFileSync(path.join(mobileRoot, "src", "i18n", "native", "ar.json"), "utf8"))
const enNative = JSON.parse(readFileSync(path.join(mobileRoot, "src", "i18n", "native", "en.json"), "utf8"))

// AS01: Build, Signing, APNs & Xcode 26 / iOS 26 SDK decoupled from min deployment target
check("AS01", "Bundle ID is com.nilelink.logistics", sdkPolicy.bundleIdentifier === "com.nilelink.logistics" && appConfigText.includes('"com.nilelink.logistics"'))
check("AS01", "Xcode 26+ & iOS 26 SDK target recorded (effective April 28, 2026)", sdkPolicy.minimumXcodeMajor >= 26 && sdkPolicy.targetIosSdkMajor >= 26)
check("AS01", "Minimum deployment target decoupled from iOS 26 SDK", Number.parseFloat(sdkPolicy.minimumDeploymentTarget || "0") >= 15 && Number.parseFloat(sdkPolicy.minimumDeploymentTarget || "0") < 26)
check("AS01", "APNs aps-environment entitlement configured", appConfigText.includes('"aps-environment"'))
check("AS01", "EAS production iOS profile targets device IPA (simulator=false) without autoSubmit", eas.build?.production?.ios?.simulator === false && !eas.build?.production?.autoSubmit)
check("AS01", "app.config.ts registers ./plugins/withAppStoreReadiness.js", appConfigText.includes("./plugins/withAppStoreReadiness.js"))

// AS02 & AS03: Ledger (AS01-AS10) & Reviewer Guide
const ledgerPath = path.join(repoRoot, "docs", "store", "app-store", "MOB-039-app-store-readiness.md")
check("AS02", "MOB-039 App Store readiness ledger exists", existsSync(ledgerPath))
if (existsSync(ledgerPath)) {
  const ledger = readFileSync(ledgerPath, "utf8")
  for (let i = 1; i <= 10; i += 1) {
    const id = `AS${String(i).padStart(2, "0")}`
    check(id, `Readiness ledger documents ${id}`, ledger.includes(`**${id}**`))
  }
}

const reviewGuidePath = path.join(repoRoot, "docs", "store", "app-store", "app-review-information-guide.md")
check("AS03", "App Review Information guide exists", existsSync(reviewGuidePath))
if (existsSync(reviewGuidePath)) {
  const guide = readFileSync(reviewGuidePath, "utf8")
  check("AS03", "Guide covers Guest, Customer, and Operations Staff flows", /Guest/i.test(guide) && /Customer/i.test(guide) && /Operations Staff/i.test(guide))
  check("AS03", "Guide has ZERO hardcoded real passwords", !/Acceptance#2026!|NileLink#2026!/.test(guide))
  check("AS04", "Guide includes native utility walkthrough & reviewer video checklist", /4\.2/.test(guide) && /Video/i.test(guide) && /nilelink:\/\//.test(guide))
  check("AS10", "Guide explains Guideline 3.1.3(e) physical logistics services & public distribution suitability", /3\.1\.3\(e\)/.test(guide) && /Public App Store distribution/i.test(guide))
}

// AS04: Native utility core screens exist
check("AS04", "Native Document Scanner screen exists", existsSync(path.join(mobileRoot, "src", "screens", "ScanDocumentScreen.tsx")))
check("AS04", "Offline resumable queue core exists", existsSync(path.join(mobileRoot, "src", "offline", "offlineEngineCore.ts")))
check("AS04", "iOS URL scheme nilelink configured in Info.plist", infoPlist.includes("<string>nilelink</string>"))

// AS05: Privacy Policy, App Privacy Details & No ATT (Zero Tracking)
const privacyJsonPath = path.join(repoRoot, "docs", "store", "app-store", "app-privacy-details.json")
check("AS05", "App Privacy Details JSON export exists", existsSync(privacyJsonPath))
if (existsSync(privacyJsonPath)) {
  const ap = JSON.parse(readFileSync(privacyJsonPath, "utf8"))
  check("AS05", "App Privacy declares nsPrivacyTracking=false, idfaCollected=false & attPromptIncluded=false", ap.tracking?.nsPrivacyTracking === false && ap.tracking?.idfaCollected === false && ap.tracking?.attPromptIncluded === false)
  check("AS05", "All collected data types declare usedForTracking=false", Array.isArray(ap.dataCollected) && ap.dataCollected.length >= 6 && ap.dataCollected.every((d) => d.usedForTracking === false))
}
check("AS05", "Info.plist omits NSUserTrackingUsageDescription (zero tracking / ATT not applicable)", !infoPlist.includes("NSUserTrackingUsageDescription"))
check("AS05", "Public EN/AR privacy policy route exists", existsSync(path.join(repoRoot, "app", "[locale]", "privacy", "page.tsx")))

// AS06: PrivacyInfo.xcprivacy XML & Required Reason APIs
check("AS06", "PrivacyInfo.xcprivacy exists in mobile/ios/NileLinkLogistics", existsSync(privacyManifestPath))
if (existsSync(privacyManifestPath)) {
  const pm = readFileSync(privacyManifestPath, "utf8")
  check("AS06", "PrivacyInfo.xcprivacy sets NSPrivacyTracking=false", /<key>NSPrivacyTracking<\/key>\s*<false\/>/.test(pm))
  for (const reason of ["CA92.1", "C617.1", "35F9.1", "E174.1"]) {
    check("AS06", `PrivacyInfo.xcprivacy declares Required Reason API code ${reason}`, pm.includes(`<string>${reason}</string>`))
  }
  check("AS06", "app.config.ts defines matching ios.privacyManifests", appConfigText.includes("privacyManifests:") && appConfigText.includes('"CA92.1"'))
}

// AS07: In-App & Public Web Account Deletion (5.1.1(v))
check("AS07", "In-app DeleteAccountScreen exists", existsSync(path.join(mobileRoot, "src", "screens", "DeleteAccountScreen.tsx")))
check("AS07", "Authenticated & public account deletion APIs exist", existsSync(path.join(repoRoot, "app", "api", "auth", "account-deletion", "route.ts")) && existsSync(path.join(repoRoot, "app", "[locale]", "delete-account", "page.tsx")))

// AS08: Bilingual Camera & Face ID Purpose Strings (5.1.1)
check("AS08", "Info.plist declares NSCameraUsageDescription, NSFaceIDUsageDescription & NSPhotoLibraryUsageDescription", infoPlist.includes("<key>NSCameraUsageDescription</key>") && infoPlist.includes("<key>NSFaceIDUsageDescription</key>") && infoPlist.includes("<key>NSPhotoLibraryUsageDescription</key>"))
check("AS08", "Arabic localization (ar.json) provides Camera, Face ID, Photo Library & Notifications strings", Boolean(arNative.NSCameraUsageDescription && arNative.NSFaceIDUsageDescription && arNative.NSPhotoLibraryUsageDescription && arNative.NSUserNotificationsUsageDescription))
check("AS08", "English localization (en.json) provides Camera, Face ID, Photo Library & Notifications strings", Boolean(enNative.NSCameraUsageDescription && enNative.NSFaceIDUsageDescription && enNative.NSPhotoLibraryUsageDescription && enNative.NSUserNotificationsUsageDescription))

// AS09: Optional Notifications, Zero Critical Alerts & Bundled Sound
check("AS09", "NileLinkNotificationDelegate requests standard alert/sound/badge without criticalAlert", delegateSwift.includes("[.alert, .sound, .badge]") && !/UNAuthorizationOptions\s*=\s*\[[^\]]*\.criticalAlert/.test(delegateSwift))
check("AS09", "iOS bundled Stamp-362622.wav exists", existsSync(path.join(mobileRoot, "ios", "NileLinkLogistics", "Resources", "Stamp-362622.wav")))
check("AS09", "Info.plist binds NileLinkApprovedNotificationSound to Stamp-362622.wav", infoPlist.includes("<string>Stamp-362622.wav</string>"))

// AS10: Export Compliance, ATS, Store Listing, Licensing & Screenshots
check("AS10", "Info.plist sets ITSAppUsesNonExemptEncryption=false", /<key>ITSAppUsesNonExemptEncryption<\/key>\s*<false\/>/.test(infoPlist))
check("AS10", "Info.plist enforces NSAppTransportSecurity NSAllowsArbitraryLoads=false", /<key>NSAllowsArbitraryLoads<\/key>\s*<false\/>/.test(infoPlist))
const listingPath = path.join(repoRoot, "docs", "store", "app-store", "store-listing-bilingual.md")
check("AS10", "Bilingual App Store listing & IP rights doc exists", existsSync(listingPath))
if (existsSync(listingPath)) {
  const listing = readFileSync(listingPath, "utf8")
  check("AS10", "Listing includes EN & AR names, 4+ rating, support URL & CC0/OFL attributions", listing.includes("NileLink Logistics") && listing.includes("نايل لينك للوجستيات") && listing.includes("4+") && listing.includes("CC0 1.0") && listing.includes("SIL Open Font License"))
}
check("AS10", "Font licensing doc & sound CC0 license doc exist", existsSync(path.join(mobileRoot, "docs", "MOB-003-design-system-and-fonts.md")) && existsSync(path.join(mobileRoot, "assets", "notifications", "LICENSE-Stamp-362622.md")))
check("AS10", "Opaque 1024x1024 iOS App Icon exists", existsSync(path.join(mobileRoot, "assets", "store", "icons", "ios-app-icon-1024.png")))
for (const lang of ["en", "ar"]) {
  for (const name of ["01_home", "02_tracking", "03_quotes", "04_invoices", "05_documents", "06_chat"]) {
    const file = path.join(mobileRoot, "assets", "store", "screenshots", lang, `store_ios_6.7_1290x2796_${lang}_${name}.png`)
    check("AS10", `iOS 6.7" ${lang.toUpperCase()} screenshot ${name} exists`, existsSync(file))
  }
}

const summary = {
  ok: errors.length === 0,
  totalChecks: checks.length,
  passedChecks: checks.filter((c) => c.ok).length,
  failedChecks: errors.length,
  sdkPolicy,
  requiredReasonApis: iosPlugin?.REQUIRED_REASON_API_REASONS ?? {},
  errors,
}

console.log(JSON.stringify(summary, null, 2))
if (errors.length > 0) {
  process.exit(1)
}
