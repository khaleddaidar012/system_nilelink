/**
 * Expo Config Plugin for MOB-039 — Apple App Store Readiness (AS01, AS05, AS06, AS08, AS09, AS10).
 *
 * Enforces during `expo prebuild` and EAS iOS builds:
 * - AS01: Tracks Xcode 26 / iOS 26 SDK policy (mandatory from April 28, 2026) decoupled from
 *         minimum supported deployment target `iOS 15.1`.
 * - AS05: Explicitly removes `NSUserTrackingUsageDescription` (zero tracking / no IDFA / no ATT).
 * - AS06: Bundles `ios/NileLinkLogistics/PrivacyInfo.xcprivacy` into the Xcode target resources.
 * - AS08: Enforces explicit Camera, Face ID, and Photo Library purpose strings in Info.plist.
 * - AS09: Keeps notifications strictly standard (strips critical-alerts entitlement).
 * - AS10: Sets `ITSAppUsesNonExemptEncryption = false` and `NSAppTransportSecurity.NSAllowsArbitraryLoads = false`.
 */

const fs = require("node:fs")
const path = require("node:path")
const {
  withDangerousMod,
  withEntitlementsPlist,
  withInfoPlist,
  withXcodeProject,
} = require("@expo/config-plugins")

const IOS_SDK_POLICY = Object.freeze({
  minimumXcodeMajor: 26,
  targetIosSdkMajor: 26,
  minimumDeploymentTarget: "15.1",
  effectiveDeadline: "2026-04-28",
  bundleIdentifier: "com.nilelink.logistics",
})

const REQUIRED_REASON_API_REASONS = Object.freeze({
  NSPrivacyAccessedAPICategoryUserDefaults: ["CA92.1"],
  NSPrivacyAccessedAPICategoryFileTimestamp: ["C617.1"],
  NSPrivacyAccessedAPICategorySystemBootTime: ["35F9.1"],
  NSPrivacyAccessedAPICategoryDiskSpace: ["E174.1"],
})

function withAppStoreInfoPlist(config) {
  return withInfoPlist(config, (mod) => {
    const plist = mod.modResults
    plist.ITSAppUsesNonExemptEncryption = false
    plist.NSAppTransportSecurity = {
      NSAllowsArbitraryLoads: false,
    }
    plist.CFBundleAllowMixedLocalizations = true
    plist.CFBundleLocalizations = ["ar", "en"]
    plist.NSCameraUsageDescription =
      plist.NSCameraUsageDescription ||
      "Use the camera to scan customs, commercial, and shipping documents clearly before uploading."
    plist.NSFaceIDUsageDescription =
      plist.NSFaceIDUsageDescription ||
      "Use Face ID to quickly and securely resume your verified NileLink Logistics session."
    plist.NSPhotoLibraryUsageDescription =
      plist.NSPhotoLibraryUsageDescription ||
      "Choose existing document photos from your device when scanning is not needed."
    // AS05: App does zero cross-app/site tracking and never accesses IDFA; omit ATT prompt.
    delete plist.NSUserTrackingUsageDescription
    return mod
  })
}

const DEFAULT_PRIVACY_MANIFEST_XML = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>NSPrivacyTracking</key>
    <false/>
    <key>NSPrivacyTrackingDomains</key>
    <array/>
    <key>NSPrivacyAccessedAPITypes</key>
    <array>
        <dict>
            <key>NSPrivacyAccessedAPIType</key>
            <string>NSPrivacyAccessedAPICategoryUserDefaults</string>
            <key>NSPrivacyAccessedAPITypeReasons</key>
            <array><string>CA92.1</string></array>
        </dict>
        <dict>
            <key>NSPrivacyAccessedAPIType</key>
            <string>NSPrivacyAccessedAPICategoryFileTimestamp</string>
            <key>NSPrivacyAccessedAPITypeReasons</key>
            <array><string>C617.1</string></array>
        </dict>
        <dict>
            <key>NSPrivacyAccessedAPIType</key>
            <string>NSPrivacyAccessedAPICategorySystemBootTime</string>
            <key>NSPrivacyAccessedAPITypeReasons</key>
            <array><string>35F9.1</string></array>
        </dict>
        <dict>
            <key>NSPrivacyAccessedAPIType</key>
            <string>NSPrivacyAccessedAPICategoryDiskSpace</string>
            <key>NSPrivacyAccessedAPITypeReasons</key>
            <array><string>E174.1</string></array>
        </dict>
    </array>
</dict>
</plist>
`

function withAppStorePrivacyManifest(config) {
  const withCopy = withDangerousMod(config, [
    "ios",
    async (mod) => {
      const sourcePath = path.join(
        mod.modRequest.projectRoot,
        "ios",
        "NileLinkLogistics",
        "PrivacyInfo.xcprivacy",
      )
      const appName = mod.modRequest.projectName || "NileLinkLogistics"
      const targetDir = path.join(mod.modRequest.platformProjectRoot, appName)
      fs.mkdirSync(targetDir, { recursive: true })
      const targetPath = path.join(targetDir, "PrivacyInfo.xcprivacy")
      if (fs.existsSync(sourcePath)) {
        if (path.resolve(sourcePath) !== path.resolve(targetPath)) {
          fs.copyFileSync(sourcePath, targetPath)
        }
      } else if (!fs.existsSync(targetPath)) {
        fs.writeFileSync(targetPath, DEFAULT_PRIVACY_MANIFEST_XML, "utf8")
      }
      return mod
    },
  ])

  return withXcodeProject(withCopy, (mod) => {
    const project = mod.modResults
    const appName = mod.modRequest.projectName || "NileLinkLogistics"
    const resourcePath = `${appName}/PrivacyInfo.xcprivacy`
    const target = project.getFirstTarget()
    if (target && !project.hasFile(resourcePath)) {
      project.addResourceFile(resourcePath, { target: target.uuid })
    }
    return mod
  })
}

function withAppStoreEntitlements(config) {
  return withEntitlementsPlist(config, (mod) => {
    delete mod.modResults["com.apple.developer.usernotifications.critical-alerts"]
    return mod
  })
}

function withAppStoreReadiness(config) {
  config = withAppStoreInfoPlist(config)
  config = withAppStorePrivacyManifest(config)
  config = withAppStoreEntitlements(config)
  return config
}

withAppStoreReadiness.IOS_SDK_POLICY = IOS_SDK_POLICY
withAppStoreReadiness.REQUIRED_REASON_API_REASONS = REQUIRED_REASON_API_REASONS

module.exports = withAppStoreReadiness
