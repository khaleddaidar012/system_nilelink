/**
 * MOB-041 — NileLink Notification Sound Policy & Cross-Platform Payload Builders.
 *
 * Single source of truth shared across backend push delivery, D1 storage,
 * and mobile integration contracts.
 *
 * Rules enforced:
 * - Approved asset: Stamp-362622.wav (exact original CC0 1.0 stamp sound, 642ms PCM WAV).
 * - Android: versioned channels for Stamp sound, System Default sound, and Silent visible alerts.
 * - Android group summaries MUST use GROUP_ALERT_CHILDREN / silent so summaries never ring.
 * - iOS: APNs `aps.sound` set to "Stamp-362622.wav" (or "default") ONLY on the final alert;
 *   `sound` field MUST BE OMITTED for preceding notifications or muted deliveries.
 * - NEVER request or emit iOS Critical Alerts or Android DND bypass flags.
 */

export type NotificationPlatform = "android" | "ios"
export type NotificationSoundPreference = "nilelink_stamp" | "system_default" | "silent"
export type NotificationSoundAction = "nilelink_stamp" | "system_default" | "silent"

export const APPROVED_NOTIFICATION_SOUND = {
  iosFilename: "Stamp-362622.wav",
  androidResourceName: "stamp_362622",
  androidRawFilename: "stamp_362622.wav",
  bytes: 30872,
  durationMs: 642,
  sha256: "d8838d1409cabab660e834f782db50652f0f0c16acf8852039ccab3467f70330",
  author: "kermite607",
  sourceUrl: "https://freesound.org/people/kermite607/sounds/362622/",
  licenseName: "CC0 1.0 Universal",
  licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
  sourceCommit: "2eca8bf490b4720e3e749f13bb5401a4c4108ef7",
} as const

export const ANDROID_NOTIFICATION_CHANNELS = {
  schemaVersion: 1,
  groupKey: "com.nilelink.logistics.NOTIFICATIONS",
  stampSound: "nilelink_general_stamp_v1",
  systemDefaultSound: "nilelink_general_system_v1",
  silentVisible: "nilelink_general_silent_v1",
  legacyIds: ["default", "nilelink_general", "nilelink_notifications"],
} as const

export const DEFAULT_GROUPING_DEBOUNCE_MS = 1000
export const MIN_GROUPING_DEBOUNCE_MS = 100
export const MAX_GROUPING_DEBOUNCE_MS = 10000
export const DEFAULT_DEDUPE_TTL_MS = 24 * 60 * 60 * 1000

export interface DeviceSoundPolicy {
  notificationsEnabled: boolean
  soundEnabled: boolean
  soundPreference: NotificationSoundPreference
}

export interface NotificationDeliveryEnvelope {
  eventId: string
  notificationId?: string
  userId: string
  deviceId: string
  platform: NotificationPlatform
  pushToken: string
  groupId: string
  batchId?: string | null
  sequenceIndex: number
  isFinalInGroup: boolean
  title: string
  body: string
  deepLink?: string | null
  eventType?: string | null
  badgeCount?: number
  extraData?: Record<string, string>
}

export interface ResolvedSoundDecision {
  shouldDeliver: boolean
  playSound: boolean
  soundAction: NotificationSoundAction
  androidChannelId: string
  androidSound?: string
  iosSound?: string
}

export function normalizeDebounceWindowMs(value?: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return DEFAULT_GROUPING_DEBOUNCE_MS
  return Math.min(MAX_GROUPING_DEBOUNCE_MS, Math.max(MIN_GROUPING_DEBOUNCE_MS, Math.round(value)))
}

export function resolveDeliverySoundDecision(
  policy: DeviceSoundPolicy,
  isFinalInGroup: boolean,
): ResolvedSoundDecision {
  if (!policy.notificationsEnabled) {
    return {
      shouldDeliver: false,
      playSound: false,
      soundAction: "silent",
      androidChannelId: ANDROID_NOTIFICATION_CHANNELS.silentVisible,
    }
  }

  // Preceding notifications in a burst/batch are ALWAYS visible but silent.
  if (!isFinalInGroup || !policy.soundEnabled || policy.soundPreference === "silent") {
    return {
      shouldDeliver: true,
      playSound: false,
      soundAction: "silent",
      androidChannelId: ANDROID_NOTIFICATION_CHANNELS.silentVisible,
    }
  }

  if (policy.soundPreference === "system_default") {
    return {
      shouldDeliver: true,
      playSound: true,
      soundAction: "system_default",
      androidChannelId: ANDROID_NOTIFICATION_CHANNELS.systemDefaultSound,
      androidSound: "default",
      iosSound: "default",
    }
  }

  return {
    shouldDeliver: true,
    playSound: true,
    soundAction: "nilelink_stamp",
    androidChannelId: ANDROID_NOTIFICATION_CHANNELS.stampSound,
    androidSound: APPROVED_NOTIFICATION_SOUND.androidResourceName,
    iosSound: APPROVED_NOTIFICATION_SOUND.iosFilename,
  }
}

