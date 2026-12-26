/**
 * MOB-041 & MOB-016 — Bridge from NileLink workflow notifications to Mobile Push Delivery.
 *
 * Maps NileLink notification records (`notifications` table rows) to MOB-016 deep links
 * (`nilelink://...`) and delivers them through `D1NotificationDeliveryCoordinator` so
 * smart trailing-debounce and known-batch grouping apply automatically in background
 * and terminated mobile states.
 */

import type { D1Binding } from "../db/d1"
import {
  D1NotificationDeliveryCoordinator,
  type PersistentDeliveryDispatcher,
  type PersistentDispatchSummary,
  type QueuedMobileNotificationInput,
} from "./mobile-device-store"
import type { PushProviderConfig } from "./push-providers"

export interface NileLinkWorkflowNotificationRecord {
  _id: string
  recipientUserId?: string | null
  recipientCustomerId?: string | null
  targetAudience?: "customer" | "staff" | "all_staff" | "super_admin"
  requiredPermission?: string | null
  title: string
  message: string
  type?: string
  relatedRequestId?: string | null
  relatedQuoteId?: string | null
  relatedInvoiceId?: string | null
  relatedDocumentId?: string | null
  relatedThreadId?: string | null
  actionUrl?: string | null
}

/**
 * Maps a NileLink notification record to the approved MOB-016 mobile deep link scheme.
 */
export function resolveMobileDeepLink(note: NileLinkWorkflowNotificationRecord): string {
  if (note.relatedQuoteId) return `nilelink://quotes/${note.relatedQuoteId}`
  if (note.relatedInvoiceId) return `nilelink://invoices/${note.relatedInvoiceId}`
  if (note.relatedThreadId) return `nilelink://messages/${note.relatedThreadId}`
  if (note.relatedDocumentId) return `nilelink://documents/${note.relatedDocumentId}`
  if (note.relatedRequestId) return `nilelink://requests/${note.relatedRequestId}`

  const url = note.actionUrl ?? ""
  const quoteMatch = url.match(/\/quotes\/([^/?#]+)/)
  if (quoteMatch) return `nilelink://quotes/${quoteMatch[1]}`
  const invoiceMatch = url.match(/\/(?:invoices|shipment-invoices)\/([^/?#]+)/)
  if (invoiceMatch) return `nilelink://invoices/${invoiceMatch[1]}`
  const requestMatch = url.match(/\/requests\/([^/?#]+)/)
  if (requestMatch) return `nilelink://requests/${requestMatch[1]}`
  if (url.includes("/documents")) return "nilelink://documents"
  if (url.includes("/chat")) return "nilelink://messages"
  return "nilelink://notifications"
}

export async function resolveRecipientUserIds(
  db: D1Binding,
  note: NileLinkWorkflowNotificationRecord,
): Promise<string[]> {
  if (note.recipientUserId) return [note.recipientUserId]

  if (note.targetAudience === "customer" && note.recipientCustomerId) {
    const res = await db
      .prepare("SELECT id FROM users WHERE customerId = ? AND status = 'active'")
      .bind(note.recipientCustomerId)
      .all<{ id: string }>()
    return res.results.map((r) => r.id)
  }

  if (note.targetAudience === "staff" || note.targetAudience === "all_staff") {
    const res = await db
      .prepare("SELECT id FROM users WHERE role IN ('staff', 'super_admin') AND status = 'active'")
      .all<{ id: string }>()
    return res.results.map((r) => r.id)
  }

  if (note.targetAudience === "super_admin") {
    const res = await db
      .prepare("SELECT id FROM users WHERE role = 'super_admin' AND status = 'active'")
      .all<{ id: string }>()
    return res.results.map((r) => r.id)
  }

  return []
}

/**
 * Dispatches one or more newly persisted NileLink notifications to target users'
 * registered mobile devices using MOB-041 smart grouping:
 * - Single notification -> trailing debounce (`enqueueSingle`, 1,000 ms default).
 * - Multi-notification batch -> known batch (`dispatchKnownBatch`), silent for preceding,
 *   approved stamp sound ONLY for final notification per (userId, deviceId).
 */
export async function dispatchWorkflowNotificationsToMobile(
  db: D1Binding,
  notes: NileLinkWorkflowNotificationRecord[],
  options: {
    batchId?: string
    debounceWindowMs?: number
    pushConfig?: PushProviderConfig
    dispatcher?: PersistentDeliveryDispatcher
    nowMs?: () => number
  } = {},
): Promise<PersistentDispatchSummary> {
  const aggregate: PersistentDispatchSummary = {
    buffered: 0,
    dispatchedSilent: 0,
    dispatchedWithSound: 0,
    deduplicated: 0,
    skippedDisabled: 0,
    failed: 0,
  }
  if (notes.length === 0) return aggregate

  const coordinator = new D1NotificationDeliveryCoordinator(db, options)
  const byUser = new Map<string, QueuedMobileNotificationInput[]>()

  for (const note of notes) {
    const userIds = await resolveRecipientUserIds(db, note)
    const deepLink = resolveMobileDeepLink(note)
    for (const userId of userIds) {
      const list = byUser.get(userId) ?? []
      list.push({
        eventId: note._id,
        notificationId: note._id,
        userId,
        title: note.title,
        body: note.message,
        deepLink,
        eventType: note.type ?? "request_update",
        batchId: options.batchId ?? null,
      })
      byUser.set(userId, list)
    }
  }

  for (const [userId, items] of byUser.entries()) {
    const res =
      items.length === 1 && !options.batchId
        ? await coordinator.enqueueSingle(items[0])
        : await coordinator.dispatchKnownBatch(userId, items, options.batchId)
    aggregate.buffered += res.buffered
    aggregate.dispatchedSilent += res.dispatchedSilent
    aggregate.dispatchedWithSound += res.dispatchedWithSound
    aggregate.deduplicated += res.deduplicated
    aggregate.skippedDisabled += res.skippedDisabled
    aggregate.failed += res.failed
  }

  return aggregate
}
