/**
 * MOB-041 — Mobile Notification Sound Configuration & Channel Upgrade Policy.
 */

export type SoundChoice = "nilelink_stamp" | "system_default" | "silent"

export const APPROVED_SOUND = {
  iosFilename: "Stamp-362622.wav",
  androidResourceName: "stamp_362622",
  androidRawFilename: "stamp_362622.wav",
  sha256: "d8838d1409cabab660e834f782db50652f0f0c16acf8852039ccab3467f70330",
  bytes: 30872,
  durationMs: 642,
  author: "kermite607",
  sourceUrl: "https://freesound.org/people/kermite607/sounds/362622/",
  license: "CC0 1.0 Universal",
  licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
} as const

export const ANDROID_CHANNELS = {
  schemaVersion: 1,
  groupKey: "com.nilelink.logistics.NOTIFICATIONS",
  stampId: "nilelink_general_stamp_v1",
  silentId: "nilelink_general_silent_v1",
  systemDefaultId: "nilelink_general_system_v1",
  legacyIds: ["default", "nilelink_general", "nilelink_notifications"] as const,
} as const

export const DEFAULT_DEBOUNCE_WINDOW_MS = 1000

export interface NotificationSoundPreferences {
  soundEnabled: boolean
  soundChoice: SoundChoice
  channelSchemaVersion: number
  updatedAt: string
}

export const DEFAULT_SOUND_PREFERENCES: NotificationSoundPreferences = {
  soundEnabled: true,
  soundChoice: "nilelink_stamp",
  channelSchemaVersion: ANDROID_CHANNELS.schemaVersion,
  updatedAt: "2026-01-01T00:00:00.000Z",
}

export interface ChannelDescriptor {
  id: string
  nameAr: string
  nameEn: string
  descriptionAr: string
  descriptionEn: string
  sound: string | null
  importance: "high" | "default"
  enableVibrate: boolean
  bypassDnd: false
  showBadge: true
}

export function getAndroidChannelDefinitions(): ChannelDescriptor[] {
  return [
    {
      id: ANDROID_CHANNELS.stampId,
      nameAr: "إشعارات نايل لينك (صوت الختم)",
      nameEn: "NileLink Alerts (Stamp Sound)",
      descriptionAr: "تنبيهات الطلبات والشحنات والفواتير بصوت الختم المعتمد لآخر إشعار في كل دفعة.",
      descriptionEn: "Order, shipment, and invoice alerts with the approved stamp sound on the final alert per group.",
      sound: APPROVED_SOUND.androidRawFilename,
      importance: "high",
      enableVibrate: true,
      bypassDnd: false,
      showBadge: true,
    },
    {
      id: ANDROID_CHANNELS.silentId,
      nameAr: "إشعارات نايل لينك (مرئية بلا صوت)",
      nameEn: "NileLink Alerts (Silent Group Items)",
      descriptionAr: "يعرض الإشعارات السابقة ضمن نفس الدفعة بشكل مرئي دون تكرار الصوت.",
      descriptionEn: "Displays preceding notifications within a burst visibly without repeating sound.",
      sound: null,
      importance: "default",
      enableVibrate: false,
      bypassDnd: false,
      showBadge: true,
    },
    {
      id: ANDROID_CHANNELS.systemDefaultId,
      nameAr: "إشعارات نايل لينك (صوت النظام)",
      nameEn: "NileLink Alerts (System Default)",
      descriptionAr: "تنبيهات نايل لينك باستخدام نغمة الإشعارات الافتراضية للجهاز.",
      descriptionEn: "NileLink alerts using your device's default notification sound.",
      sound: "default",
      importance: "high",
      enableVibrate: true,
      bypassDnd: false,
      showBadge: true,
    },
  ]
}

/**
 * Resolves the effective channel ID on Android or APNs sound value on iOS for a notification
 * given user preferences and whether it is the final notification in a group.
 */
export function resolveClientNotificationRouting(
  prefs: Pick<NotificationSoundPreferences, "soundEnabled" | "soundChoice">,
  isFinalInGroup: boolean,
): {
  playSound: boolean
  androidChannelId: string
  iosSound?: string
} {
  if (!isFinalInGroup || !prefs.soundEnabled || prefs.soundChoice === "silent") {
    return {
      playSound: false,
      androidChannelId: ANDROID_CHANNELS.silentId,
      iosSound: undefined,
    }
  }
  if (prefs.soundChoice === "system_default") {
    return {
      playSound: true,
      androidChannelId: ANDROID_CHANNELS.systemDefaultId,
      iosSound: "default",
    }
  }
  return {
    playSound: true,
    androidChannelId: ANDROID_CHANNELS.stampId,
    iosSound: APPROVED_SOUND.iosFilename,
  }
}
