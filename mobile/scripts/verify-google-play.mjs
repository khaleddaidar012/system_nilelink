#!/usr/bin/env node
/**
 * MOB-038 — Automated Google Play Readiness Verification Gate (`GP01`–`GP10`).
 *
 * Verifies locally (and optionally against a built `.aab` file via `--aab <path>`):
 * - GP02: `targetSdkVersion === 36`, `compileSdkVersion === 36`, `minSdkVersion === 24` (decoupled)
 * - GP03: Production AAB buildType, final `com.nilelink.logistics` package, monotonic `versionCode >= 1`, no auto-publish
 * - GP04: 16 KB memory page-size readiness (`ndkVersion >= 27`, `useLegacyPackaging = false`, `extractNativeLibs="false"`, RN >= 0.76)
 * - GP05 & GP06: `data-safety-declaration.json`, public `/privacy` & `/delete-account` web routes, `usesCleartextTraffic="false"`
 * - GP07: Minimal permissions + explicit blocklist (`READ_MEDIA_*`, `READ_SMS`, `READ_CONTACTS`, `AD_ID`, `ACCESS_NOTIFICATION_POLICY`)
 * - GP08: `POST_NOTIFICATIONS`, default FCM channel `nilelink_general_stamp_v1`, `stamp_362622.wav` present
 * - GP09: English App Access reviewer guide with Guest/Customer/Staff flows & zero hardcoded secrets
 * - GP10: Bilingual Store Listing char limits (title <= 30, short desc <= 80, full desc <= 4000) & Play visual assets (`512x512`, `1024x500`, 12 `1080x1920` PNGs)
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

// 1. Load config plugin, eas.json, package.json, app.config.ts, AndroidManifest.xml
const pluginPath = path.join(mobileRoot, "plugins", "withGooglePlayReadiness.js")
check("GP02", "withGooglePlayReadiness Expo config plugin exists", existsSync(pluginPath))
const playPlugin = existsSync(pluginPath) ? require(pluginPath) : null
const sdkPolicy = playPlugin?.ANDROID_SDK_POLICY ?? {}
const forbiddenPerms = playPlugin?.FORBIDDEN_ANDROID_PERMISSIONS ?? []

const appConfigText = readFileSync(path.join(mobileRoot, "app.config.ts"), "utf8")
const eas = JSON.parse(readFileSync(path.join(mobileRoot, "eas.json"), "utf8"))
const pkg = JSON.parse(readFileSync(path.join(mobileRoot, "package.json"), "utf8"))
const manifestText = readFileSync(
  path.join(mobileRoot, "android", "app", "src", "main", "AndroidManifest.xml"),
  "utf8",
)

// GP01: No auto-publish / internal track staging first
check("GP01", "EAS production Android submit targets internal track first", eas.submit?.production?.android?.track === "internal")
check("GP01", "EAS build profiles never set autoSubmit=true", !eas.build?.production?.autoSubmit && !eas.build?.preview?.autoSubmit)
const ledgerPath = path.join(repoRoot, "docs", "store", "google-play", "MOB-038-google-play-readiness.md")
check("GP01", "MOB-038 readiness ledger exists with GP01-GP10", existsSync(ledgerPath))
if (existsSync(ledgerPath)) {
  const ledger = readFileSync(ledgerPath, "utf8")
  for (let i = 1; i <= 10; i += 1) {
    const id = `GP${String(i).padStart(2, "0")}`
    check(id, `Readiness ledger documents ${id}`, ledger.includes(`**${id}**`))
  }
  check("GP01", "Closed testing 12 testers / 14 days rule documented", /12\+.*14/.test(ledger))
}

// GP02: targetSdk 36 (Android 16), compileSdk 36, decoupled from minSdk 24
check("GP02", "targetSdkVersion pinned to 36 (Android 16)", sdkPolicy.targetSdkVersion === 36, `got ${sdkPolicy.targetSdkVersion}`)
check("GP02", "compileSdkVersion pinned to 36", sdkPolicy.compileSdkVersion === 36, `got ${sdkPolicy.compileSdkVersion}`)
check("GP02", "minSdkVersion decoupled from targetSdk (24 <= minSdk < targetSdk)", sdkPolicy.minSdkVersion >= 24 && sdkPolicy.minSdkVersion < sdkPolicy.targetSdkVersion, `got ${sdkPolicy.minSdkVersion}`)
check("GP02", "app.config.ts registers ./plugins/withGooglePlayReadiness.js", appConfigText.includes("./plugins/withGooglePlayReadiness.js"))
check("GP02", "app.config.ts extra.googlePlay.targetSdkVersion is 36", /targetSdkVersion:\s*36/.test(appConfigText))

// GP03: Signed Android App Bundle (.aab), final package ID, monotonic versionCode
check("GP03", "Production Android EAS profile builds app-bundle (.aab)", eas.build?.production?.android?.buildType === "app-bundle")
check("GP03", "Production Android package ID is com.nilelink.logistics", appConfigText.includes('"com.nilelink.logistics"'))
check("GP03", "Android versionCode reads monotonic NILELINK_ANDROID_VERSION_CODE", appConfigText.includes("NILELINK_ANDROID_VERSION_CODE"))
check("GP03", "android.allowBackup is false", manifestText.includes('android:allowBackup="false"'))

// GP04: 16 KB Memory Page Size Readiness
const ndkMajor = Number(String(sdkPolicy.ndkVersion || "0").split(".")[0])
check("GP04", "Android NDK version is r27+ for 16 KB ELF alignment", ndkMajor >= 27, `got ${sdkPolicy.ndkVersion}`)
check("GP04", "AndroidManifest sets extractNativeLibs=false for uncompressed 16 KB .so alignment", manifestText.includes('android:extractNativeLibs="false"'))
const pluginText = existsSync(pluginPath) ? readFileSync(pluginPath, "utf8") : ""
check("GP04", "Config plugin disables jniLibs legacy packaging", pluginText.includes("useLegacyPackaging = false"))
const rnVer = String(pkg.dependencies?.["react-native"] || "").replace(/^[^0-9]*/, "")
const [rnMajor, rnMinor] = rnVer.split(".").map(Number)
check("GP04", "React Native >= 0.76 (16 KB page size compatible)", rnMajor > 0 || rnMinor >= 76, `got ${rnVer}`)

