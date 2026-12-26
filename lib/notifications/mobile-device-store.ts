/**
 * MOB-041 & MOB-015 — D1 Repository for Mobile Push Devices, Sound Preferences,
 * and Persistent Cross-Isolate Smart Notification Grouping.
 *
 * Works cleanly in Cloudflare Workers (stateless isolates backed by D1) as well
 * as local Node/Miniflare test environments.
 */

import { newAccountId } from "../db/repositories/accounts"
import type { D1Binding } from "../db/d1"
import {
  ANDROID_NOTIFICATION_CHANNELS,
  APPROVED_NOTIFICATION_SOUND,
  DEFAULT_GROUPING_DEBOUNCE_MS,
  normalizeDebounceWindowMs,
  resolveDeliverySoundDecision,
  type NotificationDeliveryEnvelope,
  type NotificationPlatform,
  type NotificationSoundAction,
  type NotificationSoundPreference,
  type ResolvedSoundDecision,
} from "./sound-policy"
import {
  dispatchToPushProvider,
  readPushProviderConfigFromEnv,
  type PushDispatchResult,
  type PushProviderConfig,
} from "./push-providers"

export interface MobilePushDeviceRecord {
  id: string
  userId: string
  deviceId: string
  platform: NotificationPlatform
  pushToken: string
  appVersion: string | null
  channelVersion: number
  notificationsEnabled: boolean
  soundEnabled: boolean
  soundPreference: NotificationSoundPreference
  locale: "ar" | "en"
  revokedAt: string | null
  createdAt: string
  updatedAt: string
}

export interface RegisterMobileDeviceInput {
  userId: string
  deviceId: string
  platform: NotificationPlatform
  pushToken: string
  appVersion?: string | null
  channelVersion?: number
  notificationsEnabled?: boolean
  soundEnabled?: boolean
  soundPreference?: NotificationSoundPreference
  locale?: "ar" | "en"
}

export interface UpdateSoundPreferencesInput {
  userId: string
  deviceId?: string
  notificationsEnabled?: boolean
  soundEnabled?: boolean
  soundPreference?: NotificationSoundPreference
  locale?: "ar" | "en"
}

export interface QueuedMobileNotificationInput {
  eventId: string
  notificationId?: string
  userId: string
  title: string
  body: string
  deepLink?: string | null
  eventType?: string | null
  batchId?: string | null
  badgeCount?: number
  extraData?: Record<string, string>
}

interface RawDeviceRow {
  id: string
  userId: string
  deviceId: string
  platform: NotificationPlatform
  pushToken: string
  appVersion: string | null
  channelVersion: number
  notificationsEnabled: number
  soundEnabled: number
  soundPreference: NotificationSoundPreference
  locale: "ar" | "en"
  revokedAt: string | null
  createdAt: string
  updatedAt: string
}

interface RawDeliveryRow {
  id: string
  userId: string
  deviceId: string
  eventId: string
  notificationId: string | null
  batchId: string | null
  groupId: string
  sequenceIndex: number
  title: string
  body: string
  deepLink: string | null
  eventType: string | null
  payloadJson: string
  soundAction: NotificationSoundAction
  androidChannelId: string | null
  iosSound: string | null
  deliveryState: "buffered" | "dispatched" | "failed" | "skipped_disabled"
  holdUntilMs: number | null
  providerMessageId: string | null
  errorCode: string | null
  createdAt: string
  dispatchedAt: string | null
}

