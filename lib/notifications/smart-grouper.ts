/**
 * MOB-041 — Server-Side Smart Notification Grouping & Trailing-Debounce Engine.
 *
 * Guarantees:
 * 1. Pre-grouping deduplication by (userId, deviceId, eventId): duplicate event deliveries
 *    (including re-delivery of the final alert) are rejected BEFORE touching the group buffer.
 * 2. Every distinct notification is displayed individually in arrival order — zero suppression,
 *    zero replacement by a sound-playing summary.
 * 3. Known batches (`enqueueBatch` with `sealBatch: true`): immediately identifies the final
 *    unique event in the batch; dispatches 0..N-2 silently and N-1 with sound.
 * 4. Rapid consecutive independent notifications (`enqueue`): holds ONLY the newest event for a
 *    configurable trailing quiet window (default 1,000 ms). When a newer event arrives before the
 *    window expires, the previously held event is immediately dispatched SILENTLY and the timer is
 *    renewed for the newer event. Once quiet for `debounceWindowMs`, the final event is dispatched
 *    WITH SOUND.
 * 5. Subsequent independent groups after flush/seal start a fresh group and play 1 new sound.
 * 6. Per-(userId, deviceId) async mutex eliminates race conditions under concurrent deliveries.
 */

import {
  DEFAULT_DEDUPE_TTL_MS,
  DEFAULT_GROUPING_DEBOUNCE_MS,
  normalizeDebounceWindowMs,
  resolveDeliverySoundDecision,
  type DeviceSoundPolicy,
  type NotificationDeliveryEnvelope,
  type NotificationPlatform,
  type ResolvedSoundDecision,
} from "./sound-policy"

export interface IncomingPushNotificationEvent {
  eventId: string
  notificationId?: string
  userId: string
  deviceId: string
  platform: NotificationPlatform
  pushToken: string
  policy: DeviceSoundPolicy
  title: string
  body: string
  deepLink?: string | null
  eventType?: string | null
  batchId?: string | null
  badgeCount?: number
  extraData?: Record<string, string>
}

export interface DispatchedNotificationRecord {
  envelope: NotificationDeliveryEnvelope
  decision: ResolvedSoundDecision
  dispatchedAtMs: number
}

export type NotificationDispatchCallback = (
  envelope: NotificationDeliveryEnvelope,
  decision: ResolvedSoundDecision,
) => Promise<void> | void

export interface DedupeStore {
  hasSeen(scopeKey: string, eventId: string, nowMs: number): Promise<boolean> | boolean
  markSeen(scopeKey: string, eventId: string, expiresAtMs: number): Promise<void> | void
}

export interface SmartNotificationGrouperOptions {
  debounceWindowMs?: number
  dedupeTtlMs?: number
  dedupeStore?: DedupeStore
  now?: () => number
  scheduleTimer?: (fn: () => void, delayMs: number) => unknown
  clearTimer?: (handle: unknown) => void
  onDispatch: NotificationDispatchCallback
}

export interface EnqueueResult {
  status: "buffered" | "dispatched" | "deduplicated" | "skipped_disabled"
  eventId: string
  groupId?: string
  dispatchedCount: number
}

export interface EnqueueBatchOptions {
  batchId?: string
  /**
   * When true (default for known batches), directly identifies the final unique event in
   * the batch and dispatches it with sound immediately without waiting for the debounce timer.
   * When false, keeps the final item in the trailing debounce buffer in case more events follow.
   */
  sealBatch?: boolean
}

export interface EnqueueBatchResult {
  groupId: string | null
  acceptedCount: number
  deduplicatedCount: number
  skippedDisabledCount: number
  dispatchedCount: number
}

export class InMemoryDedupeStore implements DedupeStore {
  private readonly seen = new Map<string, number>()

