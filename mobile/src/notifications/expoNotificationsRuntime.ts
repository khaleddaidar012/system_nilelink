/**
 * MOB-041 & MOB-015 — Expo Runtime Adapter for Android & iOS Notifications.
 *
 * Connects `expo-notifications` native APIs to the pure MOB-041 channel migration,
 * upgrade-preservation, and foreground presentation logic.
 */

import { Platform } from "react-native"
import * as Notifications from "expo-notifications"
import {
  ensureAndroidChannelsWithAdapter,
  getStandardPermissionRequestOptions,
  resolveForegroundPresentation,
  type AndroidChannelAdapter,
  type ChannelSetupReport,
} from "./notificationManager"
import {
  ANDROID_CHANNELS,
  type NotificationSoundPreferences,
} from "./soundConfig"
import type { AppLocale } from "../i18n/translations"
import type { ScheduledSystemNotification } from "./localSmartGrouper"

export type PermissionState = "granted" | "denied" | "undetermined"

const expoAndroidChannelAdapter: AndroidChannelAdapter = {
  async getChannel(channelId) {
    const channel = await Notifications.getNotificationChannelAsync(channelId)
    if (!channel) return null
    return {
      id: channel.id,
      importance: channel.importance,
      sound: channel.sound ?? null,
      bypassDnd: channel.bypassDnd,
    }
  },
  async setChannel(channelId, config) {
    await Notifications.setNotificationChannelAsync(channelId, {
      name: config.name,
      description: config.description,
      importance:
        config.importance === "high"
          ? Notifications.AndroidImportance.HIGH
          : Notifications.AndroidImportance.DEFAULT,
      sound: config.sound,
      enableVibrate: config.enableVibrate,
      vibrationPattern: config.enableVibrate ? [0, 120] : undefined,
      bypassDnd: false,
      showBadge: true,
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
    })
  },
}

/**
 * Initializes Android 8+ versioned channels on startup and preserves user customizations.
 * Returns null on iOS (iOS uses APNs `aps.sound` + bundled `Stamp-362622.wav`).
 */
export async function initializePlatformNotificationChannels(
  locale: AppLocale,
): Promise<ChannelSetupReport | null> {
  if (Platform.OS !== "android") return null
  return ensureAndroidChannelsWithAdapter(expoAndroidChannelAdapter, locale)
}

/**
 * Installs the Expo foreground notification handler so foreground alerts obey the
 * exact same silent-preceding / sound-final rules without ever playing a second manual sound.
 */
export function registerForegroundNotificationHandler(
  getPreferences: () => Pick<NotificationSoundPreferences, "soundEnabled" | "soundChoice">,
): void {
  Notifications.setNotificationHandler({
    handleNotification: async (notification) => {
      const content = notification.request.content
      const rawData = (content.data ?? {}) as Record<string, unknown>
      const stringData: Record<string, string | undefined> = {}
      for (const [k, v] of Object.entries(rawData)) {
        if (typeof v === "string") stringData[k] = v
      }

      const apsSound =
        typeof content.sound === "string"
          ? content.sound
          : content.sound === true
            ? "default"
            : null

      const decision = resolveForegroundPresentation(
        {
          platform: Platform.OS === "ios" ? "ios" : "android",
          apsSound,
          data: stringData,
        },
        getPreferences(),
      )

      return {
        shouldShowAlert: decision.shouldShowAlert,
        shouldShowBanner: decision.shouldShowBanner,
        shouldShowList: decision.shouldShowList,
        shouldPlaySound: decision.shouldPlaySound,
        shouldSetBadge: decision.shouldSetBadge,
      }
    },
  })
}

export async function readOsNotificationPermission(): Promise<PermissionState> {
  try {
    const settings = await Notifications.getPermissionsAsync()
    if (settings?.granted) return "granted"
    if (settings?.canAskAgain === false || settings?.status === "denied") return "denied"
    return "undetermined"
  } catch {
    return "undetermined"
  }
}

export async function requestOsNotificationPermission(): Promise<PermissionState> {
  try {
    const result = await Notifications.requestPermissionsAsync(getStandardPermissionRequestOptions())
    if (result?.granted) return "granted"
    return "denied"
  } catch {
    return "denied"
  }
}

/**
 * Retrieves the native FCM (Android) or APNs (iOS) device push token for backend registration.
 */
