/**
 * MOB-041 — Client-Side Smart Notification Grouper (Safety Net for Local / SSE Alerts).
 *
 * Mirrors the backend SmartNotificationGrouper semantics for any local notifications
 * scheduled directly on the mobile device (e.g., while listening to live SSE streams
 * in the foreground or reconciling offline events):
 * - Deduplicates by eventId BEFORE grouping.
 * - Displays EVERY distinct notification individually via OS notification scheduling
 *   (NEVER plays a manual sound on top of OS notifications).
 * - Preceding notifications use the silent Android channel (`nilelink_general_silent_v1`)
 *   and omit iOS `sound`.
 * - Final notification after the configurable trailing debounce window (default 1,000 ms)
 *   or at the end of a known batch plays the configured sound (`Stamp-362622.wav` or system default).
 */

import {
  ANDROID_CHANNELS,
  DEFAULT_DEBOUNCE_WINDOW_MS,
  resolveClientNotificationRouting,
  type NotificationSoundPreferences,
} from "./soundConfig"

export interface LocalNotificationItem {
  eventId: string
  title: string
  body: string
  deepLink?: string
  eventType?: string
  data?: Record<string, string>
}

export interface ScheduledSystemNotification {
  eventId: string
  groupId: string
  sequenceIndex: number
  isFinalInGroup: boolean
  title: string
  body: string
  androidChannelId: string
  androidGroupKey: string
  androidGroupAlertBehavior: "children"
  iosSound?: string
  playSound: boolean
  data: Record<string, string>
}

export interface LocalSmartGrouperOptions {
  debounceWindowMs?: number
  dedupeTtlMs?: number
  getPreferences: () => Pick<NotificationSoundPreferences, "soundEnabled" | "soundChoice">
  isOsPermissionGranted: () => boolean
  scheduleSystemNotification: (notification: ScheduledSystemNotification) => Promise<void> | void
  now?: () => number
  setTimer?: (fn: () => void, ms: number) => unknown
  clearTimer?: (handle: unknown) => void
}

interface PendingEntry {
  groupId: string
  sequenceIndex: number
  item: LocalNotificationItem
  timer: unknown | null
  generation: number
}

export class LocalSmartNotificationGrouper {
  readonly debounceWindowMs: number
  private readonly dedupeTtlMs: number
  private readonly getPreferences: LocalSmartGrouperOptions["getPreferences"]
  private readonly isOsPermissionGranted: LocalSmartGrouperOptions["isOsPermissionGranted"]
  private readonly scheduleSystemNotification: LocalSmartGrouperOptions["scheduleSystemNotification"]
  private readonly now: () => number
  private readonly setTimer: (fn: () => void, ms: number) => unknown
  private readonly clearTimer: (handle: unknown) => void

  private readonly seenEvents = new Map<string, number>()
  private pending: PendingEntry | null = null
  private groupCounter = 0
  private lock: Promise<void> = Promise.resolve()

  constructor(options: LocalSmartGrouperOptions) {
    this.debounceWindowMs = Math.max(100, Math.min(10_000, Math.round(options.debounceWindowMs ?? DEFAULT_DEBOUNCE_WINDOW_MS)))
    this.dedupeTtlMs = Math.max(1000, options.dedupeTtlMs ?? 24 * 60 * 60 * 1000)
    this.getPreferences = options.getPreferences
    this.isOsPermissionGranted = options.isOsPermissionGranted
    this.scheduleSystemNotification = options.scheduleSystemNotification
    this.now = options.now ?? (() => Date.now())
    this.setTimer = options.setTimer ?? ((fn, ms) => setTimeout(fn, ms))
    this.clearTimer = options.clearTimer ?? ((handle) => clearTimeout(handle as ReturnType<typeof setTimeout>))
  }

  private async serialized<T>(task: () => Promise<T>): Promise<T> {
    const prev = this.lock
    let release!: () => void
    this.lock = new Promise<void>((resolve) => {
      release = resolve
    })
    await prev
    try {
      return await task()
    } finally {
      release()
    }
  }

  private hasSeen(eventId: string, currentMs: number): boolean {
    const exp = this.seenEvents.get(eventId)
    if (exp === undefined) return false
    if (exp <= currentMs) {
      this.seenEvents.delete(eventId)
      return false
    }
    return true
  }

