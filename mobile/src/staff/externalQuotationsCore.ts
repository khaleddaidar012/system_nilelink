/**
 * MOB-056 — External Quotations & Per-Staff Notification Badges Core.
 *
 * Pure TypeScript domain module (zero React Native dependency -> fast deterministic tests):
 * - Mirrors website `v1.0` (`app/api/admin/external-quotations/route.ts`,
 *   `app/api/admin/external-quotations/seen/route.ts`, `lib/quotation-invitations/seen.mjs`,
 *   `lib/quotation-invitations/external.ts`, `components/admin/quotes/ExternalQuotations.tsx`):
 *   - Strict authorization: ONLY active `super_admin` or active `staff` with
 *     `canReplyExternalQuotes === true` (NEVER designers, readOnly, or customers).
 *   - Per-staff unseen notification badge (`GET ?count=1` polled every 15s) strictly separated
 *     from awaiting-reply queue status (`pending` where `replied_at IS NULL`)!
 *   - CRITICAL AC INVARIANT:
 *     - Opening the queue successfully posts `POST /api/admin/external-quotations/seen` with
 *       pending inquiry IDs -> clears ONLY the current staff member's unseen badge (`2 -> 0`).
 *     - Viewing/marking seen NEVER closes inquiries or sets `replied_at` — they STAY
 *       `awaiting_reply` (`بانتظار الرد`) until an actual quotation link reply is confirmed sent!
 *     - When a brand-new external inquiry arrives later -> badge becomes `1` (`1 جديد`) while
 *       earlier seen inquiries remain `seen` + `awaiting_reply`!
 *   - Two-step quotation reply preparation:
 *     1. Save quotation invitation (`POST /api/admin/quotation-invitations` with stable UUID `operationId`).
 *     2. Send quotation invitation email (`POST /api/admin/external-quotations` `{ id, token, locale }`)
 *        with single-attempt safety (preserving same prepared link on unconfirmed 502 retry!).
 */

import type { AppLocale } from "../i18n/translations"
import { enforceLatinNumerals } from "../theme/formatting"
import { generateMailboxRequestUuid, isValidEmailAddress } from "./mailboxComposeCore"

export const EXTERNAL_QUOTATIONS_POLL_MS = 15_000
export const EXTERNAL_QUOTE_MAX_VALIDITY_DAYS = 30

export type ExternalQuoteServiceKey =
  | "sea_freight"
  | "air_freight"
  | "land_freight"
  | "customs_clearance"
  | "warehousing"
  | "inland_transportation"
  | "general_inquiry"

export type ExternalQuoteCurrency = "EGP" | "USD" | "EUR"
export type ExternalQuoteOperationType = "none" | "import" | "export" | "transit"

export type ExternalQuotesPreviewSim =
  | "two_new"
  | "after_seen"
  | "one_new_arrived"
  | "prepare_reply"
  | "ready_to_send"
  | "empty"
  | "unauthorized"

export interface ExternalQuoteContact {
  fullName: string
  email: string
  phone: string
  from: string
  to: string
  shipmentType: string
  cargo: string
}

export interface ExternalQuotationInquiry {
  id: string
  created_at: string
  replied_at: string | null
  contact: ExternalQuoteContact
}

export interface ExternalQuotationsQueueSnapshot {
  pending: number
  requests: ExternalQuotationInquiry[]
}

export interface ExternalQuoteLineItemDraft {
  serviceKey: ExternalQuoteServiceKey
  description: string
  price: string
}

export interface ExternalQuoteReplyDraft {
  inquiryId: string
  operationId: string
  email: string
  companyName: string
  subject: string
  origin: string
  destination: string
  currency: ExternalQuoteCurrency
  operationType: ExternalQuoteOperationType
  validUntilDate: string // YYYY-MM-DD
  notes: string
  items: ExternalQuoteLineItemDraft[]
}

export interface PreparedExternalQuoteLink {
  inquiryId: string
  link: string
  token: string
}

export const EXTERNAL_QUOTE_SERVICE_LABELS: Record<
  ExternalQuoteServiceKey,
  readonly [string, string]
> = {
  sea_freight: ["شحن بحري", "Sea freight"],
  air_freight: ["شحن جوي", "Air freight"],
  land_freight: ["شحن بري", "Land freight"],
  customs_clearance: ["تخليص جمركي", "Customs clearance"],
  warehousing: ["تخزين", "Warehousing"],
  inland_transportation: ["نقل داخلي", "Inland transportation"],
  general_inquiry: ["خدمة أخرى", "Other service"],
}