  hasSeen(scopeKey: string, eventId: string, nowMs: number): boolean {
    const key = `${scopeKey}::${eventId}`
    const expiresAt = this.seen.get(key)
    if (expiresAt === undefined) return false
    if (expiresAt <= nowMs) {
      this.seen.delete(key)
      return false
    }
    return true
  }

  markSeen(scopeKey: string, eventId: string, expiresAtMs: number): void {
    const key = `${scopeKey}::${eventId}`
    this.seen.set(key, expiresAtMs)
  }

  prune(nowMs: number): void {
    for (const [key, expiresAt] of this.seen.entries()) {
      if (expiresAt <= nowMs) this.seen.delete(key)
    }
  }
}

interface PendingSlot {
  groupId: string
  sequenceIndex: number
  event: IncomingPushNotificationEvent
  timerHandle: unknown | null
  generation: number
}

export class SmartNotificationGrouper {
  readonly debounceWindowMs: number
  private readonly dedupeTtlMs: number
  private readonly dedupeStore: DedupeStore
  private readonly now: () => number
  private readonly scheduleTimer: (fn: () => void, delayMs: number) => unknown
  private readonly clearTimer: (handle: unknown) => void
  private readonly onDispatch: NotificationDispatchCallback

  private readonly pending = new Map<string, PendingSlot>()
  private readonly locks = new Map<string, Promise<void>>()
  private groupCounter = 0

  constructor(options: SmartNotificationGrouperOptions) {
    this.debounceWindowMs = normalizeDebounceWindowMs(options.debounceWindowMs ?? DEFAULT_GROUPING_DEBOUNCE_MS)
    this.dedupeTtlMs = Math.max(1000, options.dedupeTtlMs ?? DEFAULT_DEDUPE_TTL_MS)
    this.dedupeStore = options.dedupeStore ?? new InMemoryDedupeStore()
    this.now = options.now ?? (() => Date.now())
    this.scheduleTimer = options.scheduleTimer ?? ((fn, ms) => setTimeout(fn, ms))
    this.clearTimer = options.clearTimer ?? ((handle) => clearTimeout(handle as ReturnType<typeof setTimeout>))
    this.onDispatch = options.onDispatch
  }

  private scopeKey(userId: string, deviceId: string): string {
    return `${userId}::${deviceId}`
  }

  private nextGroupId(prefix = "grp"): string {
    this.groupCounter += 1
    return `${prefix}_${this.now()}_${this.groupCounter}`
  }

  /** Serializes all operations for a given (userId, deviceId) to eliminate race conditions. */
  private async withScopeLock<T>(key: string, task: () => Promise<T>): Promise<T> {
    const previous = this.locks.get(key) ?? Promise.resolve()
    let release!: () => void
    const current = new Promise<void>((resolve) => {
      release = resolve
    })
    const chained = previous.then(() => current)
    this.locks.set(key, chained)
    await previous
    try {
      return await task()
    } finally {
      release()
      if (this.locks.get(key) === chained) {
        this.locks.delete(key)
      }
    }
  }

  private async dispatchOne(
    event: IncomingPushNotificationEvent,
    groupId: string,
    sequenceIndex: number,
    isFinalInGroup: boolean,
  ): Promise<boolean> {
    const decision = resolveDeliverySoundDecision(event.policy, isFinalInGroup)
    if (!decision.shouldDeliver) {
      return false
    }
    const envelope: NotificationDeliveryEnvelope = {
      eventId: event.eventId,
      notificationId: event.notificationId ?? event.eventId,
      userId: event.userId,
      deviceId: event.deviceId,
      platform: event.platform,
      pushToken: event.pushToken,
      groupId,
      batchId: event.batchId ?? null,
      sequenceIndex,
      isFinalInGroup,
      title: event.title,
      body: event.body,
      deepLink: event.deepLink ?? null,
      eventType: event.eventType ?? null,
      badgeCount: event.badgeCount,
      extraData: event.extraData,
    }
    await this.onDispatch(envelope, decision)
    return true
  }