export interface FcmMessagePayload {
  message: {
    token: string
    notification: {
      title: string
      body: string
    }
    data: Record<string, string>
    android: {
      priority: "HIGH" | "NORMAL"
      collapse_key?: undefined
      notification: {
        channel_id: string
        tag: string
        visibility: "PRIVATE"
        sound?: string
        default_sound?: boolean
        notification_count?: number
      }
    }
  }
}

export interface ApnsMessagePayload {
  headers: {
    "apns-push-type": "alert"
    "apns-priority": "10" | "5"
    "apns-collapse-id": string
    "apns-topic"?: string
  }
  body: {
    aps: {
      alert: {
        title: string
        body: string
      }
      sound?: string
      badge?: number
      "thread-id": string
      "interruption-level": "active"
      "mutable-content"?: number
    }
    eventId: string
    notificationId?: string
    groupId: string
    batchId?: string
    deepLink?: string
    eventType?: string
    playSound: "true" | "false"
    suppressClientManualSound: "true"
  }
}

/**
 * MOB-016: Produces lock-screen-safe push summary copy that hides monetary amounts,
 * customer PII, commercial registration numbers, and internal notes from locked screens
 * while keeping a clear operational action cue.
 */
export function buildLockScreenSafePushContent(params: {
  eventType?: string | null
  locale?: "ar" | "en"
}): { title: string; body: string } {
  const ar = params.locale !== "en"
  switch (params.eventType) {
    case "milestone_completed":
    case "tracking_update":
      return ar
        ? { title: "تحديث مرحلة شحنة", body: "اكتملت مرحلة جديدة. افتح التطبيق لعرض التفاصيل." }
        : { title: "Shipment milestone update", body: "A new milestone was completed. Open the app to view details." }
    case "quote_created":
    case "new_quote":
      return ar
        ? { title: "عرض سعر جديد", body: "صدر عرض سعر جديد لطلبك. افتح التطبيق للمراجعة." }
        : { title: "New quote available", body: "A new quote is ready for your request. Open the app to review." }
    case "quote_expiring":
      return ar
        ? { title: "قرب انتهاء عرض سعر", body: "يقترب موعد انتهاء عرض السعر. افتح التطبيق للمراجعة." }
        : { title: "Quote expiring soon", body: "A quote is nearing expiration. Open the app to review." }
    case "ucr_or_documents_required":
    case "documents_required":
      return ar
        ? { title: "مطلوب مستندات للطلب", body: "يرجى مراجعة المحادثة لاستكمال المستندات المطلوبة." }
        : { title: "Documents required", body: "Please check your thread to provide the requested documents." }
    case "invoice_issued":
      return ar
        ? { title: "إصدار فاتورة جديدة", body: "تم إصدار فاتورة جديدة لحساب شركتك. افتح التطبيق للعرض." }
        : { title: "New invoice issued", body: "A new invoice was issued for your company. Open the app to view." }
    case "document_expiring":
    case "document_rejected":
    case "document_expiring_or_rejected":
      return ar
        ? { title: "تحديث حالة مستند", body: "يوجد تنبيه حول صلاحية أو مراجعة أحد مستندات شركتك." }
        : { title: "Document status alert", body: "There is an update on one of your company documents." }
    case "message_received":
    case "chat_message":
      return ar
        ? { title: "رسالة جديدة من نايل لينك", body: "لديك رسالة جديدة من فريق التشغيل." }
        : { title: "New message from NileLink", body: "You have a new message from the operations team." }
    default:
      return ar
        ? { title: "إشعار جديد من نايل لينك", body: "لديك تحديث جديد. افتح التطبيق لعرض التفاصيل." }
        : { title: "New NileLink update", body: "You have a new update. Open the app to view details." }
  }
}