function mapDeviceRow(row: RawDeviceRow): MobilePushDeviceRecord {
  return {
    id: row.id,
    userId: row.userId,
    deviceId: row.deviceId,
    platform: row.platform,
    pushToken: row.pushToken,
    appVersion: row.appVersion,
    channelVersion: row.channelVersion,
    notificationsEnabled: row.notificationsEnabled === 1,
    soundEnabled: row.soundEnabled === 1,
    soundPreference: row.soundPreference,
    locale: row.locale === "en" ? "en" : "ar",
    revokedAt: row.revokedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

export class D1MobileDeviceStore {
  private readonly db: D1Binding
  constructor(db: D1Binding) {
    this.db = db
  }

  /**
   * Registers or rotates a mobile push subscription.
   * Per MOB-015:
   * - If the same deviceId or pushToken previously belonged to another user (User A -> User B),
   *   immediately revokes User A's active subscription so User A's notifications never reach User B.
   * - Re-registering the same (userId, deviceId) updates the token in place (idempotent, single record).
   */
  async registerDevice(input: RegisterMobileDeviceInput, nowIso = new Date().toISOString()): Promise<MobilePushDeviceRecord> {
    const channelVersion = Math.max(1, input.channelVersion ?? ANDROID_NOTIFICATION_CHANNELS.schemaVersion)
    const notificationsEnabled = input.notificationsEnabled ?? true
    const soundEnabled = input.soundEnabled ?? true
    const soundPreference: NotificationSoundPreference = input.soundPreference ?? "nilelink_stamp"
    const locale: "ar" | "en" = input.locale === "en" ? "en" : "ar"

    const existingSameUser = await this.db
      .prepare("SELECT * FROM mobile_push_devices WHERE userId = ? AND deviceId = ? AND revokedAt IS NULL LIMIT 1")
      .bind(input.userId, input.deviceId)
      .first<RawDeviceRow>()

    // Revoke any OTHER user's active binding on the same deviceId or same pushToken.
    const statements = [
      this.db
        .prepare(
          "UPDATE mobile_push_devices SET revokedAt = ?, updatedAt = ? WHERE revokedAt IS NULL AND ((deviceId = ? AND userId != ?) OR (pushToken = ? AND (userId != ? OR deviceId != ?)))",
        )
        .bind(nowIso, nowIso, input.deviceId, input.userId, input.pushToken, input.userId, input.deviceId),
    ]

    let id: string
    if (existingSameUser) {
      id = existingSameUser.id
      statements.push(
        this.db
          .prepare(
            `UPDATE mobile_push_devices
             SET platform = ?, pushToken = ?, appVersion = ?, channelVersion = ?,
                 notificationsEnabled = ?, soundEnabled = ?, soundPreference = ?, locale = ?, updatedAt = ?
             WHERE id = ?`,
          )
          .bind(
            input.platform,
            input.pushToken,
            input.appVersion ?? existingSameUser.appVersion,
            channelVersion,
            notificationsEnabled ? 1 : 0,
            soundEnabled ? 1 : 0,
            soundPreference,
            locale,
            nowIso,
            id,
          ),
      )
    } else {
      id = newAccountId()
      statements.push(
        this.db
          .prepare(
            `INSERT INTO mobile_push_devices (
              id, userId, deviceId, platform, pushToken, appVersion, channelVersion,
              notificationsEnabled, soundEnabled, soundPreference, locale, revokedAt, createdAt, updatedAt
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
          )
          .bind(
            id,
            input.userId,
            input.deviceId,
            input.platform,
            input.pushToken,
            input.appVersion ?? null,
            channelVersion,
            notificationsEnabled ? 1 : 0,
            soundEnabled ? 1 : 0,
            soundPreference,
            locale,
            nowIso,
            nowIso,
          ),
      )
    }

    await this.db.batch(statements)
    const saved = await this.db.prepare("SELECT * FROM mobile_push_devices WHERE id = ?").bind(id).first<RawDeviceRow>()
    if (!saved) throw new Error("MOBILE_DEVICE_REGISTRATION_FAILED")
    return mapDeviceRow(saved)
  }

  async listActiveDevices(userId: string): Promise<MobilePushDeviceRecord[]> {
    const result = await this.db
      .prepare("SELECT * FROM mobile_push_devices WHERE userId = ? AND revokedAt IS NULL ORDER BY updatedAt DESC, id DESC")
      .bind(userId)
      .all<RawDeviceRow>()
    return result.results.map(mapDeviceRow)
  }

  async revokeDevice(userId: string, deviceId?: string, pushToken?: string, nowIso = new Date().toISOString()): Promise<number> {
    if (!deviceId && !pushToken) {
      const res = await this.db
        .prepare("UPDATE mobile_push_devices SET revokedAt = ?, updatedAt = ? WHERE userId = ? AND revokedAt IS NULL")
        .bind(nowIso, nowIso, userId)
        .run()
      return Number((res.meta as { changes?: number } | undefined)?.changes ?? 0)
    }
    const res = await this.db
      .prepare(
        "UPDATE mobile_push_devices SET revokedAt = ?, updatedAt = ? WHERE userId = ? AND revokedAt IS NULL AND (deviceId = ? OR pushToken = ?)",
      )
      .bind(nowIso, nowIso, userId, deviceId ?? "", pushToken ?? "")
      .run()
    return Number((res.meta as { changes?: number } | undefined)?.changes ?? 0)
  }

  async revokeByPushToken(pushToken: string, nowIso = new Date().toISOString()): Promise<void> {
    await this.db
      .prepare("UPDATE mobile_push_devices SET revokedAt = ?, updatedAt = ? WHERE pushToken = ? AND revokedAt IS NULL")
      .bind(nowIso, nowIso, pushToken)
      .run()
  }

  async updatePreferences(input: UpdateSoundPreferencesInput, nowIso = new Date().toISOString()): Promise<MobilePushDeviceRecord[]> {
    const devices = await this.listActiveDevices(input.userId)
    const targets = input.deviceId ? devices.filter((d) => d.deviceId === input.deviceId) : devices
    if (targets.length === 0) return []

    const statements = targets.map((device) =>
      this.db
        .prepare(
          `UPDATE mobile_push_devices
           SET notificationsEnabled = ?, soundEnabled = ?, soundPreference = ?, locale = ?, updatedAt = ?
           WHERE id = ?`,
        )
        .bind(
          (input.notificationsEnabled ?? device.notificationsEnabled) ? 1 : 0,
          (input.soundEnabled ?? device.soundEnabled) ? 1 : 0,
          input.soundPreference ?? device.soundPreference,
          input.locale ?? device.locale,
          nowIso,
          device.id,
        ),
    )

    await this.db.batch(statements)
    const refreshed = await this.listActiveDevices(input.userId)
    return input.deviceId ? refreshed.filter((d) => d.deviceId === input.deviceId) : refreshed
  }
}

export interface PersistentDispatchSummary {
  buffered: number
  dispatchedSilent: number
  dispatchedWithSound: number
  deduplicated: number
  skippedDisabled: number
  failed: number
}

export type PersistentDeliveryDispatcher = (
  envelope: NotificationDeliveryEnvelope,
  decision: ResolvedSoundDecision,
) => Promise<PushDispatchResult>

/**
 * MOB-015: Strictly redacted push delivery outcome log record.
 * Records ONLY non-sensitive operational fields (NEVER title, body, pushToken,
 * deepLink, or payloadJson).
 */
export interface RedactedPushDeliveryOutcomeLog {
  deliveryId: string
  userId: string
  deviceId: string
  platform: NotificationPlatform
  provider: "fcm" | "apns"
  status: PushDispatchResult["status"]
  delivered: boolean
  soundAction: NotificationSoundAction
  isFinalInGroup: boolean
  providerMessageId: string | null
  errorCode: string | null
  tokenRevoked: boolean
  dispatchedAt: string
}

export function formatRedactedDeliveryOutcomeLog(params: {
  deliveryId: string
  device: Pick<MobilePushDeviceRecord, "userId" | "deviceId" | "platform">
  decision: Pick<ResolvedSoundDecision, "soundAction" | "playSound">
  isFinalInGroup: boolean
  result: PushDispatchResult
  nowIso: string
}): RedactedPushDeliveryOutcomeLog {
  return {
    deliveryId: params.deliveryId,
    userId: params.device.userId,
    deviceId: params.device.deviceId,
    platform: params.device.platform,
    provider: params.result.provider,
    status: params.result.status,
    delivered: params.result.delivered,
    soundAction: params.decision.soundAction,
    isFinalInGroup: params.isFinalInGroup,
    providerMessageId: params.result.providerMessageId ?? null,
    errorCode: params.result.errorCode ?? null,
    tokenRevoked: params.result.status === "invalid_token",
    dispatchedAt: params.nowIso,
  }
}

/**
 * D1-backed persistent coordinator for Cloudflare Workers so smart grouping
 * works reliably even when the mobile application is backgrounded or terminated
 * AND when consecutive events hit different serverless Worker isolates.
 */
export class D1NotificationDeliveryCoordinator {
  readonly debounceWindowMs: number
  private readonly db: D1Binding
  private readonly devices: D1MobileDeviceStore
  private readonly dispatch: PersistentDeliveryDispatcher
  private readonly nowMs: () => number
  private readonly onDeliveryLogged?: (entry: RedactedPushDeliveryOutcomeLog) => void

  constructor(
    db: D1Binding,
    options: {
      debounceWindowMs?: number
      pushConfig?: PushProviderConfig
      dispatcher?: PersistentDeliveryDispatcher
      nowMs?: () => number
      onDeliveryLogged?: (entry: RedactedPushDeliveryOutcomeLog) => void
    } = {},
  ) {
    this.db = db
    this.debounceWindowMs = normalizeDebounceWindowMs(options.debounceWindowMs ?? DEFAULT_GROUPING_DEBOUNCE_MS)
    this.devices = new D1MobileDeviceStore(db)
    const config = options.pushConfig ?? readPushProviderConfigFromEnv()
    this.dispatch = options.dispatcher ?? ((env, dec) => dispatchToPushProvider(env, dec, config))
    this.nowMs = options.nowMs ?? (() => Date.now())
    this.onDeliveryLogged = options.onDeliveryLogged
  }

  private async tryInsertDeliveryRow(params: {
    id: string
    device: MobilePushDeviceRecord
    event: QueuedMobileNotificationInput
    groupId: string
    sequenceIndex: number
    decision: ResolvedSoundDecision
    state: "buffered" | "dispatched" | "skipped_disabled"
    holdUntilMs: number | null
    nowIso: string
  }): Promise<boolean> {
    const payloadJson = JSON.stringify({
      badgeCount: params.event.badgeCount,
      extraData: params.event.extraData ?? {},
    })
    const res = await this.db
      .prepare(
        `INSERT OR IGNORE INTO mobile_notification_deliveries (
          id, userId, deviceId, eventId, notificationId, batchId, groupId, sequenceIndex,
          title, body, deepLink, eventType, payloadJson, soundAction, androidChannelId,
          iosSound, deliveryState, holdUntilMs, providerMessageId, errorCode, createdAt, dispatchedAt
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?)`,
      )
      .bind(
        params.id,
        params.device.userId,
        params.device.deviceId,
        params.event.eventId,
        params.event.notificationId ?? params.event.eventId,
        params.event.batchId ?? null,
        params.groupId,
        params.sequenceIndex,
        params.event.title,
        params.event.body,
        params.event.deepLink ?? null,
        params.event.eventType ?? null,
        payloadJson,
        params.decision.soundAction,
        params.decision.androidChannelId,
        params.decision.iosSound ?? null,
        params.state,
        params.holdUntilMs,
        params.nowIso,
        params.state === "dispatched" ? params.nowIso : null,
      )
      .run()
    return Number((res.meta as { changes?: number } | undefined)?.changes ?? 0) === 1
  }

  private async executeProviderDispatch(
    deliveryId: string,
    device: MobilePushDeviceRecord,
    envelope: NotificationDeliveryEnvelope,
    decision: ResolvedSoundDecision,
    nowIso: string,
  ): Promise<PushDispatchResult> {
    const result = await this.dispatch(envelope, decision)
    if (result.status === "invalid_token") {
      await this.devices.revokeByPushToken(device.pushToken, nowIso)
    }
    const logEntry = formatRedactedDeliveryOutcomeLog({
      deliveryId,
      device,
      decision,
      isFinalInGroup: envelope.isFinalInGroup,
      result,
      nowIso,
    })
    if (this.onDeliveryLogged) {
      this.onDeliveryLogged(logEntry)
    }
    const nextState = result.delivered ? "dispatched" : "failed"
    await this.db
      .prepare(
        `UPDATE mobile_notification_deliveries
         SET soundAction = ?, androidChannelId = ?, iosSound = ?,
             deliveryState = ?, holdUntilMs = NULL,
             providerMessageId = ?, errorCode = ?, dispatchedAt = ?
         WHERE id = ?`,
      )
      .bind(
        decision.soundAction,
        decision.androidChannelId,
        decision.iosSound ?? null,
        nextState,
        result.providerMessageId ?? null,
        result.errorCode ?? null,
        nowIso,
        deliveryId,
      )
      .run()
    return result
  }

  private async flushBufferedForDeviceSilently(
    device: MobilePushDeviceRecord,
    nowIso: string,
    summary: PersistentDispatchSummary,
  ): Promise<{ groupId: string; nextSequenceIndex: number } | null> {
    const bufferedRows = await this.db
      .prepare(
        `SELECT * FROM mobile_notification_deliveries
         WHERE userId = ? AND deviceId = ? AND deliveryState = 'buffered'
         ORDER BY sequenceIndex ASC, createdAt ASC`,
      )
      .bind(device.userId, device.deviceId)
      .all<RawDeliveryRow>()

    if (bufferedRows.results.length === 0) return null

    let lastGroupId = bufferedRows.results[0].groupId
    let maxSeq = bufferedRows.results[0].sequenceIndex

    for (const row of bufferedRows.results) {
      lastGroupId = row.groupId
      if (row.sequenceIndex > maxSeq) maxSeq = row.sequenceIndex

      const parsed = JSON.parse(row.payloadJson || "{}") as { badgeCount?: number; extraData?: Record<string, string> }
      const silentDecision = resolveDeliverySoundDecision(
        {
          notificationsEnabled: device.notificationsEnabled,
          soundEnabled: device.soundEnabled,
          soundPreference: device.soundPreference,
        },
        false,
      )
      const envelope: NotificationDeliveryEnvelope = {
        eventId: row.eventId,
        notificationId: row.notificationId ?? row.eventId,
        userId: device.userId,
        deviceId: device.deviceId,
        platform: device.platform,
        pushToken: device.pushToken,
        groupId: row.groupId,
        batchId: row.batchId,
        sequenceIndex: row.sequenceIndex,
        isFinalInGroup: false,
        title: row.title,
        body: row.body,
        deepLink: row.deepLink,
        eventType: row.eventType,
        badgeCount: parsed.badgeCount,
        extraData: parsed.extraData,
      }
      const res = await this.executeProviderDispatch(row.id, device, envelope, silentDecision, nowIso)
      if (res.delivered) summary.dispatchedSilent += 1
      else summary.failed += 1
    }

    return { groupId: lastGroupId, nextSequenceIndex: maxSeq + 1 }
  }

  /**
   * Enqueues a single independent notification for a user across all active mobile devices
   * using D1-backed trailing debounce (`debounceWindowMs`, default 1,000 ms).
   */
  async enqueueSingle(event: QueuedMobileNotificationInput): Promise<PersistentDispatchSummary> {
    const summary: PersistentDispatchSummary = {
      buffered: 0,
      dispatchedSilent: 0,
      dispatchedWithSound: 0,
      deduplicated: 0,
      skippedDisabled: 0,
      failed: 0,
    }
    const devices = await this.devices.listActiveDevices(event.userId)
    const currentMs = this.nowMs()
    const nowIso = new Date(currentMs).toISOString()

    for (const device of devices) {
      const alreadyExists = await this.db
        .prepare("SELECT id FROM mobile_notification_deliveries WHERE userId = ? AND deviceId = ? AND eventId = ? LIMIT 1")
        .bind(device.userId, device.deviceId, event.eventId)
        .first<{ id: string }>()
      if (alreadyExists) {
        summary.deduplicated += 1
        continue
      }

      if (!device.notificationsEnabled) {
        const disabledDecision = resolveDeliverySoundDecision(
          { notificationsEnabled: false, soundEnabled: device.soundEnabled, soundPreference: device.soundPreference },
          false,
        )
        const inserted = await this.tryInsertDeliveryRow({
          id: newAccountId(),
          device,
          event,
          groupId: `disabled_${currentMs}`,
          sequenceIndex: 0,
          decision: disabledDecision,
          state: "skipped_disabled",
          holdUntilMs: null,
          nowIso,
        })
        if (inserted) summary.skippedDisabled += 1
        else summary.deduplicated += 1
        continue
      }

      // If another event was buffered for this device, flush it SILENTLY right now.
      const prev = await this.flushBufferedForDeviceSilently(device, nowIso, summary)
      const groupId = prev?.groupId ?? `grp_${newAccountId()}`
      const sequenceIndex = prev?.nextSequenceIndex ?? 0

      // Hold the newest event until `currentMs + debounceWindowMs`.
      const finalDecision = resolveDeliverySoundDecision(
        {
          notificationsEnabled: device.notificationsEnabled,
          soundEnabled: device.soundEnabled,
          soundPreference: device.soundPreference,
        },
        true,
      )
      const inserted = await this.tryInsertDeliveryRow({
        id: newAccountId(),
        device,
        event,
        groupId,
        sequenceIndex,
        decision: finalDecision,
        state: "buffered",
        holdUntilMs: currentMs + this.debounceWindowMs,
        nowIso,
      })
      if (inserted) summary.buffered += 1
      else summary.deduplicated += 1
    }

    return summary
  }

  /**
   * Dispatches a known batch of notifications for a user:
   * - Deduplicates before grouping.
   * - Flushes any previously buffered alert silently.
   * - Dispatches items 0..N-2 silently and item N-1 with sound immediately.
   */
  async dispatchKnownBatch(
    userId: string,
    events: QueuedMobileNotificationInput[],
    batchId = `batch_${newAccountId()}`,
  ): Promise<PersistentDispatchSummary> {
    const summary: PersistentDispatchSummary = {
      buffered: 0,
      dispatchedSilent: 0,
      dispatchedWithSound: 0,
      deduplicated: 0,
      skippedDisabled: 0,
      failed: 0,
    }
    if (events.length === 0) return summary

    const devices = await this.devices.listActiveDevices(userId)
    const currentMs = this.nowMs()
    const nowIso = new Date(currentMs).toISOString()

    for (const device of devices) {
      // Deduplicate against D1 AND within the batch before determining the final alert.
      const seenInBatch = new Set<string>()
      const uniqueEvents: QueuedMobileNotificationInput[] = []

      for (const rawEvent of events) {
        if (rawEvent.userId !== userId) continue
        if (seenInBatch.has(rawEvent.eventId)) {
          summary.deduplicated += 1
          continue
        }
        seenInBatch.add(rawEvent.eventId)
        const exists = await this.db
          .prepare("SELECT id FROM mobile_notification_deliveries WHERE userId = ? AND deviceId = ? AND eventId = ? LIMIT 1")
          .bind(device.userId, device.deviceId, rawEvent.eventId)
          .first<{ id: string }>()
        if (exists) {
          summary.deduplicated += 1
          continue
        }
        uniqueEvents.push({ ...rawEvent, batchId })
      }

      if (uniqueEvents.length === 0) continue

      if (!device.notificationsEnabled) {
        for (const event of uniqueEvents) {
          const disabledDecision = resolveDeliverySoundDecision(
            { notificationsEnabled: false, soundEnabled: device.soundEnabled, soundPreference: device.soundPreference },
            false,
          )
          const inserted = await this.tryInsertDeliveryRow({
            id: newAccountId(),
            device,
            event,
            groupId: batchId,
            sequenceIndex: 0,
            decision: disabledDecision,
            state: "skipped_disabled",
            holdUntilMs: null,
            nowIso,
          })
          if (inserted) summary.skippedDisabled += 1
          else summary.deduplicated += 1
        }
        continue
      }

      const prev = await this.flushBufferedForDeviceSilently(device, nowIso, summary)
      const groupId = prev?.groupId ?? batchId
      let seq = prev?.nextSequenceIndex ?? 0

      for (let i = 0; i < uniqueEvents.length; i += 1) {
        const event = uniqueEvents[i]
        const isFinal = i === uniqueEvents.length - 1
        const decision = resolveDeliverySoundDecision(
          {
            notificationsEnabled: device.notificationsEnabled,
            soundEnabled: device.soundEnabled,
            soundPreference: device.soundPreference,
          },
          isFinal,
        )
        const deliveryId = newAccountId()
        const inserted = await this.tryInsertDeliveryRow({
          id: deliveryId,
          device,
          event,
          groupId,
          sequenceIndex: seq,
          decision,
          state: "buffered",
          holdUntilMs: null,
          nowIso,
        })
        if (!inserted) {
          summary.deduplicated += 1
          continue
        }

        const envelope: NotificationDeliveryEnvelope = {
          eventId: event.eventId,
          notificationId: event.notificationId ?? event.eventId,
          userId: device.userId,
          deviceId: device.deviceId,
          platform: device.platform,
          pushToken: device.pushToken,
          groupId,
          batchId,
          sequenceIndex: seq,
          isFinalInGroup: isFinal,
          title: event.title,
          body: event.body,
          deepLink: event.deepLink ?? null,
          eventType: event.eventType ?? null,
          badgeCount: event.badgeCount,
          extraData: event.extraData,
        }
        seq += 1

        const res = await this.executeProviderDispatch(deliveryId, device, envelope, decision, nowIso)
        if (res.delivered) {
          if (decision.playSound) summary.dispatchedWithSound += 1
          else summary.dispatchedSilent += 1
        } else {
          summary.failed += 1
        }
      }
    }

    return summary
  }

  /**
   * Drains all buffered notifications whose quiet debounce window (`holdUntilMs <= nowMs`)
   * has elapsed and dispatches each final notification with its allowed sound.
   */
  async drainExpiredBuffered(limit = 50): Promise<PersistentDispatchSummary> {
    const summary: PersistentDispatchSummary = {
      buffered: 0,
      dispatchedSilent: 0,
      dispatchedWithSound: 0,
      deduplicated: 0,
      skippedDisabled: 0,
      failed: 0,
    }
    const currentMs = this.nowMs()
    const nowIso = new Date(currentMs).toISOString()

    const dueRows = await this.db
      .prepare(
        `SELECT * FROM mobile_notification_deliveries
         WHERE deliveryState = 'buffered' AND holdUntilMs IS NOT NULL AND holdUntilMs <= ?
         ORDER BY holdUntilMs ASC, sequenceIndex ASC
         LIMIT ?`,
      )
      .bind(currentMs, Math.min(200, Math.max(1, limit)))
      .all<RawDeliveryRow>()

    for (const row of dueRows.results) {
      // Optimistically claim this buffered row so concurrent drain workers cannot double-send.
      const claim = await this.db
        .prepare("UPDATE mobile_notification_deliveries SET holdUntilMs = NULL WHERE id = ? AND deliveryState = 'buffered' AND holdUntilMs IS NOT NULL")
        .bind(row.id)
        .run()
      if (Number((claim.meta as { changes?: number } | undefined)?.changes ?? 0) !== 1) {
        continue
      }

      const rawDevice = await this.db
        .prepare("SELECT * FROM mobile_push_devices WHERE userId = ? AND deviceId = ? AND revokedAt IS NULL LIMIT 1")
        .bind(row.userId, row.deviceId)
        .first<RawDeviceRow>()

      if (!rawDevice) {
        await this.db
          .prepare("UPDATE mobile_notification_deliveries SET deliveryState = 'skipped_disabled', errorCode = 'DEVICE_REVOKED', dispatchedAt = ? WHERE id = ?")
          .bind(nowIso, row.id)
          .run()
        summary.skippedDisabled += 1
        continue
      }

      const device = mapDeviceRow(rawDevice)
      const decision = resolveDeliverySoundDecision(
        {
          notificationsEnabled: device.notificationsEnabled,
          soundEnabled: device.soundEnabled,
          soundPreference: device.soundPreference,
        },
        true,
      )
      if (!decision.shouldDeliver) {
        await this.db
          .prepare("UPDATE mobile_notification_deliveries SET deliveryState = 'skipped_disabled', dispatchedAt = ? WHERE id = ?")
          .bind(nowIso, row.id)
          .run()
        summary.skippedDisabled += 1
        continue
      }

      const parsed = JSON.parse(row.payloadJson || "{}") as { badgeCount?: number; extraData?: Record<string, string> }
      const envelope: NotificationDeliveryEnvelope = {
        eventId: row.eventId,
        notificationId: row.notificationId ?? row.eventId,
        userId: device.userId,
        deviceId: device.deviceId,
        platform: device.platform,
        pushToken: device.pushToken,
        groupId: row.groupId,
        batchId: row.batchId,
        sequenceIndex: row.sequenceIndex,
        isFinalInGroup: true,
        title: row.title,
        body: row.body,
        deepLink: row.deepLink,
        eventType: row.eventType,
        badgeCount: parsed.badgeCount,
        extraData: parsed.extraData,
      }

      const res = await this.executeProviderDispatch(row.id, device, envelope, decision, nowIso)
      if (res.delivered) {
        if (decision.playSound) summary.dispatchedWithSound += 1
        else summary.dispatchedSilent += 1
      } else {
        summary.failed += 1
      }
    }

    return summary
  }
}

export function getApprovedSoundMetadataPayload() {
  return {
    approvedSound: APPROVED_NOTIFICATION_SOUND,
    androidChannels: ANDROID_NOTIFICATION_CHANNELS,
    defaultDebounceWindowMs: DEFAULT_GROUPING_DEBOUNCE_MS,
  }
}