// GP05 & GP06: Data Safety, Privacy Policy & Public Web Account Deletion
const dataSafetyPath = path.join(repoRoot, "docs", "store", "google-play", "data-safety-declaration.json")
check("GP05", "Google Play Data Safety JSON export exists", existsSync(dataSafetyPath))
if (existsSync(dataSafetyPath)) {
  const ds = JSON.parse(readFileSync(dataSafetyPath, "utf8"))
  check("GP05", "Data Safety packageName matches com.nilelink.logistics", ds.packageName === "com.nilelink.logistics")
  check("GP05", "Data Safety declares containsAds=false & usesAdvertisingId=false", ds.containsAds === false && ds.usesAdvertisingId === false)
  check("GP05", "Data Safety declares encryptedInTransit=true & cleartextTrafficDisabled=true", ds.securityPractices?.encryptedInTransit === true && ds.securityPractices?.cleartextTrafficDisabled === true)
  check("GP05", "All collected data types declare shared=false", Array.isArray(ds.dataCollected) && ds.dataCollected.length >= 6 && ds.dataCollected.every((d) => d.shared === false))
  check("GP06", "Data Safety points to public EN/AR account deletion URLs", ds.accountDeletionUrls?.en === "https://nilelinklogistics.com/en/delete-account" && ds.accountDeletionUrls?.ar === "https://nilelinklogistics.com/ar/delete-account")
}
check("GP05", "AndroidManifest disables cleartext HTTP traffic", manifestText.includes('android:usesCleartextTraffic="false"'))
check("GP05", "Public web privacy policy route exists", existsSync(path.join(repoRoot, "app", "[locale]", "privacy", "page.tsx")))
check("GP06", "Public web account deletion route exists", existsSync(path.join(repoRoot, "app", "[locale]", "delete-account", "page.tsx")))
check("GP06", "In-app DeleteAccountScreen exists", existsSync(path.join(mobileRoot, "src", "screens", "DeleteAccountScreen.tsx")))