export async function getNativePushToken(): Promise<string | null> {
  try {
    const token = await Notifications.getDevicePushTokenAsync()
    return typeof token.data === "string" && token.data.length > 0 ? token.data : null
  } catch {
    return null
  }
}

/**
 * MOB-015: Subscribes to OS FCM/APNs push token rotation events so the backend
 * device registry stays in sync whenever the OS issues a fresh device token.
 */
export function subscribeToNativePushTokenRotation(
  onTokenRotated: (newPushToken: string) => void,
): () => void {
  const sub = Notifications.addPushTokenListener((event) => {
    const raw = (event as { data?: unknown } | null)?.data
    if (typeof raw === "string" && raw.trim().length > 0) {
      onTokenRotated(raw.trim())
    }
  })
  return () => {
    try {
      sub.remove()
    } catch {
      // Ignore cleanup errors
    }
  }
}

export interface NotificationTapPayload {
  deepLink: string | null
  notificationId: string | null
  targetUserId: string | null
  eventType: string | null
}

function extractNotificationTapPayload(rawData: Record<string, unknown>): NotificationTapPayload {
  const deepLink =
    typeof rawData.deepLink === "string" && rawData.deepLink.trim() ? rawData.deepLink.trim() : null
  const notificationId =
    typeof rawData.notificationId === "string" && rawData.notificationId.trim()
      ? rawData.notificationId.trim()
      : null
  const targetUserId =
    typeof rawData.targetUserId === "string" && rawData.targetUserId.trim()
      ? rawData.targetUserId.trim()
      : typeof rawData.userId === "string" && rawData.userId.trim()
        ? rawData.userId.trim()
        : null
  const eventType =
    typeof rawData.eventType === "string" && rawData.eventType.trim()
      ? rawData.eventType.trim()
      : null
  return { deepLink, notificationId, targetUserId, eventType }
}

/**
 * MOB-016 & MOB-058: Subscribes to user taps on OS push/local notifications (foreground & background)
 * and extracts `deepLink`, `notificationId`, `targetUserId`, and `eventType` cleanly.
 */
export function subscribeToNotificationTapResponses(
  onTap: (payload: NotificationTapPayload) => void,
): () => void {
  const sub = Notifications.addNotificationResponseReceivedListener((response) => {
    const rawData = (response.notification.request.content.data ?? {}) as Record<string, unknown>
    onTap(extractNotificationTapPayload(rawData))
  })
  return () => {
    try {
      sub.remove()
    } catch {
      // Ignore cleanup errors
    }
  }
}

/**
 * MOB-016 & MOB-058: Reads the notification that cold-started the app from a terminated state (if any).
 */
export async function getInitialNotificationDeepLink(): Promise<NotificationTapPayload | null> {
  try {
    const response = await Notifications.getLastNotificationResponseAsync()
    if (!response) return null
    const rawData = (response.notification.request.content.data ?? {}) as Record<string, unknown>
    const extracted = extractNotificationTapPayload(rawData)
    return extracted.deepLink || extracted.notificationId ? extracted : null
  } catch {
    return null
  }
}

/**
 * MOB-058: Clears presented tray notifications and pending local schedules on logout or
 * account switch so Account B never sees or opens Account A's stale alerts.
 */
export async function clearPresentedNotificationsForAccountSwitch(): Promise<void> {
  if (Platform.OS === "web") return
  try {
    await Promise.all([
      Notifications.dismissAllNotificationsAsync().catch(() => undefined),
      Notifications.cancelAllScheduledNotificationsAsync().catch(() => undefined),
    ])
  } catch {
    // Non-fatal cleanup
  }
}

/**
 * Schedules a single local OS notification with exact MOB-041 channel/sound routing.
 * Never triggers manual audio playback on top of the OS notification.
 */
export async function scheduleGroupedLocalNotification(item: ScheduledSystemNotification): Promise<void> {
  const content: Notifications.NotificationContentInput = {
    title: item.title,
    body: item.body,
    data: item.data,
    ...(Platform.OS === "ios"
      ? item.playSound && item.iosSound
        ? { sound: item.iosSound }
        : { sound: false }
      : {}),
  }

  await Notifications.scheduleNotificationAsync({
    identifier: item.eventId,
    content,
    trigger:
      Platform.OS === "android"
        ? {
            channelId: item.androidChannelId || ANDROID_CHANNELS.silentId,
          }
        : null,
  })
}