export function inferExternalQuoteServiceKey(shipmentType: string): ExternalQuoteServiceKey {
  const val = shipmentType || ""
  if (/sea|ocean|بحري/i.test(val)) return "sea_freight"
  if (/air|جوي/i.test(val)) return "air_freight"
  if (/customs|جمرك/i.test(val)) return "customs_clearance"
  if (/land|road|بري/i.test(val)) return "land_freight"
  if (/warehous|تخزين/i.test(val)) return "warehousing"
  return "general_inquiry"
}

export function getExternalQuoteServiceLabel(
  key: ExternalQuoteServiceKey,
  locale: AppLocale,
): string {
  return EXTERNAL_QUOTE_SERVICE_LABELS[key]?.[locale === "ar" ? 0 : 1] ?? key
}

export function formatExternalQuoteTimestamp(iso: string | null | undefined, locale: AppLocale): string {
  if (!iso) return "—"
  const ms = Date.parse(iso)
  if (!Number.isFinite(ms)) return "—"
  const d = new Date(ms)
  const dd = String(d.getDate()).padStart(2, "0")
  const mm = String(d.getMonth() + 1).padStart(2, "0")
  const yyyy = String(d.getFullYear())
  const hh = String(d.getHours()).padStart(2, "0")
  const min = String(d.getMinutes()).padStart(2, "0")
  return enforceLatinNumerals(
    locale === "ar" ? `${dd}/${mm}/${yyyy} · ${hh}:${min}` : `${dd}/${mm}/${yyyy} ${hh}:${min}`,
  )
}

export function extractPendingIdsForSeen(
  queue: ExternalQuotationsQueueSnapshot | null | undefined,
): string[] {
  if (!queue || !Array.isArray(queue.requests)) return []
  return queue.requests
    .filter((item) => !item.replied_at && /^[a-z0-9_-]{1,100}$/i.test(item.id))
    .map((item) => item.id)
    .slice(0, 100)
}

export function extractInvitationTokenFromLink(rawLink: string): string | null {
  try {
    const parsed = new URL(rawLink)
    const token = (parsed.searchParams.get("token") || "").trim().toLowerCase()
    return /^[a-f0-9]{64}$/.test(token) ? token : null
  } catch {
    return null
  }
}

// ── Per-Staff Unseen Notification vs Awaiting-Reply Tracker ──────────────────

/**
 * Pure per-staff notification & queue state tracker proving the exact MOB-056 AC lifecycle:
 * 1. Start with 2 new unseen pending inquiries -> `unread === 2`, `pending === 2`.
 * 2. Successful queue open marks those 2 IDs seen for THIS staff member -> `unread === 0`,
 *    while BOTH inquiries strictly stay `replied_at === null` (`pending === 2`, NOT closed!).
 * 3. A new inquiry arrives -> `unread === 1`, `pending === 3`!
 * 4. Failed queue open NEVER clears `unread`!
 * 5. Only confirmed quotation reply send sets `replied_at` and decrements `pending`!
 */
export class ExternalQuotationBadgeTracker {
  private seenIds: Set<string>
  private inquiries: ExternalQuotationInquiry[]

  constructor(
    initialInquiries: readonly ExternalQuotationInquiry[] = [],
    initialSeenIds: readonly string[] = [],
  ) {
    this.inquiries = initialInquiries.map((q) => ({ ...q, contact: { ...q.contact } }))
    this.seenIds = new Set(initialSeenIds)
  }

  getUnreadCount(): number {
    return this.inquiries.filter((q) => !q.replied_at && !this.seenIds.has(q.id)).length
  }

  getPendingCount(): number {
    return this.inquiries.filter((q) => !q.replied_at).length
  }

  isInquirySeenByMe(id: string): boolean {
    return this.seenIds.has(id)
  }

  getQueueSnapshot(): ExternalQuotationsQueueSnapshot {
    const sorted = [...this.inquiries].sort((a, b) => {
      const aPending = a.replied_at ? 0 : 1
      const bPending = b.replied_at ? 0 : 1
      if (aPending !== bPending) return bPending - aPending
      return Date.parse(b.created_at) - Date.parse(a.created_at)
    })
    return {
      pending: this.getPendingCount(),
      requests: sorted.map((q) => ({ ...q, contact: { ...q.contact } })),
    }
  }

