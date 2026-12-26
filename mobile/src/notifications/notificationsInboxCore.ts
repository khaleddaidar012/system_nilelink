/**
 * MOB-016 — Notifications Inbox, 7-Event Map, Deduplication & Deep-Link Security Core.
 *
 * Pure TypeScript domain module (zero React Native dependency -> fast deterministic tests):
 * - Implements all 7 approved notification events from `INTEGRATION.md#push`:
 *   1. milestone_completed          -> nilelink://requests/{id}
 *   2. quote_created                -> nilelink://quotes/{id}
 *   3. quote_expiring               -> nilelink://quotes/{id}  (re-checks validity before decision)
 *   4. ucr_or_documents_required    -> nilelink://messages/{thread}
 *   5. invoice_issued               -> nilelink://invoices/{id}
 *   6. document_expiring_or_rejected -> nilelink://documents/{id}
 *   7. message_received             -> nilelink://messages/{thread}
 * - Guarantees identical event/notification deduplication (receiving twice never creates 2 rows).
 * - Enforces strict deep-link validation: rejects unknown/malformed external URLs, preserves
 *   pending link across login, re-verifies role + server ownership (403 -> forbidden_company,
 *   404 -> deleted_or_missing) before opening any record.
 */

import type { MobileUserRole } from "../services/apiContract"
import { NileLinkApiError } from "../services/apiContract"
import { isCustomerRole, isStaffRole } from "../navigation/routingCore"

export type NotificationEventType =
  | "milestone_completed"
  | "quote_created"
  | "quote_expiring"
  | "ucr_or_documents_required"
  | "invoice_issued"
  | "document_expiring_or_rejected"
  | "message_received"
  | "general"

export type NotificationFilterTab =
  | "all"
  | "unread"
  | "shipments"
  | "quotes_billing"
  | "docs_messages"

export type NotificationEntityType =
  | "request"
  | "quote"
  | "invoice"
  | "document"
  | "message"

export interface PortalNotificationItem {
  id: string
  eventKey: string
  eventType: NotificationEventType
  title: string
  message: string
  isRead: boolean
  createdAt: string
  updatedAt?: string
  deepLink: string | null
  entityType: NotificationEntityType | null
  entityId: string | null
  /** Optional lock-screen-safe preview summary */
  requiresValidityRecheck: boolean
  relatedRequestId?: string | null
  relatedQuoteId?: string | null
  relatedInvoiceId?: string | null
  relatedDocumentId?: string | null
  relatedThreadId?: string | null
}

export interface NotificationsInboxPage {
  notifications: PortalNotificationItem[]
  total: number
  unreadCount: number
  page: number
  pages: number
}

export interface ParsedNotificationDeepLink {
  rawUrl: string
  canonicalUrl: string
  entityType: NotificationEntityType
  entityId: string
  requiredAudience: "customer" | "any_authenticated" | "staff"
}

export type DeepLinkGuardOutcome =
  | {
      status: "requires_auth"
      pendingUrl: string
      target: ParsedNotificationDeepLink
    }
  | {
      status: "invalid_link"
      rawUrl: string
    }
  | {
      status: "forbidden_role"
      rawUrl: string
    }
  | {
      status: "forbidden_company"
      rawUrl: string
      target: ParsedNotificationDeepLink
    }
  | {
      status: "deleted_or_missing"
      rawUrl: string
      target: ParsedNotificationDeepLink
    }
  | {
      status: "authorized"
      target: ParsedNotificationDeepLink
      verifiedSummary: VerifiedTargetSummary
    }

export interface VerifiedTargetSummary {
  entityType: NotificationEntityType
  entityId: string
  headlineAr: string
  headlineEn: string
  detailAr: string
  detailEn: string
  badgeAr?: string
  badgeEn?: string
  recheckNoteAr?: string
  recheckNoteEn?: string
}

const VALID_ENTITY_ID_RE = /^[A-Za-z0-9_-]{3,80}$/