  /**
   * Enqueues a single independent notification using trailing debounce (`debounceWindowMs`).
   * - Deduplicates by (userId, deviceId, eventId) before grouping.
   * - If another event is already buffered for this user+device, immediately dispatches that
   *   previous event SILENTLY and replaces the buffer with the newer event, renewing the timer.
   * - Once the quiet window elapses with no newer event, dispatches the buffered final event WITH SOUND.
   */
  async enqueue(event: IncomingPushNotificationEvent): Promise<EnqueueResult> {
    const key = this.scopeKey(event.userId, event.deviceId)
    return this.withScopeLock(key, async () => {
      const currentMs = this.now()

      if (await this.dedupeStore.hasSeen(key, event.eventId, currentMs)) {
        return { status: "deduplicated", eventId: event.eventId, dispatchedCount: 0 }
      }

      if (!event.policy.notificationsEnabled) {
        await this.dedupeStore.markSeen(key, event.eventId, currentMs + this.dedupeTtlMs)
        return { status: "skipped_disabled", eventId: event.eventId, dispatchedCount: 0 }
      }

      await this.dedupeStore.markSeen(key, event.eventId, currentMs + this.dedupeTtlMs)

      let dispatchedCount = 0
      const existing = this.pending.get(key)
      let groupId: string
      let sequenceIndex: number
      let generation: number

      if (existing) {
        if (existing.timerHandle !== null) {
          this.clearTimer(existing.timerHandle)
        }
        // Flush previous event immediately as visible + silent, preserving exact arrival order.
        const sent = await this.dispatchOne(existing.event, existing.groupId, existing.sequenceIndex, false)
        if (sent) dispatchedCount += 1
        groupId = existing.groupId
        sequenceIndex = existing.sequenceIndex + 1
        generation = existing.generation + 1
      } else {
        groupId = this.nextGroupId("grp")
        sequenceIndex = 0
        generation = 1
      }

      const slot: PendingSlot = {
        groupId,
        sequenceIndex,
        event,
        timerHandle: null,
        generation,
      }

      slot.timerHandle = this.scheduleTimer(() => {
        void this.flushIfGenerationMatches(key, generation)
      }, this.debounceWindowMs)

      this.pending.set(key, slot)
      return { status: "buffered", eventId: event.eventId, groupId, dispatchedCount }
    })
  }