/**
 * Builds an FCM HTTP v1 payload for Android.
 * - Uses unique `tag` (= eventId) and NEVER shares a collapse_key so every notification displays individually.
 * - Sets `visibility: "PRIVATE"` so Android hides sensitive content on locked screens (MOB-016).
 * - Routes preceding notifications to `nilelink_general_silent_v1` (sound omitted) and final notification
 *   to `nilelink_general_stamp_v1` (with `stamp_362622`) or `nilelink_general_system_v1`.
 * - Instructs client with `suppressClientManualSound: "true"` and `groupAlertBehavior: "children"`.
 */
export function buildFcmPayload(
  envelope: NotificationDeliveryEnvelope,
  decision: ResolvedSoundDecision,
): FcmMessagePayload {
  const androidNotification: FcmMessagePayload["message"]["android"]["notification"] = {
    channel_id: decision.androidChannelId,
    tag: envelope.eventId,
    visibility: "PRIVATE",
  }

  if (decision.playSound && decision.androidSound) {
    if (decision.soundAction === "system_default") {
      androidNotification.default_sound = true
    } else {
      androidNotification.sound = decision.androidSound
    }
  }

  if (typeof envelope.badgeCount === "number" && Number.isInteger(envelope.badgeCount) && envelope.badgeCount >= 0) {
    androidNotification.notification_count = envelope.badgeCount
  }

  return {
    message: {
      token: envelope.pushToken,
      notification: {
        title: envelope.title,
        body: envelope.body,
      },
      data: {
        ...(envelope.extraData ?? {}),
        eventId: envelope.eventId,
        notificationId: envelope.notificationId ?? envelope.eventId,
        groupId: envelope.groupId,
        batchId: envelope.batchId ?? "",
        sequenceIndex: String(envelope.sequenceIndex),
        isFinalInGroup: envelope.isFinalInGroup ? "true" : "false",
        playSound: decision.playSound ? "true" : "false",
        soundAction: decision.soundAction,
        androidChannelId: decision.androidChannelId,
        androidGroupKey: ANDROID_NOTIFICATION_CHANNELS.groupKey,
        groupAlertBehavior: "children",
        suppressClientManualSound: "true",
        deepLink: envelope.deepLink ?? "",
        eventType: envelope.eventType ?? "",
      },
      android: {
        priority: decision.playSound ? "HIGH" : "NORMAL",
        notification: androidNotification,
      },
    },
  }
}

/**
 * Builds an Apple APNs payload for iOS.
 * - Sets `aps.sound` ONLY when `decision.playSound` is true.
 * - Explicitly OMITS `aps.sound` for preceding notifications in a group or muted users.
 * - NEVER sets Critical Alert fields or `interruption-level: "critical"`.
 * - Uses unique `apns-collapse-id` per `eventId` so every notification stays visible individually.
 */
export function buildApnsPayload(
  envelope: NotificationDeliveryEnvelope,
  decision: ResolvedSoundDecision,
  bundleId?: string,
): ApnsMessagePayload {
  const aps: ApnsMessagePayload["body"]["aps"] = {
    alert: {
      title: envelope.title,
      body: envelope.body,
    },
    "thread-id": ANDROID_NOTIFICATION_CHANNELS.groupKey,
    "interruption-level": "active",
  }

  if (decision.playSound && decision.iosSound) {
    aps.sound = decision.iosSound
  }

  if (typeof envelope.badgeCount === "number" && Number.isInteger(envelope.badgeCount) && envelope.badgeCount >= 0) {
    aps.badge = envelope.badgeCount
  }

  const headers: ApnsMessagePayload["headers"] = {
    "apns-push-type": "alert",
    "apns-priority": decision.playSound ? "10" : "5",
    "apns-collapse-id": envelope.eventId.slice(0, 64),
  }
  if (bundleId) {
    headers["apns-topic"] = bundleId
  }

  return {
    headers,
    body: {
      aps,
      eventId: envelope.eventId,
      ...(envelope.notificationId ? { notificationId: envelope.notificationId } : {}),
      groupId: envelope.groupId,
      ...(envelope.batchId ? { batchId: envelope.batchId } : {}),
      ...(envelope.deepLink ? { deepLink: envelope.deepLink } : {}),
      ...(envelope.eventType ? { eventType: envelope.eventType } : {}),
      playSound: decision.playSound ? "true" : "false",
      suppressClientManualSound: "true",
    },
  }
}