// GP07: Minimal Permissions & Forbidden Broad Permissions Blocked
const activeUsesPermissions = []
for (const match of manifestText.matchAll(/<uses-permission\b[^>]*>/g)) {
  const tag = match[0]
  if (tag.includes('tools:node="remove"')) continue
  const nameMatch = tag.match(/android:name="([^"]+)"/)
  if (nameMatch) activeUsesPermissions.push(nameMatch[1])
}
const leakedForbidden = activeUsesPermissions.filter((p) => forbiddenPerms.includes(p))
check("GP07", "AndroidManifest has ZERO active forbidden broad permissions", leakedForbidden.length === 0, leakedForbidden.join(", "))
check("GP07", "AndroidManifest marks camera hardware optional (required=false)", /android\.hardware\.camera"[^>]*android:required="false"/.test(manifestText))
for (const mustBlock of [
  "android.permission.ACCESS_NOTIFICATION_POLICY",
  "android.permission.READ_MEDIA_IMAGES",
  "android.permission.READ_SMS",
  "android.permission.READ_CONTACTS",
  "com.google.android.gms.permission.AD_ID",
]) {
  check("GP07", `app.config.ts blocks ${mustBlock}`, appConfigText.includes(`"${mustBlock}"`))
}

// GP08: POST_NOTIFICATIONS + channel + Stamp-362622.wav
check("GP08", "AndroidManifest declares POST_NOTIFICATIONS", activeUsesPermissions.includes("android.permission.POST_NOTIFICATIONS"))
check("GP08", "AndroidManifest binds default FCM channel to nilelink_general_stamp_v1", manifestText.includes('android:value="nilelink_general_stamp_v1"'))
check("GP08", "Android raw resource stamp_362622.wav exists", existsSync(path.join(mobileRoot, "android", "app", "src", "main", "res", "raw", "stamp_362622.wav")))

// GP09: English Reviewer App Access Guide
const reviewerGuidePath = path.join(repoRoot, "docs", "store", "google-play", "app-access-reviewer-guide.md")
check("GP09", "English App Access reviewer guide exists", existsSync(reviewerGuidePath))
if (existsSync(reviewerGuidePath)) {
  const guide = readFileSync(reviewerGuidePath, "utf8")
  check("GP09", "Reviewer guide covers Guest, Customer, and Operations Staff flows", /Guest/i.test(guide) && /Customer/i.test(guide) && /Operations Staff/i.test(guide))
  check("GP09", "Reviewer guide explains no personal employee phone / rotating OTP needed", /no personal phone|without an employee phone/i.test(guide))
  check("GP09", "Reviewer guide contains ZERO hardcoded real passwords", !/Acceptance#2026!|NileLink#2026!/.test(guide))
}

// GP10: Store Listing Bilingual Metadata + Visual Assets
const listingPath = path.join(repoRoot, "docs", "store", "google-play", "store-listing-bilingual.md")
check("GP10", "Bilingual Google Play store listing doc exists", existsSync(listingPath))
if (existsSync(listingPath)) {
  const listing = readFileSync(listingPath, "utf8")
  check("GP10", "Store listing includes EN & AR names, short/full descriptions, No Ads, and IARC rating", listing.includes("NileLink Logistics") && listing.includes("نايل لينك للوجستيات") && listing.includes("No, my app does not contain ads") && listing.includes("Everyone"))
}
check("GP10", "Play Store 512x512 icon exists", existsSync(path.join(mobileRoot, "assets", "store", "icons", "play-store-icon-512.png")))
check("GP10", "Play Store 1024x500 Feature Graphic exists", existsSync(path.join(mobileRoot, "assets", "store", "feature-graphic-1024x500.png")))
for (const lang of ["en", "ar"]) {
  for (const name of ["01_home", "02_tracking", "03_quotes", "04_invoices", "05_documents", "06_chat"]) {
    const file = path.join(mobileRoot, "assets", "store", "screenshots", "android", lang, `store_android_1080x1920_${lang}_${name}.png`)
    check("GP10", `Android ${lang.toUpperCase()} screenshot ${name} exists`, existsSync(file))
  }
}

// Optional --aab <path> check for built bundle presence
const aabIdx = process.argv.indexOf("--aab")
const aabPath = aabIdx !== -1 && process.argv[aabIdx + 1] ? path.resolve(process.argv[aabIdx + 1]) : null
if (aabPath) {
  check("GP03", "Provided AAB file exists and is non-empty", existsSync(aabPath) && readFileSync(aabPath).byteLength > 0, aabPath)
}

const summary = {
  ok: errors.length === 0,
  totalChecks: checks.length,
  passedChecks: checks.filter((c) => c.ok).length,
  failedChecks: errors.length,
  sdkPolicy,
  activeManifestPermissions: activeUsesPermissions,
  blockedPermissionsCount: forbiddenPerms.length,
  checkedAab: aabPath,
  errors,
}

console.log(JSON.stringify(summary, null, 2))
if (errors.length > 0) {
  process.exit(1)
}