  /**
   * Enqueues a known batch of simultaneous notifications for the same (userId, deviceId)
   * or across multiple devices (automatically partitioned by scope while preserving order).
   * - Deduplicates all events before grouping.
   * - Dispatches all preceding notifications silently, and only the final unique notification
   *   with sound (directly if `sealBatch` is true, or after trailing debounce if false).
   */
  async enqueueBatch(
    events: IncomingPushNotificationEvent[],
    options: EnqueueBatchOptions = {},
  ): Promise<EnqueueBatchResult> {
    if (events.length === 0) {
      return {
        groupId: null,
        acceptedCount: 0,
        deduplicatedCount: 0,
        skippedDisabledCount: 0,
        dispatchedCount: 0,
      }
    }

    const sealBatch = options.sealBatch ?? true
    const partitioned = new Map<string, IncomingPushNotificationEvent[]>()
    for (const event of events) {
      const key = this.scopeKey(event.userId, event.deviceId)
      const list = partitioned.get(key) ?? []
      list.push(options.batchId ? { ...event, batchId: options.batchId } : event)
      partitioned.set(key, list)
    }

    let lastGroupId: string | null = null
    let acceptedCount = 0
    let deduplicatedCount = 0
    let skippedDisabledCount = 0
    let dispatchedCount = 0

    for (const [key, scopeEvents] of partitioned.entries()) {
      await this.withScopeLock(key, async () => {
        const currentMs = this.now()
        const uniqueDeliverable: IncomingPushNotificationEvent[] = []

        for (const event of scopeEvents) {
          if (await this.dedupeStore.hasSeen(key, event.eventId, currentMs)) {
            deduplicatedCount += 1
            continue
          }
          await this.dedupeStore.markSeen(key, event.eventId, currentMs + this.dedupeTtlMs)
          if (!event.policy.notificationsEnabled) {
            skippedDisabledCount += 1
            continue
          }
          uniqueDeliverable.push(event)
        }

        if (uniqueDeliverable.length === 0) return

        acceptedCount += uniqueDeliverable.length
        const existing = this.pending.get(key)
        let groupId = options.batchId ? `batch_${options.batchId}` : this.nextGroupId("batch")
        let nextSeq = 0
        let generation = 1

        if (existing) {
          if (existing.timerHandle !== null) {
            this.clearTimer(existing.timerHandle)
          }
          this.pending.delete(key)
          const sent = await this.dispatchOne(existing.event, existing.groupId, existing.sequenceIndex, false)
          if (sent) dispatchedCount += 1
          groupId = existing.groupId
          nextSeq = existing.sequenceIndex + 1
          generation = existing.generation + 1
        }

        lastGroupId = groupId

        // All preceding events in the known batch are sent silently right away.
        for (let i = 0; i < uniqueDeliverable.length - 1; i += 1) {
          const sent = await this.dispatchOne(uniqueDeliverable[i], groupId, nextSeq, false)
          if (sent) dispatchedCount += 1
          nextSeq += 1
        }

        const finalEvent = uniqueDeliverable[uniqueDeliverable.length - 1]
        if (sealBatch) {
          const sent = await this.dispatchOne(finalEvent, groupId, nextSeq, true)
          if (sent) dispatchedCount += 1
        } else {
          const slot: PendingSlot = {
            groupId,
            sequenceIndex: nextSeq,
            event: finalEvent,
            timerHandle: null,
            generation,
          }
          slot.timerHandle = this.scheduleTimer(() => {
            void this.flushIfGenerationMatches(key, generation)
          }, this.debounceWindowMs)
          this.pending.set(key, slot)
        }
      })
    }

    return {
      groupId: lastGroupId,
      acceptedCount,
      deduplicatedCount,
      skippedDisabledCount,
      dispatchedCount,
    }
  }

  private async flushIfGenerationMatches(key: string, expectedGeneration: number): Promise<void> {
    await this.withScopeLock(key, async () => {
      const slot = this.pending.get(key)
      if (!slot || slot.generation !== expectedGeneration) return
      this.pending.delete(key)
      await this.dispatchOne(slot.event, slot.groupId, slot.sequenceIndex, true)
    })
  }

  /** Immediately flushes the pending final alert for a specific (userId, deviceId) with sound. */
  async flush(userId: string, deviceId: string): Promise<boolean> {
    const key = this.scopeKey(userId, deviceId)
    return this.withScopeLock(key, async () => {
      const slot = this.pending.get(key)
      if (!slot) return false
      if (slot.timerHandle !== null) {
        this.clearTimer(slot.timerHandle)
      }
      this.pending.delete(key)
      return this.dispatchOne(slot.event, slot.groupId, slot.sequenceIndex, true)
    })
  }

  /** Flushes all pending buffered alerts (useful on shutdown or manual drain). */
  async flushAll(): Promise<number> {
    const keys = [...this.pending.keys()]
    let count = 0
    for (const key of keys) {
      const [userId, deviceId] = key.split("::")
      if (await this.flush(userId, deviceId)) count += 1
    }
    return count
  }

  getPendingCount(): number {
    return this.pending.size
  }

  /** Cancels all pending timers without dispatching (for cleanup/teardown). */
  dispose(): void {
    for (const slot of this.pending.values()) {
      if (slot.timerHandle !== null) {
        this.clearTimer(slot.timerHandle)
      }
    }
    this.pending.clear()
  }
}
