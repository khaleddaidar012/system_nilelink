/**
 * Expo Config Plugin for MOB-038 — Google Play Readiness (GP02, GP03, GP04, GP05, GP07).
 *
 * Enforces during `expo prebuild` and EAS Android production builds:
 * - GP02: Pins `compileSdkVersion = 36`, `targetSdkVersion = 36` (Android 16 — mandatory
 *         from August 31, 2026), explicitly decoupled from `minSdkVersion = 24` (Android 7.0).
 * - GP04: Pins NDK r27+ (`27.1.12297006`), `android:extractNativeLibs="false"`, and
 *         `packagingOptions.jniLibs.useLegacyPackaging = false` for 16 KB memory page-size
 *         compliance across all native `.so` libraries.
 * - GP05: Enforces `android:usesCleartextTraffic="false"` and `android:allowBackup="false"`
 *         so traffic is strictly HTTPS/TLS and sensitive local state never leaves via Auto Backup.
 * - GP07: Strips broad/forbidden media, SMS, contacts, location, DND-bypass, and AD_ID
 *         permissions from the merged AndroidManifest.xml.
 */

const {
  withAndroidManifest,
  withAppBuildGradle,
  withGradleProperties,
  withProjectBuildGradle,
} = require("@expo/config-plugins")

const ANDROID_SDK_POLICY = Object.freeze({
  compileSdkVersion: 36,
  targetSdkVersion: 36,
  minSdkVersion: 24,
  buildToolsVersion: "36.0.0",
  ndkVersion: "27.1.12297006",
})

const FORBIDDEN_ANDROID_PERMISSIONS = Object.freeze([
  "android.permission.ACCESS_NOTIFICATION_POLICY",
  "android.permission.READ_MEDIA_IMAGES",
  "android.permission.READ_MEDIA_VIDEO",
  "android.permission.READ_MEDIA_AUDIO",
  "android.permission.READ_EXTERNAL_STORAGE",
  "android.permission.WRITE_EXTERNAL_STORAGE",
  "android.permission.MANAGE_EXTERNAL_STORAGE",
  "android.permission.READ_SMS",
  "android.permission.RECEIVE_SMS",
  "android.permission.SEND_SMS",
  "android.permission.READ_CONTACTS",
  "android.permission.WRITE_CONTACTS",
  "android.permission.READ_CALL_LOG",
  "android.permission.ACCESS_FINE_LOCATION",
  "android.permission.ACCESS_COARSE_LOCATION",
  "android.permission.ACCESS_BACKGROUND_LOCATION",
  "com.google.android.gms.permission.AD_ID",
])

function upsertGradleProperty(props, key, value) {
  const filtered = props.filter((entry) => entry.key !== key)
  filtered.push({ type: "property", key, value: String(value) })
  return filtered
}

function withPlayGradleProperties(config) {
  return withGradleProperties(config, (mod) => {
    let list = mod.modResults
    list = upsertGradleProperty(list, "android.compileSdkVersion", ANDROID_SDK_POLICY.compileSdkVersion)
    list = upsertGradleProperty(list, "android.targetSdkVersion", ANDROID_SDK_POLICY.targetSdkVersion)
    list = upsertGradleProperty(list, "android.minSdkVersion", ANDROID_SDK_POLICY.minSdkVersion)
    list = upsertGradleProperty(list, "android.buildToolsVersion", ANDROID_SDK_POLICY.buildToolsVersion)
    const existingNdk = list.find((e) => e.key === "android.ndkVersion")?.value
    const existingNdkMajor = Number(String(existingNdk || "0").split(".")[0])
    if (!existingNdk || existingNdkMajor < 27) {
      list = upsertGradleProperty(list, "android.ndkVersion", ANDROID_SDK_POLICY.ndkVersion)
    }
    list = upsertGradleProperty(list, "expo.useLegacyPackaging", "false")
    mod.modResults = list
    return mod
  })
}

function withPlayProjectBuildGradle(config) {
  return withProjectBuildGradle(config, (mod) => {
    if (typeof mod.modResults.contents !== "string") return mod
    let contents = mod.modResults.contents
    contents = contents
      .replace(/compileSdkVersion\s*=\s*[^\n]+/g, `compileSdkVersion = ${ANDROID_SDK_POLICY.compileSdkVersion}`)
      .replace(/targetSdkVersion\s*=\s*[^\n]+/g, `targetSdkVersion = ${ANDROID_SDK_POLICY.targetSdkVersion}`)
      .replace(/minSdkVersion\s*=\s*[^\n]+/g, `minSdkVersion = ${ANDROID_SDK_POLICY.minSdkVersion}`)
      .replace(/buildToolsVersion\s*=\s*[^\n]+/g, `buildToolsVersion = "${ANDROID_SDK_POLICY.buildToolsVersion}"`)
    mod.modResults.contents = contents
    return mod
  })
}

function withPlayAppBuildGradle(config) {
  return withAppBuildGradle(config, (mod) => {
    if (typeof mod.modResults.contents !== "string") return mod
    const contents = mod.modResults.contents
    if (!contents.includes("useLegacyPackaging = false")) {
      const marker = "android {"
      const idx = contents.indexOf(marker)
      if (idx !== -1) {
        const injection = `\n    // MOB-038 GP04: Keep native .so libraries uncompressed & 16 KB page-size aligned\n    packagingOptions {\n        jniLibs {\n            useLegacyPackaging = false\n        }\n    }\n`
        mod.modResults.contents =
          contents.slice(0, idx + marker.length) + injection + contents.slice(idx + marker.length)
      }
    }
    return mod
  })
}

function withPlayAndroidManifestHardening(config) {
  return withAndroidManifest(config, (mod) => {
    const manifest = mod.modResults.manifest
    manifest.$ = manifest.$ || {}
    manifest.$["xmlns:tools"] = manifest.$["xmlns:tools"] || "http://schemas.android.com/tools"

    // Remove any forbidden permissions and explicitly add tools:node="remove" guards
    const existing = manifest["uses-permission"] || []
    const cleaned = existing.filter(
      (perm) => !FORBIDDEN_ANDROID_PERMISSIONS.includes(perm?.$?.["android:name"]),
    )
    for (const forbidden of FORBIDDEN_ANDROID_PERMISSIONS) {
      cleaned.push({
        $: {
          "android:name": forbidden,
          "tools:node": "remove",
        },
      })
    }
    manifest["uses-permission"] = cleaned

    // Enforce camera feature optional so tablets/devices without camera remain eligible
    manifest["uses-feature"] = manifest["uses-feature"] || []
    if (!manifest["uses-feature"].some((f) => f?.$?.["android:name"] === "android.hardware.camera")) {
      manifest["uses-feature"].push({
        $: {
          "android:name": "android.hardware.camera",
          "android:required": "false",
        },
      })
    }

    const application = manifest.application?.[0]
    if (application && application.$) {
      application.$["android:allowBackup"] = "false"
      application.$["android:usesCleartextTraffic"] = "false"
      application.$["android:extractNativeLibs"] = "false"
      application.$["android:supportsRtl"] = "true"
    }

    return mod
  })
}

function withGooglePlayReadiness(config) {
  config = withPlayGradleProperties(config)
  config = withPlayProjectBuildGradle(config)
  config = withPlayAppBuildGradle(config)
  config = withPlayAndroidManifestHardening(config)
  return config
}

withGooglePlayReadiness.ANDROID_SDK_POLICY = ANDROID_SDK_POLICY
withGooglePlayReadiness.FORBIDDEN_ANDROID_PERMISSIONS = FORBIDDEN_ANDROID_PERMISSIONS

module.exports = withGooglePlayReadiness