  /**
   * Marks visible pending inquiries as seen ONLY for the current staff user after a
   * successful queue load. Strictly NEVER sets `replied_at` or closes any inquiry!
   */
  markPendingSeenAfterSuccessfulOpen(ids?: readonly string[]): string[] {
    const targetIds = ids ?? extractPendingIdsForSeen(this.getQueueSnapshot())
    const marked: string[] = []
    for (const id of targetIds) {
      const found = this.inquiries.find((q) => q.id === id && !q.replied_at)
      if (!found) continue
      if (!this.seenIds.has(id)) {
        this.seenIds.add(id)
        marked.push(id)
      }
    }
    return marked
  }

  addIncomingInquiry(inquiry: ExternalQuotationInquiry): void {
    if (this.inquiries.some((q) => q.id === inquiry.id)) return
    this.inquiries.unshift({ ...inquiry, contact: { ...inquiry.contact } })
  }

  markInquiryReplied(id: string, repliedAtIso = new Date().toISOString()): boolean {
    const found = this.inquiries.find((q) => q.id === id)
    if (!found || found.replied_at) return false
    found.replied_at = repliedAtIso
    this.seenIds.add(id)
    return true
  }
}

// ── Reply Draft Builder & Validation ─────────────────────────────────────────

export function buildExternalQuoteReplyDraft(
  inquiry: ExternalQuotationInquiry,
  nowMs = Date.now(),
): ExternalQuoteReplyDraft {
  const validUntil = new Date(nowMs + 7 * 86_400_000).toISOString().slice(0, 10)
  const inferredService = inferExternalQuoteServiceKey(inquiry.contact.shipmentType)
  return {
    inquiryId: inquiry.id,
    operationId: generateMailboxRequestUuid(),
    email: inquiry.contact.email.trim(),
    companyName: (inquiry.contact.fullName || inquiry.contact.email || "").trim().slice(0, 200),
    subject: (inquiry.contact.shipmentType || "Logistics Quotation").trim().slice(0, 200),
    origin: inquiry.contact.from.trim().slice(0, 200),
    destination: inquiry.contact.to.trim().slice(0, 200),
    currency: "USD",
    operationType:
      inferredService === "sea_freight" ||
      inferredService === "air_freight" ||
      inferredService === "land_freight"
        ? "import"
        : "none",
    validUntilDate: validUntil,
    notes: "",
    items: [
      {
        serviceKey: inferredService,
        description: inquiry.contact.shipmentType.trim() || "",
        price: "",
      },
    ],
  }
}

export function computeDraftItemsTotalMinor(
  items: readonly ExternalQuoteLineItemDraft[],
): number {
  return items.reduce((sum, item) => {
    const n = Number(item.price)
    if (!Number.isFinite(n) || n <= 0) return sum
    return sum + Math.round(n * 100)
  }, 0)
}

export function validateExternalQuoteReplyDraft(
  draft: ExternalQuoteReplyDraft,
  nowMs = Date.now(),
):
  | {
      valid: true
      normalizedItems: { serviceKey: ExternalQuoteServiceKey; description: string; price: number }[]
      validUntilIso: string
      totalAmount: number
    }
  | { valid: false; code: "INVALID_EMAIL" | "MISSING_COMPANY" | "MISSING_SUBJECT" | "INVALID_VALIDITY" | "INVALID_ITEMS" } {
  if (!isValidEmailAddress(draft.email)) {
    return { valid: false, code: "INVALID_EMAIL" }
  }
  if (!draft.companyName.trim()) {
    return { valid: false, code: "MISSING_COMPANY" }
  }
  if (!draft.subject.trim()) {
    return { valid: false, code: "MISSING_SUBJECT" }
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.validUntilDate.trim())) {
    return { valid: false, code: "INVALID_VALIDITY" }
  }
  const endMs = Date.parse(`${draft.validUntilDate.trim()}T23:59:59.000Z`)
  const maxMs = nowMs + (EXTERNAL_QUOTE_MAX_VALIDITY_DAYS + 1) * 86_400_000
  if (!Number.isFinite(endMs) || endMs <= nowMs || endMs > maxMs) {
    return { valid: false, code: "INVALID_VALIDITY" }
  }
  if (!draft.items.length) {
    return { valid: false, code: "INVALID_ITEMS" }
  }
  const normalizedItems: {
    serviceKey: ExternalQuoteServiceKey
    description: string
    price: number
  }[] = []
  for (const item of draft.items) {
    const desc = item.description.trim()
    const price = Number(item.price)
    if (!desc || desc.length > 300 || !Number.isFinite(price) || price <= 0 || price > 999_999_999) {
      return { valid: false, code: "INVALID_ITEMS" }
    }
    normalizedItems.push({
      serviceKey: item.serviceKey,
      description: desc,
      price: Math.round(price * 100) / 100,
    })
  }
  const totalAmount = Math.round(normalizedItems.reduce((s, i) => s + i.price, 0) * 100) / 100
  return {
    valid: true,
    normalizedItems,
    validUntilIso: new Date(endMs).toISOString(),
    totalAmount,
  }
}