  private async emitToOs(item: LocalNotificationItem, groupId: string, sequenceIndex: number, isFinalInGroup: boolean): Promise<void> {
    if (!this.isOsPermissionGranted()) return
    const routing = resolveClientNotificationRouting(this.getPreferences(), isFinalInGroup)
    const payload: ScheduledSystemNotification = {
      eventId: item.eventId,
      groupId,
      sequenceIndex,
      isFinalInGroup,
      title: item.title,
      body: item.body,
      androidChannelId: routing.androidChannelId,
      androidGroupKey: ANDROID_CHANNELS.groupKey,
      androidGroupAlertBehavior: "children",
      iosSound: routing.iosSound,
      playSound: routing.playSound,
      data: {
        ...(item.data ?? {}),
        eventId: item.eventId,
        groupId,
        sequenceIndex: String(sequenceIndex),
        isFinalInGroup: isFinalInGroup ? "true" : "false",
        playSound: routing.playSound ? "true" : "false",
        androidChannelId: routing.androidChannelId,
        suppressClientManualSound: "true",
        deepLink: item.deepLink ?? "",
        eventType: item.eventType ?? "",
      },
    }
    await this.scheduleSystemNotification(payload)
  }

  async receiveSingle(item: LocalNotificationItem): Promise<"buffered" | "deduplicated" | "permission_denied"> {
    return this.serialized(async () => {
      const currentMs = this.now()
      if (this.hasSeen(item.eventId, currentMs)) return "deduplicated"
      this.seenEvents.set(item.eventId, currentMs + this.dedupeTtlMs)
      if (!this.isOsPermissionGranted()) return "permission_denied"

      let groupId: string
      let sequenceIndex: number
      let generation: number

      if (this.pending) {
        if (this.pending.timer !== null) this.clearTimer(this.pending.timer)
        await this.emitToOs(this.pending.item, this.pending.groupId, this.pending.sequenceIndex, false)
        groupId = this.pending.groupId
        sequenceIndex = this.pending.sequenceIndex + 1
        generation = this.pending.generation + 1
      } else {
        this.groupCounter += 1
        groupId = `local_grp_${currentMs}_${this.groupCounter}`
        sequenceIndex = 0
        generation = 1
      }

      const entry: PendingEntry = { groupId, sequenceIndex, item, timer: null, generation }
      entry.timer = this.setTimer(() => {
        void this.flushIfGeneration(generation)
      }, this.debounceWindowMs)
      this.pending = entry
      return "buffered"
    })
  }

  async receiveKnownBatch(items: LocalNotificationItem[]): Promise<{ delivered: number; deduplicated: number }> {
    return this.serialized(async () => {
      const currentMs = this.now()
      const unique: LocalNotificationItem[] = []
      let deduplicated = 0

      for (const item of items) {
        if (this.hasSeen(item.eventId, currentMs)) {
          deduplicated += 1
          continue
        }
        this.seenEvents.set(item.eventId, currentMs + this.dedupeTtlMs)
        unique.push(item)
      }

      if (unique.length === 0 || !this.isOsPermissionGranted()) {
        return { delivered: 0, deduplicated }
      }

      let groupId: string
      let seq = 0
      let delivered = 0

      if (this.pending) {
        if (this.pending.timer !== null) this.clearTimer(this.pending.timer)
        const prev = this.pending
        this.pending = null
        await this.emitToOs(prev.item, prev.groupId, prev.sequenceIndex, false)
        delivered += 1
        groupId = prev.groupId
        seq = prev.sequenceIndex + 1
      } else {
        this.groupCounter += 1
        groupId = `local_batch_${currentMs}_${this.groupCounter}`
      }

      for (let i = 0; i < unique.length; i += 1) {
        const isFinal = i === unique.length - 1
        await this.emitToOs(unique[i], groupId, seq, isFinal)
        delivered += 1
        seq += 1
      }

      return { delivered, deduplicated }
    })
  }

  private async flushIfGeneration(expectedGen: number): Promise<void> {
    await this.serialized(async () => {
      if (!this.pending || this.pending.generation !== expectedGen) return
      const entry = this.pending
      this.pending = null
      await this.emitToOs(entry.item, entry.groupId, entry.sequenceIndex, true)
    })
  }

  async flushNow(): Promise<boolean> {
    return this.serialized(async () => {
      if (!this.pending) return false
      if (this.pending.timer !== null) this.clearTimer(this.pending.timer)
      const entry = this.pending
      this.pending = null
      await this.emitToOs(entry.item, entry.groupId, entry.sequenceIndex, true)
      return true
    })
  }

  dispose(): void {
    if (this.pending?.timer !== null && this.pending?.timer !== undefined) {
      this.clearTimer(this.pending.timer)
    }
    this.pending = null
  }
}
