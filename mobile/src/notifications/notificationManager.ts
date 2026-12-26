/**
 * MOB-041 — Mobile Notification Channels, Upgrade Migration & Foreground Policy.
 *
 * Pure testable logic separated cleanly from Expo native bindings so every Android/iOS
 * policy decision (fresh install, upgrade from legacy channel, foreground presentation,
 * muted/DND compliance, no double-sound, no critical alerts) is verified deterministically.
 */

import {
  ANDROID_CHANNELS,
  getAndroidChannelDefinitions,
  type NotificationSoundPreferences,
} from "./soundConfig"
import type { AppLocale } from "../i18n/translations"

export interface ExistingAndroidChannelInfo {
  id: string
  importance: number // 0 = NONE, 1 = MIN, 2 = LOW, 3 = DEFAULT, 4 = HIGH
  sound: string | null
  bypassDnd?: boolean
}

export interface AndroidChannelAdapter {
  getChannel(channelId: string): Promise<ExistingAndroidChannelInfo | null>
  setChannel(channelId: string, config: {
    name: string
    description: string
    sound: string | null
    importance: "high" | "default"
    enableVibrate: boolean
    bypassDnd: false
    showBadge: true
  }): Promise<void>
}

export interface ChannelSetupReport {
  isFreshInstall: boolean
  isUpgradeFromLegacy: boolean
  inheritedMutedPreference: boolean
  createdChannels: string[]
  preservedChannels: string[]
}

/**
 * Configures Android 8+ notification channels while respecting Android's immutability rules:
 * - On fresh install: creates all 3 versioned channels (`stamp_v1`, `silent_v1`, `system_v1`).
 * - On upgrade from an older app version with legacy channels (`default`, `nilelink_general`, etc.):
 *   creates the new versioned channels so `stamp_362622.wav` is bound cleanly, AND inspects
 *   whether the user had muted/disabled the legacy channel so their mute preference is inherited
 *   instead of unexpectedly turning sound back on.
 * - On repeat launches when versioned channels already exist: NEVER deletes or overwrites
 *   existing channels, preserving any user customization made in Android OS settings.
 */
export async function ensureAndroidChannelsWithAdapter(
  adapter: AndroidChannelAdapter,
  locale: AppLocale,
): Promise<ChannelSetupReport> {
  const definitions = getAndroidChannelDefinitions()
  const existingLegacy: ExistingAndroidChannelInfo[] = []
  for (const legacyId of ANDROID_CHANNELS.legacyIds) {
    const ch = await adapter.getChannel(legacyId)
    if (ch) existingLegacy.push(ch)
  }

  const createdChannels: string[] = []
  const preservedChannels: string[] = []

  for (const def of definitions) {
    const existing = await adapter.getChannel(def.id)
    if (existing) {
      // Respect user-defined OS channel preferences — never overwrite or delete!
      preservedChannels.push(def.id)
      continue
    }

    await adapter.setChannel(def.id, {
      name: locale === "ar" ? def.nameAr : def.nameEn,
      description: locale === "ar" ? def.descriptionAr : def.descriptionEn,
      sound: def.sound,
      importance: def.importance,
      enableVibrate: def.enableVibrate,
      bypassDnd: false,
      showBadge: true,
    })
    createdChannels.push(def.id)
  }

  const isUpgradeFromLegacy = existingLegacy.length > 0 && createdChannels.length > 0
  const isFreshInstall = existingLegacy.length === 0 && preservedChannels.length === 0
  const inheritedMutedPreference =
    isUpgradeFromLegacy &&
    existingLegacy.some((ch) => ch.importance === 0 || ch.sound === null)

  return {
    isFreshInstall,
    isUpgradeFromLegacy,
    inheritedMutedPreference,
    createdChannels,
    preservedChannels,
  }
}

export interface IncomingForegroundNotification {
  platform: "android" | "ios"
  /** Raw APNs `aps.sound` field if present on iOS, or Android payload sound/channel data */
  apsSound?: string | null
  data?: Record<string, string | undefined>
}

export interface ForegroundPresentationDecision {
  shouldShowAlert: boolean
  shouldShowBanner: boolean
  shouldShowList: boolean
  shouldPlaySound: boolean
  shouldSetBadge: boolean
  /** Always false: MOB-041 forbids manual sound playback on top of OS notifications. */
  playManualSound: false
}

/**
 * Determines how a notification arriving while the app is in the foreground is presented.
 * - Never suppresses the visual alert (every notification in a burst stays visible).
 * - Mirrors the backend's `playSound` / `aps.sound` decision so preceding group items stay silent
 *   in foreground as well as background/terminated states.
 * - Never plays an additional manual audio file (`playManualSound: false`).
 */
export function resolveForegroundPresentation(
  incoming: IncomingForegroundNotification,
  prefs: Pick<NotificationSoundPreferences, "soundEnabled" | "soundChoice">,
): ForegroundPresentationDecision {
  const backendSaysSilent = incoming.data?.playSound === "false"
  const userAllowsSound = prefs.soundEnabled && prefs.soundChoice !== "silent"

  let allowSystemSound = false
  if (userAllowsSound && !backendSaysSilent) {
    if (incoming.platform === "ios") {
      // On iOS, sound plays ONLY when APNs explicitly included `aps.sound`.
      allowSystemSound = typeof incoming.apsSound === "string" && incoming.apsSound.trim().length > 0
    } else {
      // On Android, sound plays ONLY when targeted to a non-silent channel.
      const channelId = incoming.data?.androidChannelId
      allowSystemSound = channelId !== ANDROID_CHANNELS.silentId
    }
  }

  return {
    shouldShowAlert: true,
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: allowSystemSound,
    shouldSetBadge: true,
    playManualSound: false,
  }
}

/**
 * Permission request payload enforced by MOB-041 & MOB-015:
 * NEVER requests iOS critical alerts (`allowCriticalAlerts: false`).
 */
export function getStandardPermissionRequestOptions() {
  return {
    ios: {
      allowAlert: true,
      allowBadge: true,
      allowSound: true,
      allowCriticalAlerts: false as const,
      provideAppNotificationSettings: true,
    },
  }
}