// ── Response Parsers ─────────────────────────────────────────────────────────

export function parseExternalQuotationsCountResponse(raw: unknown): number {
  if (!raw || typeof raw !== "object") return 0
  const unread = Number((raw as Record<string, unknown>).unread)
  return Number.isFinite(unread) && unread > 0 ? Math.floor(unread) : 0
}

export function parseExternalQuotationsQueueResponse(
  raw: unknown,
): ExternalQuotationsQueueSnapshot {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {}
  const requests: ExternalQuotationInquiry[] = Array.isArray(obj.requests)
    ? obj.requests
        .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === "object"))
        .map((r) => {
          const c =
            r.contact && typeof r.contact === "object"
              ? (r.contact as Record<string, unknown>)
              : {}
          return {
            id: typeof r.id === "string" ? r.id : "",
            created_at:
              typeof r.created_at === "string" ? r.created_at : new Date().toISOString(),
            replied_at: typeof r.replied_at === "string" ? r.replied_at : null,
            contact: {
              fullName: typeof c.fullName === "string" ? c.fullName : "",
              email: typeof c.email === "string" ? c.email : "",
              phone: typeof c.phone === "string" ? c.phone : "",
              from: typeof c.from === "string" ? c.from : "",
              to: typeof c.to === "string" ? c.to : "",
              shipmentType: typeof c.shipmentType === "string" ? c.shipmentType : "",
              cargo: typeof c.cargo === "string" ? c.cargo : "",
            },
          }
        })
        .filter((r) => r.id.length > 0)
    : []
  const computedPending = requests.filter((r) => !r.replied_at).length
  const pending =
    typeof obj.pending === "number" && Number.isFinite(obj.pending)
      ? Math.max(0, Math.floor(obj.pending))
      : computedPending
  return { pending, requests }
}

// ── Isolated Web Preview Dataset ─────────────────────────────────────────────

export const PREVIEW_SAMPLE_INVITATION_TOKEN =
  "a1b2c3d4e5f60718293a4b5c6d7e8f90123456789abcdef0123456789abcdef0"

