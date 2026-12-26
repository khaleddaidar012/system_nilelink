/**
 * Expo Config Plugin for MOB-041 — NileLink Notification Sound.
 *
 * Guarantees during `expo prebuild`:
 * 1. Exact unmodified Stamp-362622.wav (verified by SHA-256) is copied to:
 *    - Android: android/app/src/main/res/raw/stamp_362622.wav
 *    - iOS:     ios/<ProjectName>/Resources/Stamp-362622.wav (added to Copy Bundle Resources)
 * 2. AndroidManifest.xml sets `com.google.firebase.messaging.default_notification_channel_id`
 *    to `nilelink_general_stamp_v1` and omits any DND bypass permission.
 * 3. iOS entitlements never include `com.apple.developer.usernotifications.critical-alerts`.
 */

const fs = require("node:fs")
const path = require("node:path")
const crypto = require("node:crypto")
const {
  withAndroidManifest,
  withDangerousMod,
  withEntitlementsPlist,
  withXcodeProject,
} = require("@expo/config-plugins")

const EXPECTED_SHA256 = "d8838d1409cabab660e834f782db50652f0f0c16acf8852039ccab3467f70330"
const SOURCE_REL_PATH = path.join("assets", "notifications", "Stamp-362622.wav")
const ANDROID_CHANNEL_ID = "nilelink_general_stamp_v1"

function verifyApprovedWav(sourcePath) {
  if (!fs.existsSync(sourcePath)) {
    throw new Error(`MOB-041: Missing approved notification sound at ${sourcePath}`)
  }
  const bytes = fs.readFileSync(sourcePath)
  const actualHash = crypto.createHash("sha256").update(bytes).digest("hex")
  if (actualHash !== EXPECTED_SHA256) {
    throw new Error(
      `MOB-041: Stamp-362622.wav integrity mismatch. Expected ${EXPECTED_SHA256}, got ${actualHash}. Do not alter or soften the approved sound.`,
    )
  }
  return bytes
}

function withAndroidRawNotificationSound(config) {
  return withDangerousMod(config, [
    "android",
    async (modConfig) => {
      const projectRoot = modConfig.modRequest.projectRoot
      const sourcePath = path.join(projectRoot, SOURCE_REL_PATH)
      const bytes = verifyApprovedWav(sourcePath)

      const rawDir = path.join(modConfig.modRequest.platformProjectRoot, "app", "src", "main", "res", "raw")
      fs.mkdirSync(rawDir, { recursive: true })
      fs.writeFileSync(path.join(rawDir, "stamp_362622.wav"), bytes)
      return modConfig
    },
  ])
}

function withAndroidDefaultChannelMeta(config) {
  return withAndroidManifest(config, (modConfig) => {
    const application = modConfig.modResults.manifest.application?.[0]
    if (!application) return modConfig

    application["meta-data"] = application["meta-data"] || []
    const key = "com.google.firebase.messaging.default_notification_channel_id"
    const existing = application["meta-data"].find((item) => item.$?.["android:name"] === key)
    if (existing) {
      existing.$["android:value"] = ANDROID_CHANNEL_ID
    } else {
      application["meta-data"].push({
        $: {
          "android:name": key,
          "android:value": ANDROID_CHANNEL_ID,
        },
      })
    }
    return modConfig
  })
}

function withIosBundledNotificationSound(config) {
  const withFile = withDangerousMod(config, [
    "ios",
    async (modConfig) => {
      const projectRoot = modConfig.modRequest.projectRoot
      const sourcePath = path.join(projectRoot, SOURCE_REL_PATH)
      const bytes = verifyApprovedWav(sourcePath)

      const appName = modConfig.modRequest.projectName || "NileLinkLogistics"
      const resourcesDir = path.join(modConfig.modRequest.platformProjectRoot, appName, "Resources")
      fs.mkdirSync(resourcesDir, { recursive: true })
      fs.writeFileSync(path.join(resourcesDir, "Stamp-362622.wav"), bytes)
      return modConfig
    },
  ])

  const withProjectRef = withXcodeProject(withFile, (modConfig) => {
    const project = modConfig.modResults
    const appName = modConfig.modRequest.projectName || "NileLinkLogistics"
    const resourcePath = `${appName}/Resources/Stamp-362622.wav`
    const target = project.getFirstTarget()
    if (target && !project.hasFile(resourcePath)) {
      project.addResourceFile(resourcePath, { target: target.uuid })
    }
    return modConfig
  })

  return withEntitlementsPlist(withProjectRef, (modConfig) => {
    // MOB-041: Explicitly strip critical alerts entitlement if accidentally added.
    delete modConfig.modResults["com.apple.developer.usernotifications.critical-alerts"]
    return modConfig
  })
}

module.exports = function withNileLinkNotificationSound(config) {
  config = require("@expo/config-plugins").withGradleProperties(config, mod => {
    mod.modResults = mod.modResults.filter(entry => entry.key !== "android.kotlinVersion")
    mod.modResults.push({ type: "property", key: "android.kotlinVersion", value: "1.9.24" })
    return mod
  })
  config = withAndroidRawNotificationSound(config)
  config = withAndroidDefaultChannelMeta(config)
  config = withIosBundledNotificationSound(config)
  return config
}
