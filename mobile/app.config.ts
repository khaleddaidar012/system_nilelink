import { existsSync } from "node:fs"
import path from "node:path"
import type { ExpoConfig } from "expo/config"

const APP_ENV = process.env.NILELINK_APP_ENV === "staging" ? "staging" : "production"
const API_BASE_URL =
  process.env.NILELINK_API_BASE_URL ||
  (APP_ENV === "staging" ? "https://staging.nilelinklogistics.com" : "https://nilelinklogistics.com")
const EAS_PROJECT_ID = "42564baa-baba-4d72-aa96-365c97bcc542"
const GOOGLE_SERVICES_FILE = (() => {
  const fromEnv = process.env.GOOGLE_SERVICES_JSON?.trim()
  if (fromEnv && existsSync(fromEnv)) return fromEnv
  const localFile = path.join(__dirname, "google-services.json")
  return existsSync(localFile) ? "./google-services.json" : undefined
})()

const config: ExpoConfig = {
  name: "NileLink Logistics",
  owner: "nilelink-logistics",
  slug: "nilelink-logisticsapp",
  version: "1.0.0",
  runtimeVersion: {
    policy: "appVersion",
  },
  scheme: "nilelink",
  orientation: "portrait",
  userInterfaceStyle: "automatic",
  icon: "./assets/icon.png",
  splash: {
    image: "./assets/splash-light.png",
    resizeMode: "contain",
    backgroundColor: "#fbf9f5",
  },
  platforms: ["ios", "android", "web"],
  web: {
    bundler: "metro",
    favicon: "./assets/favicon.png",
  },
  locales: {
    ar: "./src/i18n/native/ar.json",
    en: "./src/i18n/native/en.json",
  },
  ios: {
    bundleIdentifier: APP_ENV === "staging" ? "com.nilelink.logistics.staging" : "com.nilelink.logistics",
    buildNumber: process.env.NILELINK_IOS_BUILD_NUMBER || "1",
    supportsTablet: true,
    icon: "./assets/store/icons/ios-app-icon-1024.png",
    splash: {
      image: "./assets/splash-light.png",
      resizeMode: "contain",
      backgroundColor: "#fbf9f5",
      dark: {
        image: "./assets/splash-dark.png",
        resizeMode: "contain",
        backgroundColor: "#0d0c0b",
      },
    },
    infoPlist: {
      CFBundleAllowMixedLocalizations: true,
      CFBundleLocalizations: ["ar", "en"],
      ITSAppUsesNonExemptEncryption: false,
      NSAppTransportSecurity: {
        NSAllowsArbitraryLoads: false,
      },
      UIBackgroundModes: ["remote-notification"],
      NSFaceIDUsageDescription:
        "Use Face ID to quickly and securely resume your verified NileLink Logistics session.",
      NSCameraUsageDescription:
        "Use the camera to scan customs, commercial, and shipping documents clearly before uploading.",
      NSPhotoLibraryUsageDescription:
        "Choose existing document photos from your device when scanning is not needed.",
      NileLinkApprovedNotificationSound: "Stamp-362622.wav",
    },
    privacyManifests: {
      NSPrivacyTracking: false,
      NSPrivacyTrackingDomains: [],
      NSPrivacyAccessedAPITypes: [
        {
          NSPrivacyAccessedAPIType: "NSPrivacyAccessedAPICategoryUserDefaults",
          NSPrivacyAccessedAPITypeReasons: ["CA92.1"],
        },
        {
          NSPrivacyAccessedAPIType: "NSPrivacyAccessedAPICategoryFileTimestamp",
          NSPrivacyAccessedAPITypeReasons: ["C617.1"],
        },
        {
          NSPrivacyAccessedAPIType: "NSPrivacyAccessedAPICategorySystemBootTime",
          NSPrivacyAccessedAPITypeReasons: ["35F9.1"],
        },
        {
          NSPrivacyAccessedAPIType: "NSPrivacyAccessedAPICategoryDiskSpace",
          NSPrivacyAccessedAPITypeReasons: ["E174.1"],
        },
      ],
      NSPrivacyCollectedDataTypes: [
        {
          NSPrivacyCollectedDataType: "NSPrivacyCollectedDataTypeName",
          NSPrivacyCollectedDataTypeLinked: true,
          NSPrivacyCollectedDataTypeTracking: false,
          NSPrivacyCollectedDataTypePurposes: ["NSPrivacyCollectedDataTypePurposeAppFunctionality"],
        },
        {
          NSPrivacyCollectedDataType: "NSPrivacyCollectedDataTypeEmailAddress",
          NSPrivacyCollectedDataTypeLinked: true,
          NSPrivacyCollectedDataTypeTracking: false,
          NSPrivacyCollectedDataTypePurposes: ["NSPrivacyCollectedDataTypePurposeAppFunctionality"],
        },
        {
          NSPrivacyCollectedDataType: "NSPrivacyCollectedDataTypePhoneNumber",
          NSPrivacyCollectedDataTypeLinked: true,
          NSPrivacyCollectedDataTypeTracking: false,
          NSPrivacyCollectedDataTypePurposes: ["NSPrivacyCollectedDataTypePurposeAppFunctionality"],
        },
        {
          NSPrivacyCollectedDataType: "NSPrivacyCollectedDataTypeUserID",
          NSPrivacyCollectedDataTypeLinked: true,
          NSPrivacyCollectedDataTypeTracking: false,
          NSPrivacyCollectedDataTypePurposes: ["NSPrivacyCollectedDataTypePurposeAppFunctionality"],
        },
        {
          NSPrivacyCollectedDataType: "NSPrivacyCollectedDataTypeOtherUserContent",
          NSPrivacyCollectedDataTypeLinked: true,
          NSPrivacyCollectedDataTypeTracking: false,
          NSPrivacyCollectedDataTypePurposes: ["NSPrivacyCollectedDataTypePurposeAppFunctionality"],
        },
        {
          NSPrivacyCollectedDataType: "NSPrivacyCollectedDataTypeDeviceID",
          NSPrivacyCollectedDataTypeLinked: true,
          NSPrivacyCollectedDataTypeTracking: false,
          NSPrivacyCollectedDataTypePurposes: ["NSPrivacyCollectedDataTypePurposeAppFunctionality"],
        },
        {
          NSPrivacyCollectedDataType: "NSPrivacyCollectedDataTypeCrashData",
          NSPrivacyCollectedDataTypeLinked: false,
          NSPrivacyCollectedDataTypeTracking: false,
          NSPrivacyCollectedDataTypePurposes: ["NSPrivacyCollectedDataTypePurposeAppFunctionality"],
        },
      ],
    },
    // MOB-041: Explicitly no critical-alerts entitlement; respect iOS silent switch & Focus/DND.
    entitlements: {
      "aps-environment": APP_ENV === "staging" ? "development" : "production",
    },
  },
  android: {
    package: APP_ENV === "staging" ? "com.nilelink.logistics.staging" : "com.nilelink.logistics",
    versionCode: Number(process.env.NILELINK_ANDROID_VERSION_CODE || "1"),
    icon: "./assets/store/icons/ios-app-icon-1024.png",
    adaptiveIcon: {
      foregroundImage: "./assets/store/icons/android-adaptive-foreground.png",
      backgroundImage: "./assets/store/icons/android-adaptive-background.png",
      backgroundColor: "#A4492A",
      monochromeImage: "./assets/store/icons/android-adaptive-monochrome.png",
    },
    splash: {
      image: "./assets/splash-light.png",
      resizeMode: "contain",
      backgroundColor: "#fbf9f5",
      dark: {
        image: "./assets/splash-dark.png",
        resizeMode: "contain",
        backgroundColor: "#0d0c0b",
      },
    },
    ...(GOOGLE_SERVICES_FILE ? { googleServicesFile: GOOGLE_SERVICES_FILE } : {}),
    permissions: [
      "android.permission.POST_NOTIFICATIONS",
      "android.permission.VIBRATE",
      "android.permission.USE_BIOMETRIC",
      "android.permission.USE_FINGERPRINT",
      "android.permission.CAMERA",
    ],
    // MOB-038 (GP07) + MOB-041: Explicitly block broad gallery/SMS/contacts/location/AD_ID & DND bypass.
    blockedPermissions: [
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
    ],
  },
  plugins: [
    [
      "expo-notifications",
      {
        defaultChannel: "nilelink_general_stamp_v1",
        // The custom plugin installs the lowercase Android resource.
        sounds: process.env.EAS_BUILD_PLATFORM === "android" ? [] : ["./assets/notifications/Stamp-362622.wav"],
      },
    ],
    "./plugins/withNileLinkNotificationSound.js",
    "./plugins/withGooglePlayReadiness.js",
    "./plugins/withAppStoreReadiness.js",
  ],
  extra: {
    appEnv: APP_ENV,
    apiBaseUrl: API_BASE_URL,
    allowedApiHosts: ["nilelinklogistics.com", "staging.nilelinklogistics.com"],
    eas: {
      projectId: EAS_PROJECT_ID,
    },
    googlePlay: {
      compileSdkVersion: 36,
      targetSdkVersion: 36,
      minSdkVersion: 24,
      buildToolsVersion: "36.0.0",
      ndkVersion: "27.1.12297006",
      pageSize16KbAligned: true,
      playAppSigningEnabled: true,
      containsAds: false,
      privacyPolicyUrlEn: "https://nilelinklogistics.com/en/privacy",
      privacyPolicyUrlAr: "https://nilelinklogistics.com/ar/privacy",
      accountDeletionUrlEn: "https://nilelinklogistics.com/en/delete-account",
      accountDeletionUrlAr: "https://nilelinklogistics.com/ar/delete-account",
    },
    appStore: {
      bundleIdentifier: "com.nilelink.logistics",
      minimumXcodeMajor: 26,
      targetIosSdkMajor: 26,
      minimumDeploymentTarget: "15.1",
      effectiveSdkDeadline: "2026-04-28",
      usesNonExemptEncryption: false,
      trackingEnabled: false,
      attRequired: false,
      inAppPurchaseRequired: false,
      guideline313ePhysicalLogisticsOnly: true,
      privacyPolicyUrlEn: "https://nilelinklogistics.com/en/privacy",
      privacyPolicyUrlAr: "https://nilelinklogistics.com/ar/privacy",
      supportUrlEn: "https://nilelinklogistics.com/en/contact",
      accountDeletionUrlEn: "https://nilelinklogistics.com/en/delete-account",
    },
    notificationSound: {
      iosFilename: "Stamp-362622.wav",
      androidResourceName: "stamp_362622",
      androidRawFilename: "stamp_362622.wav",
      sha256: "d8838d1409cabab660e834f782db50652f0f0c16acf8852039ccab3467f70330",
      debounceWindowMs: 1000,
    },
  },
}

export default config