export function createIsolatedWebPreviewExternalQuotes(
  sim: ExternalQuotesPreviewSim,
  locale: AppLocale,
): {
  tracker: ExternalQuotationBadgeTracker
  initialOpenInquiryId: string | null
  initialPreparedLink: PreparedExternalQuoteLink | null
} {
  const ar = locale === "ar"
  const now = Date.now()
  const iso = (minsAgo: number) => new Date(now - minsAgo * 60_000).toISOString()

  if (sim === "empty" || sim === "unauthorized") {
    return {
      tracker: new ExternalQuotationBadgeTracker([], []),
      initialOpenInquiryId: null,
      initialPreparedLink: null,
    }
  }

  const inquiry1: ExternalQuotationInquiry = {
    id: "ext_q_001",
    created_at: iso(18),
    replied_at: null,
    contact: {
      fullName: ar ? "شركة الدلتا للصناعات الغذائية" : "Delta Food Industries",
      email: "procurement@delta-foods.eg",
      phone: "+20 109 884 2210",
      from: ar ? "ميناء تشينغداو، الصين" : "Qingdao Port, China",
      to: ar ? "ميناء الإسكندرية، مصر" : "Alexandria Port, Egypt",
      shipmentType: ar ? "شحن بحري — حاوية 40 قدم" : "Sea Freight — 40ft HC Container",
      cargo: ar
        ? "خطوط تعبئة غذائية وزن 18 طن، جاهزة للشحن الأسبوع القادم، مطلوب شحن بحري وتخليص جمركي."
        : "18 MT food packaging lines ready next week. Need ocean freight + customs clearance.",
    },
  }

  const inquiry2: ExternalQuotationInquiry = {
    id: "ext_q_002",
    created_at: iso(64),
    replied_at: null,
    contact: {
      fullName: ar ? "مجموعة البحر المتوسط للمستلزمات الطبية" : "Mediterranean Medical Group",
      email: "logistics@med-group.eg",
      phone: "+20 102 553 1900",
      from: ar ? "مطار فرانكفورت (FRA)" : "Frankfurt Airport (FRA)",
      to: ar ? "مطار القاهرة الدولي (CAI)" : "Cairo International Airport (CAI)",
      shipmentType: ar ? "شحن جوي عاجل" : "Express Air Freight",
      cargo: ar
        ? "مستلزمات تشخيص طبي 420 كجم مبردة (2–8 مئوية)."
        : "420 kg temperature-controlled medical diagnostics (2–8 °C).",
    },
  }

  const inquiryReplied: ExternalQuotationInquiry = {
    id: "ext_q_000",
    created_at: iso(420),
    replied_at: iso(350),
    contact: {
      fullName: ar ? "النيل الأخضر للمعدات الزراعية" : "Green Nile Agri Equipment",
      email: "imports@greennile.eg",
      phone: "+20 111 402 8891",
      from: ar ? "ميناء دمياط" : "Damietta Port",
      to: ar ? "مدينة العاشر من رمضان" : "10th of Ramadan City",
      shipmentType: ar ? "تخليص جمركي ونقل بري" : "Customs Clearance & Land Transport",
      cargo: ar
        ? "جرارات زراعية — حاويتان 20 قدم."
        : "Agricultural tractors — 2x 20ft containers.",
    },
  }

  const inquiry3New: ExternalQuotationInquiry = {
    id: "ext_q_003",
    created_at: iso(1),
    replied_at: null,
    contact: {
      fullName: ar ? "شركة فاروس للهندسة الكهربائية" : "Pharos Electrical Engineering",
      email: "supply@pharos-eng.com",
      phone: "+20 100 778 4412",
      from: ar ? "ميناء شنغهاي، الصين" : "Shanghai Port, China",
      to: ar ? "ميناء العين السخنة، مصر" : "Sokhna Port, Egypt",
      shipmentType: ar ? "شحن بحري وتخزين" : "Sea Freight & Warehousing",
      cargo: ar
        ? "لوحات تحكم صناعية 11 طن — مطلوب عرض سعر شامل التخليص."
        : "11 MT industrial switchboards — full door-to-door quotation requested.",
    },
  }

  if (sim === "after_seen") {
    // Seen cleared badge to 0, while inquiry1 & inquiry2 STRICTLY stay `replied_at: null` (pending = 2)!
    return {
      tracker: new ExternalQuotationBadgeTracker(
        [inquiry1, inquiry2, inquiryReplied],
        [inquiry1.id, inquiry2.id, inquiryReplied.id],
      ),
      initialOpenInquiryId: null,
      initialPreparedLink: null,
    }
  }

  if (sim === "one_new_arrived") {
    // Previously seen 2 inquiries stay awaiting reply (seen), brand-new inquiry3 makes badge = 1 & pending = 3!
    return {
      tracker: new ExternalQuotationBadgeTracker(
        [inquiry3New, inquiry1, inquiry2, inquiryReplied],
        [inquiry1.id, inquiry2.id, inquiryReplied.id],
      ),
      initialOpenInquiryId: null,
      initialPreparedLink: null,
    }
  }

  if (sim === "prepare_reply") {
    return {
      tracker: new ExternalQuotationBadgeTracker(
        [inquiry1, inquiry2, inquiryReplied],
        [inquiry1.id, inquiry2.id, inquiryReplied.id],
      ),
      initialOpenInquiryId: inquiry1.id,
      initialPreparedLink: null,
    }
  }

  if (sim === "ready_to_send") {
    return {
      tracker: new ExternalQuotationBadgeTracker(
        [inquiry1, inquiry2, inquiryReplied],
        [inquiry1.id, inquiry2.id, inquiryReplied.id],
      ),
      initialOpenInquiryId: null,
      initialPreparedLink: {
        inquiryId: inquiry1.id,
        token: PREVIEW_SAMPLE_INVITATION_TOKEN,
        link: `https://nilelinklogistics.com/${locale}/quotation-invitation?token=${PREVIEW_SAMPLE_INVITATION_TOKEN}`,
      },
    }
  }

  // Default `two_new`: 2 unseen pending inquiries (`unread === 2`, `pending === 2`)
  return {
    tracker: new ExternalQuotationBadgeTracker(
      [inquiry1, inquiry2, inquiryReplied],
      [inquiryReplied.id],
    ),
    initialOpenInquiryId: null,
    initialPreparedLink: null,
  }
}