/**
 * Strictly validates and parses `nilelink://...` notification deep links.
 * Rejects unknown hosts, javascript:/http(s): links, path traversal, or missing/invalid IDs.
 */
export function parseNotificationDeepLink(rawUrl: string | null | undefined): ParsedNotificationDeepLink | null {
  if (!rawUrl || typeof rawUrl !== "string") return null
  const trimmed = rawUrl.trim()
  if (!trimmed.toLowerCase().startsWith("nilelink://")) return null

  const withoutScheme = trimmed.slice("nilelink://".length).replace(/^\/+/, "")
  if (withoutScheme.includes("..")) return null
  const [pathOnly] = withoutScheme.split(/[?#]/)
  const segments = pathOnly.split("/").filter(Boolean)
  if (segments.length < 2) return null

  const head = segments[0]!.toLowerCase()
  const entityId = segments[1]!
  if (!VALID_ENTITY_ID_RE.test(entityId)) return null

  if (head === "admin" || head === "staff" || head === "accounting") {
    return {
      rawUrl: trimmed,
      canonicalUrl: `nilelink://${head}/${entityId}`,
      entityType: "request",
      entityId,
      requiredAudience: "staff",
    }
  }

  if (head === "requests") {
    return {
      rawUrl: trimmed,
      canonicalUrl: `nilelink://requests/${entityId}`,
      entityType: "request",
      entityId,
      requiredAudience: "any_authenticated",
    }
  }
  if (head === "quotes") {
    return {
      rawUrl: trimmed,
      canonicalUrl: `nilelink://quotes/${entityId}`,
      entityType: "quote",
      entityId,
      requiredAudience: "customer",
    }
  }
  if (head === "invoices") {
    return {
      rawUrl: trimmed,
      canonicalUrl: `nilelink://invoices/${entityId}`,
      entityType: "invoice",
      entityId,
      requiredAudience: "customer",
    }
  }
  if (head === "documents") {
    return {
      rawUrl: trimmed,
      canonicalUrl: `nilelink://documents/${entityId}`,
      entityType: "document",
      entityId,
      requiredAudience: "any_authenticated",
    }
  }
  if (head === "messages") {
    return {
      rawUrl: trimmed,
      canonicalUrl: `nilelink://messages/${entityId}`,
      entityType: "message",
      entityId,
      requiredAudience: "any_authenticated",
    }
  }

  return null
}

function inferEventType(raw: Record<string, unknown>, entityType: NotificationEntityType | null): NotificationEventType {
  const t = typeof raw.type === "string" ? raw.type.toLowerCase().trim() : ""
  const title = typeof raw.title === "string" ? raw.title.toLowerCase() : ""
  const msg = typeof raw.message === "string" ? raw.message.toLowerCase() : ""

  if (t === "milestone_completed" || t === "tracking_update" || t === "stage_completed") {
    return "milestone_completed"
  }
  if (t === "quote_expiring" || (t.includes("quote") && (t.includes("expir") || title.includes("انتهاء") || title.includes("expir")))) {
    return "quote_expiring"
  }
  if (t === "quote_created" || t === "new_quote" || t === "quote_sent" || entityType === "quote") {
    return "quote_created"
  }
  if (t === "ucr_or_documents_required" || t === "documents_required" || t === "ucr_required" || title.includes("ucr") || msg.includes("ucr")) {
    return "ucr_or_documents_required"
  }
  if (t === "invoice_issued" || t === "invoice_created" || t === "new_invoice" || entityType === "invoice") {
    return "invoice_issued"
  }
  if (t === "document_expiring_or_rejected" || t === "document_expiring" || t === "document_rejected" || entityType === "document") {
    return "document_expiring_or_rejected"
  }
  if (t === "message_received" || t === "chat_message" || t === "new_message" || entityType === "message") {
    return "message_received"
  }
  if (entityType === "request") return "milestone_completed"
  return "general"
}

function resolveCanonicalDeepLinkFromRaw(raw: Record<string, unknown>): {
  deepLink: string | null
  entityType: NotificationEntityType | null
  entityId: string | null
} {
  if (typeof raw.deepLink === "string") {
    const parsed = parseNotificationDeepLink(raw.deepLink)
    if (parsed) {
      return { deepLink: parsed.canonicalUrl, entityType: parsed.entityType, entityId: parsed.entityId }
    }
  }

  const relatedQuoteId = typeof raw.relatedQuoteId === "string" && raw.relatedQuoteId.trim() ? raw.relatedQuoteId.trim() : null
  const relatedInvoiceId = typeof raw.relatedInvoiceId === "string" && raw.relatedInvoiceId.trim() ? raw.relatedInvoiceId.trim() : null
  const relatedThreadId = typeof raw.relatedThreadId === "string" && raw.relatedThreadId.trim() ? raw.relatedThreadId.trim() : null
  const relatedDocumentId = typeof raw.relatedDocumentId === "string" && raw.relatedDocumentId.trim() ? raw.relatedDocumentId.trim() : null
  const relatedRequestId = typeof raw.relatedRequestId === "string" && raw.relatedRequestId.trim() ? raw.relatedRequestId.trim() : null

  if (relatedQuoteId) return { deepLink: `nilelink://quotes/${relatedQuoteId}`, entityType: "quote", entityId: relatedQuoteId }
  if (relatedInvoiceId) return { deepLink: `nilelink://invoices/${relatedInvoiceId}`, entityType: "invoice", entityId: relatedInvoiceId }
  if (relatedThreadId) return { deepLink: `nilelink://messages/${relatedThreadId}`, entityType: "message", entityId: relatedThreadId }
  if (relatedDocumentId) return { deepLink: `nilelink://documents/${relatedDocumentId}`, entityType: "document", entityId: relatedDocumentId }
  if (relatedRequestId) return { deepLink: `nilelink://requests/${relatedRequestId}`, entityType: "request", entityId: relatedRequestId }

  const actionUrl = typeof raw.actionUrl === "string" ? raw.actionUrl : ""
  const quoteMatch = actionUrl.match(/\/quotes\/([^/?#]+)/)
  if (quoteMatch?.[1]) return { deepLink: `nilelink://quotes/${quoteMatch[1]}`, entityType: "quote", entityId: quoteMatch[1] }
  const invoiceMatch = actionUrl.match(/\/(?:invoices|shipment-invoices)\/([^/?#]+)/)
  if (invoiceMatch?.[1]) return { deepLink: `nilelink://invoices/${invoiceMatch[1]}`, entityType: "invoice", entityId: invoiceMatch[1] }
  const docMatch = actionUrl.match(/\/documents\/([^/?#]+)/)
  if (docMatch?.[1]) return { deepLink: `nilelink://documents/${docMatch[1]}`, entityType: "document", entityId: docMatch[1] }
  const chatMatch = actionUrl.match(/\/(?:chat|messages)\/([^/?#]+)/)
  if (chatMatch?.[1]) return { deepLink: `nilelink://messages/${chatMatch[1]}`, entityType: "message", entityId: chatMatch[1] }
  const reqMatch = actionUrl.match(/\/requests\/([^/?#]+)/)
  if (reqMatch?.[1]) return { deepLink: `nilelink://requests/${reqMatch[1]}`, entityType: "request", entityId: reqMatch[1] }

  return { deepLink: null, entityType: null, entityId: null }
}

export function normalizePortalNotification(raw: Record<string, unknown>): PortalNotificationItem | null {
  const id =
    typeof raw._id === "string" && raw._id.trim()
      ? raw._id.trim()
      : typeof raw.id === "string" && raw.id.trim()
        ? raw.id.trim()
        : null
  if (!id) return null

  const { deepLink, entityType, entityId } = resolveCanonicalDeepLinkFromRaw(raw)
  const eventType = inferEventType(raw, entityType)
  const eventKey =
    typeof raw.eventId === "string" && raw.eventId.trim()
      ? raw.eventId.trim()
      : id

  return {
    id,
    eventKey,
    eventType,
    title: typeof raw.title === "string" && raw.title.trim() ? raw.title.trim() : "NileLink update",
    message: typeof raw.message === "string" ? raw.message.trim() : "",
    isRead: Boolean(raw.isRead),
    createdAt: typeof raw.createdAt === "string" ? raw.createdAt : new Date().toISOString(),
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : undefined,
    deepLink,
    entityType,
    entityId,
    requiresValidityRecheck: eventType === "quote_expiring" || eventType === "quote_created",
    relatedRequestId: typeof raw.relatedRequestId === "string" ? raw.relatedRequestId : null,
    relatedQuoteId: typeof raw.relatedQuoteId === "string" ? raw.relatedQuoteId : null,
    relatedInvoiceId: typeof raw.relatedInvoiceId === "string" ? raw.relatedInvoiceId : null,
    relatedDocumentId: typeof raw.relatedDocumentId === "string" ? raw.relatedDocumentId : null,
    relatedThreadId: typeof raw.relatedThreadId === "string" ? raw.relatedThreadId : null,
  }
}

export function parseNotificationsInboxResponse(raw: Record<string, unknown>): NotificationsInboxPage {
  const rawList = Array.isArray(raw.notifications) ? raw.notifications : []
  const normalized: PortalNotificationItem[] = []
  for (const item of rawList) {
    if (item && typeof item === "object") {
      const parsed = normalizePortalNotification(item as Record<string, unknown>)
      if (parsed) normalized.push(parsed)
    }
  }
  const deduped = mergeNotificationsDeduplicated([], normalized)
  const serverUnread =
    typeof raw.unreadCount === "number" && Number.isFinite(raw.unreadCount)
      ? Math.max(0, Math.round(raw.unreadCount))
      : deduped.filter((n) => !n.isRead).length

  return {
    notifications: deduped,
    total: typeof raw.total === "number" ? raw.total : deduped.length,
    unreadCount: serverUnread,
    page: typeof raw.page === "number" ? raw.page : 1,
    pages: typeof raw.pages === "number" ? raw.pages : 1,
  }
}

/**
 * MOB-016 deduplication guarantee:
 * Merging duplicate deliveries of the same notification/event (`id` or `eventKey`)
 * NEVER produces two rows. Keeps the newest metadata and monotonic `isRead: true`
 * once read, sorted strictly newest-first.
 */
export function mergeNotificationsDeduplicated(
  existing: readonly PortalNotificationItem[],
  incoming: readonly PortalNotificationItem[],
): PortalNotificationItem[] {
  const byId = new Map<string, PortalNotificationItem>()
  const eventKeyToId = new Map<string, string>()

  const upsert = (item: PortalNotificationItem) => {
    const existingIdForEvent = eventKeyToId.get(item.eventKey)
    const key = existingIdForEvent ?? item.id
    const prev = byId.get(key)
    if (!prev) {
      byId.set(item.id, item)
      eventKeyToId.set(item.eventKey, item.id)
      return
    }
    const merged: PortalNotificationItem = {
      ...prev,
      ...item,
      id: prev.id,
      isRead: prev.isRead || item.isRead,
      createdAt: prev.createdAt || item.createdAt,
    }
    byId.set(prev.id, merged)
    eventKeyToId.set(item.eventKey, prev.id)
  }

  for (const item of existing) upsert(item)
  for (const item of incoming) upsert(item)

  return [...byId.values()].sort((a, b) => {
    const diff = Date.parse(b.createdAt) - Date.parse(a.createdAt)
    if (Number.isFinite(diff) && diff !== 0) return diff
    return b.id.localeCompare(a.id)
  })
}

export function filterNotificationsByTab(
  items: readonly PortalNotificationItem[],
  tab: NotificationFilterTab,
): PortalNotificationItem[] {
  switch (tab) {
    case "unread":
      return items.filter((n) => !n.isRead)
    case "shipments":
      return items.filter((n) => n.eventType === "milestone_completed")
    case "quotes_billing":
      return items.filter(
        (n) =>
          n.eventType === "quote_created" ||
          n.eventType === "quote_expiring" ||
          n.eventType === "invoice_issued",
      )
    case "docs_messages":
      return items.filter(
        (n) =>
          n.eventType === "ucr_or_documents_required" ||
          n.eventType === "document_expiring_or_rejected" ||
          n.eventType === "message_received",
      )
    default:
      return [...items]
  }
}

export interface TargetOwnershipVerifier {
  verifyRequest(id: string): Promise<Record<string, unknown> | null>
  verifyQuote(id: string): Promise<Record<string, unknown> | null>
  verifyInvoice(id: string): Promise<Record<string, unknown> | null>
  verifyDocument(id: string): Promise<Record<string, unknown> | null>
  verifyMessageThread(id: string): Promise<Record<string, unknown> | null>
}

/**
 * MOB-016 End-to-End Deep Link Security & Server Ownership Verification.
 *
 * Checks in strict order:
 * 1. Parse & sanitize `nilelink://...` syntax -> unknown/malformed -> `invalid_link`.
 * 2. Check authentication -> unauthenticated -> `requires_auth` (stores pending URL).
 * 3. Check RBAC role -> customer targeting staff/admin -> `forbidden_role`.
 * 4. Verify live ownership & existence on the server:
 *    - 403 / forbidden -> `forbidden_company` (NEVER leaks another company's data).
 *    - 404 / null -> `deleted_or_missing` (clean message for deleted record).
 *    - 200 -> `authorized` with fresh server summary.
 */
export async function resolveAuthorizedNotificationTarget(params: {
  rawUrl: string | null | undefined
  authenticated: boolean
  role: MobileUserRole | null
  verifier: TargetOwnershipVerifier
}): Promise<DeepLinkGuardOutcome> {
  const rawUrl = typeof params.rawUrl === "string" ? params.rawUrl.trim() : ""
  const parsed = parseNotificationDeepLink(rawUrl)
  if (!parsed) {
    return { status: "invalid_link", rawUrl }
  }

  if (!params.authenticated || !params.role) {
    return { status: "requires_auth", pendingUrl: parsed.canonicalUrl, target: parsed }
  }

  if (parsed.requiredAudience === "staff" && !isStaffRole(params.role)) {
    return { status: "forbidden_role", rawUrl: parsed.canonicalUrl }
  }
  if (parsed.requiredAudience === "customer" && !isCustomerRole(params.role) && !isStaffRole(params.role)) {
    return { status: "forbidden_role", rawUrl: parsed.canonicalUrl }
  }

  try {
    let record: Record<string, unknown> | null = null
    if (parsed.entityType === "request") {
      record = await params.verifier.verifyRequest(parsed.entityId)
    } else if (parsed.entityType === "quote") {
      record = await params.verifier.verifyQuote(parsed.entityId)
    } else if (parsed.entityType === "invoice") {
      record = await params.verifier.verifyInvoice(parsed.entityId)
    } else if (parsed.entityType === "document") {
      record = await params.verifier.verifyDocument(parsed.entityId)
    } else if (parsed.entityType === "message") {
      record = await params.verifier.verifyMessageThread(parsed.entityId)
    }

    if (!record) {
      return { status: "deleted_or_missing", rawUrl: parsed.canonicalUrl, target: parsed }
    }

    return {
      status: "authorized",
      target: parsed,
      verifiedSummary: buildVerifiedSummary(parsed.entityType, parsed.entityId, record),
    }
  } catch (err) {
    if (err instanceof NileLinkApiError) {
      if (err.code === "forbidden" || err.httpStatus === 403) {
        return { status: "forbidden_company", rawUrl: parsed.canonicalUrl, target: parsed }
      }
      if (err.code === "not_found" || err.httpStatus === 404) {
        return { status: "deleted_or_missing", rawUrl: parsed.canonicalUrl, target: parsed }
      }
    }
    const status = (err as { status?: number; httpStatus?: number } | null)?.httpStatus ??
      (err as { status?: number } | null)?.status
    if (status === 403) {
      return { status: "forbidden_company", rawUrl: parsed.canonicalUrl, target: parsed }
    }
    if (status === 404) {
      return { status: "deleted_or_missing", rawUrl: parsed.canonicalUrl, target: parsed }
    }
    throw err
  }
}

function buildVerifiedSummary(
  entityType: NotificationEntityType,
  entityId: string,
  record: Record<string, unknown>,
): VerifiedTargetSummary {
  if (entityType === "request") {
    const tracking = typeof record.trackingNumber === "string" ? record.trackingNumber : entityId
    const stageAr = typeof record.currentStageAr === "string" ? record.currentStageAr : "تم تحديث مرحلة التنفيذ"
    const stageEn = typeof record.currentStageEn === "string" ? record.currentStageEn : "Execution milestone updated"
    return {
      entityType,
      entityId,
      headlineAr: `طلب شحنة ${tracking}`,
      headlineEn: `Shipment request ${tracking}`,
      detailAr: stageAr,
      detailEn: stageEn,
      badgeAr: "المرحلة محدثة",
      badgeEn: "Milestone live",
    }
  }

  if (entityType === "quote") {
    const quoteNumber = typeof record.quoteNumber === "string" ? record.quoteNumber : entityId
    const total = typeof record.totalAmount === "number" ? record.totalAmount : null
    const currency = typeof record.currency === "string" ? record.currency : "EGP"
    const validUntil = typeof record.validUntil === "string" ? record.validUntil : null
    const isExpired = Boolean(validUntil && Number.isFinite(Date.parse(validUntil)) && Date.parse(validUntil) < Date.now())
    return {
      entityType,
      entityId,
      headlineAr: `عرض السعر ${quoteNumber}`,
      headlineEn: `Quote ${quoteNumber}`,
      detailAr: total !== null ? `الإجمالي المعتمد: ${total.toLocaleString("en-US")} ${currency}` : "راجع بنود التسعير المعتمدة.",
      detailEn: total !== null ? `Approved total: ${total.toLocaleString("en-US")} ${currency}` : "Review approved quote items.",
      badgeAr: isExpired ? "منتهي الصلاحية" : "سارٍ للمراجعة",
      badgeEn: isExpired ? "Expired" : "Valid for decision",
      recheckNoteAr: isExpired
        ? "تمت إعادة فحص الصلاحية على الخادم: انتهت صلاحية هذا العرض ولا يمكن قبوله قبل إعادة التسعير."
        : "تمت إعادة فحص صلاحية العرض على الخادم بنجاح قبل اتخاذ القرار.",
      recheckNoteEn: isExpired
        ? "Server validity re-check: this quote has expired and requires a refreshed quote."
        : "Server validity re-checked live before decision.",
    }
  }

  if (entityType === "invoice") {
    const invoiceNumber = typeof record.invoiceNumber === "string" ? record.invoiceNumber : entityId
    const remaining = typeof record.remainingAmount === "number" ? record.remainingAmount : null
    const currency = typeof record.currency === "string" ? record.currency : "EGP"
    const status = typeof record.status === "string" ? record.status : "sent"
    return {
      entityType,
      entityId,
      headlineAr: `فاتورة ${invoiceNumber}`,
      headlineEn: `Invoice ${invoiceNumber}`,
      detailAr:
        remaining !== null
          ? `المتبقي المعتمد: ${remaining.toLocaleString("en-US")} ${currency} · الحالة: ${status}`
          : `حالة الفاتورة: ${status}`,
      detailEn:
        remaining !== null
          ? `Verified balance: ${remaining.toLocaleString("en-US")} ${currency} · Status: ${status}`
          : `Invoice status: ${status}`,
      badgeAr: "مطابق للموقع",
      badgeEn: "Matches portal",
    }
  }

  if (entityType === "document") {
    const title = typeof record.title === "string" ? record.title : entityId
    const reason = typeof record.rejectionReason === "string" ? record.rejectionReason : null
    const expiry = typeof record.expiryDate === "string" ? record.expiryDate.slice(0, 10) : null
    return {
      entityType,
      entityId,
      headlineAr: `مستند: ${title}`,
      headlineEn: `Document: ${title}`,
      detailAr: reason
        ? `سبب المراجعة: ${reason}`
        : expiry
          ? `تاريخ الانتهاء المسجل: ${expiry}`
          : "افتح سجل المستندات للمراجعة أو التجديد.",
      detailEn: reason
        ? `Review reason: ${reason}`
        : expiry
          ? `Recorded expiry date: ${expiry}`
          : "Open company documents to review or renew.",
      badgeAr: reason ? "يتطلب إعادة رفع" : "تنبيه صلاحية",
      badgeEn: reason ? "Re-upload needed" : "Expiry alert",
    }
  }

  const subject = typeof record.subject === "string" ? record.subject : entityId
  return {
    entityType: "message",
    entityId,
    headlineAr: `محادثة الطلب ${subject}`,
    headlineEn: `Thread ${subject}`,
    detailAr: "المحادثة مرتبطة بطلب شركتك وجاهزة للرد وإرفاق المستندات.",
    detailEn: "This thread belongs to your company request and is ready for reply.",
    badgeAr: "محادثة موثّقة",
    badgeEn: "Verified thread",
  }
}

/**
 * Isolated web preview fixture covering ALL 7 approved MOB-016 events
 * (never touches production D1 or real accounts).
 */
export function createIsolatedWebPreviewNotifications(
  locale: "ar" | "en",
  mode: "normal" | "empty" = "normal",
): NotificationsInboxPage {
  if (mode === "empty") {
    return { notifications: [], total: 0, unreadCount: 0, page: 1, pages: 1 }
  }

  const now = Date.now()
  const minsAgo = (m: number) => new Date(now - m * 60_000).toISOString()
  const hoursAgo = (h: number) => new Date(now - h * 3_600_000).toISOString()
  const ar = locale === "ar"

  const items: PortalNotificationItem[] = [
    {
      id: "notif_prev_1",
      eventKey: "evt_milestone_nl20260041",
      eventType: "milestone_completed",
      title: ar ? "اكتملت مرحلة التخليص الجمركي" : "Customs clearance milestone completed",
      message: ar
        ? "الشحنة NL20260041-1 اجتازت الفحص الجمركي بميناء دمياط وجاهزة للشحن."
        : "Shipment NL20260041-1 cleared Damietta customs and is ready for loading.",
      isRead: false,
      createdAt: minsAgo(12),
      deepLink: "nilelink://requests/req_prev_0041",
      entityType: "request",
      entityId: "req_prev_0041",
      requiresValidityRecheck: false,
      relatedRequestId: "req_prev_0041",
    },
    {
      id: "notif_prev_2",
      eventKey: "evt_quote_new_0019",
      eventType: "quote_created",
      title: ar ? "عرض سعر جديد بانتظار قرارك" : "New quote awaiting your decision",
      message: ar
        ? "صدر عرض السعر NL-QT-2026-000019 بقيمة 46,000 EGP لطلب الشحن البحري."
        : "Quote NL-QT-2026-000019 for 46,000 EGP is ready for your sea freight request.",
      isRead: false,
      createdAt: minsAgo(38),
      deepLink: "nilelink://quotes/qt_prev_0019",
      entityType: "quote",
      entityId: "qt_prev_0019",
      requiresValidityRecheck: true,
      relatedQuoteId: "qt_prev_0019",
    },
    {
      id: "notif_prev_3",
      eventKey: "evt_quote_exp_0017",
      eventType: "quote_expiring",
      title: ar ? "قرب انتهاء صلاحية عرض السعر" : "Quote expiring within 24 hours",
      message: ar
        ? "تنتهي صلاحية NL-QT-2026-000017 غدًا — يُعاد فحص الصلاحية تلقائيًا قبل الاعتماد."
        : "Quote NL-QT-2026-000017 expires tomorrow — validity is re-checked live before decision.",
      isRead: false,
      createdAt: hoursAgo(2),
      deepLink: "nilelink://quotes/qt_prev_0017",
      entityType: "quote",
      entityId: "qt_prev_0017",
      requiresValidityRecheck: true,
      relatedQuoteId: "qt_prev_0017",
    },
    {
      id: "notif_prev_4",
      eventKey: "evt_ucr_req_0041",
      eventType: "ucr_or_documents_required",
      title: ar ? "مطلوب رقم UCR وبوليصة الشحن" : "UCR number & Bill of Lading required",
      message: ar
        ? "يرجى إرسال رقم التسجيل المسبق UCR عبر محادثة الطلب NL20260041-1."
        : "Please share the UCR number in thread NL20260041-1 to proceed with clearance.",
      isRead: false,
      createdAt: hoursAgo(4),
      deepLink: "nilelink://messages/thread_prev_0041",
      entityType: "message",
      entityId: "thread_prev_0041",
      requiresValidityRecheck: false,
      relatedThreadId: "thread_prev_0041",
    },
    {
      id: "notif_prev_5",
      eventKey: "evt_inv_0088",
      eventType: "invoice_issued",
      title: ar ? "تم إصدار فاتورة جديدة" : "New invoice issued",
      message: ar
        ? "الفاتورة INV-2026-0088 متاحة الآن بقيمة متبقية 32,500 EGP مطابقة لكشف الحساب."
        : "Invoice INV-2026-0088 is now issued with 32,500 EGP remaining.",
      isRead: true,
      createdAt: hoursAgo(27),
      deepLink: "nilelink://invoices/inv_prev_0088",
      entityType: "invoice",
      entityId: "inv_prev_0088",
      requiresValidityRecheck: false,
      relatedInvoiceId: "inv_prev_0088",
    },
    {
      id: "notif_prev_6",
      eventKey: "evt_doc_exp_0012",
      eventType: "document_expiring_or_rejected",
      title: ar ? "تنبيه صلاحية البطاقة الضريبية" : "Tax card expiring in 10 days",
      message: ar
        ? "تنتهي صلاحية البطاقة الضريبية في 05/01/2027 — يرجى رفع النسخة المجددة."
        : "Your company tax card expires on 05/01/2027 — please upload the renewed copy.",
      isRead: true,
      createdAt: hoursAgo(31),
      deepLink: "nilelink://documents/doc_prev_0012",
      entityType: "document",
      entityId: "doc_prev_0012",
      requiresValidityRecheck: false,
      relatedDocumentId: "doc_prev_0012",
    },
    {
      id: "notif_prev_7",
      eventKey: "evt_msg_0041",
      eventType: "message_received",
      title: ar ? "رسالة جديدة من فريق العمليات" : "New reply from operations team",
      message: ar
        ? "تم استلام إذن التسليم وتأكيد موعد تفريغ الحاوية صباح الغد."
        : "Delivery order confirmed — container gate-out is scheduled for tomorrow morning.",
      isRead: true,
      createdAt: hoursAgo(49),
      deepLink: "nilelink://messages/thread_prev_0041",
      entityType: "message",
      entityId: "thread_prev_0041",
      requiresValidityRecheck: false,
      relatedThreadId: "thread_prev_0041",
    },
  ]

  return {
    notifications: items,
    total: items.length,
    unreadCount: items.filter((i) => !i.isRead).length,
    page: 1,
    pages: 1,
  }
}
