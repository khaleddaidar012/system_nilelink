/**
 * MOB-044 — Company WhatsApp Inbox Core (Separate from MOB-026 Portal Chat).
 *
 * Pure TypeScript domain module (zero React Native dependency -> fast deterministic tests):
 * - Mirrors `lib/whatsapp/inbox.ts` (`v1.0` `0c37932`) contract verbatim:
 *   - Search by display name, linked company name, or phone number (normalizing Arabic-Indic
 *     digits `٠-٩` and punctuation `+() -`).
 *   - Exact 6 filters: `all` (الكل), `mine` (لي), `unassigned` (غير المعيّن),
 *     `unread` (غير المقروء), `waiting` (بانتظار رد), `closed` (المغلق).
 *   - Full conversation metadata: company, department, assigned staff member, state, preview.
 *   - Preserves active filter, search query, pagination limit, scroll offset (`scrollY`),
 *     and last opened conversation ID across list <-> thread AND cross-screen navigation.
 *   - Strictly separates Company WhatsApp Inbox (`staff_whatsapp_inbox`) from internal
 *     MOB-026 chat (`portal_messages` / `portal_chat`).
 */

import type { AppLocale } from "../i18n/translations"
import { enforceLatinNumerals } from "../theme/formatting"
import type { ResolvedTheme } from "../theme/tokens"
import type { StaffCapabilities } from "./teamOverviewCore"
import { isStaffRole } from "../navigation/routingCore"
import { getWhatsAppMessageKindLabel } from "./whatsappExtendedMessagesCore"

export type WhatsAppInboxFilter =
  | "all"
  | "mine"
  | "unassigned"
  | "unread"
  | "waiting"
  | "closed"

export interface WhatsAppFilterOption {
  key: WhatsAppInboxFilter
  ar: string
  en: string
}

export const WHATSAPP_INBOX_FILTERS: readonly WhatsAppFilterOption[] = [
  { key: "all", ar: "الكل", en: "All" },
  { key: "mine", ar: "لي", en: "Mine" },
  { key: "unassigned", ar: "غير المعيّن", en: "Unassigned" },
  { key: "unread", ar: "غير المقروء", en: "Unread" },
  { key: "waiting", ar: "بانتظار رد", en: "Awaiting reply" },
  { key: "closed", ar: "المغلق", en: "Closed" },
]

export const WHATSAPP_BRAND_GREEN = "#16a36c"
export const WHATSAPP_BRAND_GREEN_DARK = "#087754"
export const WHATSAPP_MAX_QUERY_LENGTH = 100
export const WHATSAPP_DEFAULT_LIMIT = 50
export const WHATSAPP_MAX_LIMIT = 500
/** MOB-045: Polling cadences matching website v1.0 (`WhatsAppInbox.tsx` & `navigation.ts`). */
export const WHATSAPP_QUEUE_POLL_MS = 4000
export const WHATSAPP_THREAD_POLL_MS = 2000
export const WHATSAPP_SUMMARY_POLL_MS = 30000
/** MOB-046: Exact WhatsApp text reply length limit matching `lib/whatsapp/inbox.ts`. */
export const WHATSAPP_MAX_REPLY_LENGTH = 4096

export interface WhatsAppDeliveryEvent {
  state: string
  at: number
  code?: string | null
}

export interface WhatsAppConversationRow {
  id: string
  displayName: string | null
  company: string | null
  contactWaId: string
  department: string
  state: "open" | "closed"
  assigneeId: string | null
  assigneeName: string | null
  mine: boolean
  unread: number
  updatedAt: number
  direction: "in" | "out" | null
  delivery: string | null
  preview: string
  kind: string
}

export interface WhatsAppQueuePage {
  connected: boolean
  unreadTotal: number
  rows: WhatsAppConversationRow[]
  more: boolean
}

export interface WhatsAppQuotedReference {
  messageId: number
  direction?: "in" | "out"
  preview: string
}

export interface WhatsAppMessageItem {
  messageId: number
  direction: "in" | "out"
  kind: string
  body: string
  sentAt: number
  delivery: string | null
  events: WhatsAppDeliveryEvent[]
  /** MOB-046: Optional quoted reference displayed inside the sent bubble. */
  quotedReply?: WhatsAppQuotedReference | null
}

export interface WhatsAppConversationDetail {
  id: string
  department: string
  displayName: string | null
  company: string | null
  contactWaId: string
  state: "open" | "closed"
  assigneeId: string | null
  assigneeName: string | null
  canReply: boolean
  replyUntil: number
  more: boolean
  messages: WhatsAppMessageItem[]
}

export interface PreservedWhatsAppInboxSnapshot {
  filter: WhatsAppInboxFilter
  searchQuery: string
  limit: number
  scrollY: number
  selectedConversationId: string | null
}

export const INITIAL_PRESERVED_WHATSAPP_INBOX_SNAPSHOT: PreservedWhatsAppInboxSnapshot = {
  filter: "all",
  searchQuery: "",
  limit: WHATSAPP_DEFAULT_LIMIT,
  scrollY: 0,
  selectedConversationId: null,
}

export type WhatsAppInboxPreviewSim =
  | "authorized"
  | "super_admin"
  | "channel_inactive"
  | "empty"
  | "unauthorized"

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback
}

function asNullableString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null
}

function asNumber(value: unknown, fallback = 0): number {
  const n = typeof value === "number" ? value : Number(value)
  return Number.isFinite(n) ? n : fallback
}

/**
 * Exact mirror of `lib/whatsapp/inbox.ts` phone search normalization:
 * converts Arabic-Indic digits `٠-٩` to Latin `0-9` and strips `+() -`.
 */
export function normalizeWhatsAppSearchPhone(rawQuery: string): string {
  return enforceLatinNumerals(rawQuery)
    .replace(/[+()\s-]/g, "")
    .trim()
}

export function isValidWhatsAppFilter(value: string | null | undefined): value is WhatsAppInboxFilter {
  return (
    value === "all" ||
    value === "mine" ||
    value === "unassigned" ||
    value === "unread" ||
    value === "waiting" ||
    value === "closed"
  )
}

/**
 * Determines whether the Company WhatsApp Inbox shortcut MUST remain visible in
 * Team navigation (Header, Overview Shortcuts, and Team More) across transitions.
 * Strictly hidden for customers and read-only designers (matching `lib/whatsapp/inbox.ts`).
 */
export function shouldShowWhatsAppShortcut(
  capabilities: StaffCapabilities | null | undefined,
  liveAuthorizedOverride?: boolean | null,
): boolean {
  if (!capabilities || !isStaffRole(capabilities.role)) return false
  if (capabilities.role === "super_admin") {
    return liveAuthorizedOverride !== false
  }
  if (capabilities.readOnly || capabilities.staffCategory === "designer") {
    return false
  }
  if (typeof liveAuthorizedOverride === "boolean") {
    return liveAuthorizedOverride
  }
  return capabilities.canAccessWhatsApp !== false
}

export function formatWhatsAppDepartment(department: string, locale: AppLocale): string {
  const ar = locale === "ar"
  const key = department.trim().toLowerCase()
  if (key === "operations") return ar ? "العمليات" : "Operations"
  if (key === "sales") return ar ? "المبيعات" : "Sales"
  if (key === "accounts") return ar ? "الحسابات" : "Accounts"
  if (key === "customs") return ar ? "التخليص الجمركي" : "Customs"
  return department || (ar ? "عام" : "General")
}

export function formatWhatsAppDisplayTitle(
  row: Pick<WhatsAppConversationRow, "displayName" | "company" | "contactWaId">,
): string {
  return row.displayName || row.company || `+${row.contactWaId}`
}

export function formatWhatsAppPreviewLine(
  row: Pick<WhatsAppConversationRow, "kind" | "preview">,
  locale: AppLocale,
): string {
  const ar = locale === "ar"
  if (row.kind === "hidden") return ar ? "حُذفت لديك" : "Deleted for you"
  if (row.kind === "image") return ar ? "صورة" : "Image"
  if (row.kind === "document") return ar ? "ملف مرفق" : "Document"
  if (row.kind === "audio") return ar ? "رسالة صوتية" : "Voice message"
  if (row.kind && row.kind !== "text") {
    return getWhatsAppMessageKindLabel(row.kind, locale)
  }
  return row.preview || (ar ? "لا توجد رسائل بعد" : "No messages yet")
}

export function resolveWhatsAppAssigneeLabel(
  row: Pick<WhatsAppConversationRow, "mine" | "assigneeId" | "assigneeName">,
  locale: AppLocale,
): string {
  const ar = locale === "ar"
  if (row.mine) return ar ? "لي" : "Mine"
  if (row.assigneeName) return row.assigneeName
  if (row.assigneeId) return ar ? "معيّن لموظف" : "Assigned"
  return ar ? "غير معيّن" : "Unassigned"
}

export function resolveWhatsAppConversationStatusMeta(
  row: Pick<WhatsAppConversationRow, "state" | "direction" | "delivery">,
  locale: AppLocale,
): { label: string; tone: "positive" | "warning" | "neutral" | "danger" } {
  const ar = locale === "ar"
  if (row.state === "closed") {
    return { label: ar ? "مغلقة" : "Closed", tone: "neutral" }
  }
  if (
    row.direction === "in" ||
    row.delivery === "failed" ||
    row.delivery === "unknown" ||
    row.delivery === "queued"
  ) {
    return { label: ar ? "بانتظار رد" : "Awaiting reply", tone: "warning" }
  }
  return { label: ar ? "مفتوحة" : "Open", tone: "positive" }
}

export function formatWhatsAppTimeLabel(
  timestampMs: number,
  locale: AppLocale,
  compactList = true,
  nowMs = Date.now(),
): string {
  if (!Number.isFinite(timestampMs) || timestampMs <= 0) return ""
  const date = new Date(timestampMs)
  const now = new Date(nowMs)
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()

  const hh = String(date.getHours()).padStart(2, "0")
  const mm = String(date.getMinutes()).padStart(2, "0")
  if (!compactList || sameDay) {
    return `${hh}:${mm}`
  }
  const dd = String(date.getDate()).padStart(2, "0")
  const mo = String(date.getMonth() + 1).padStart(2, "0")
  return `${dd}/${mo}`
}

/**
 * Exact client-side / preview filter matcher matching `lib/whatsapp/inbox.ts` SQL WHERE:
 * - Search matches `displayName`, `company`, or `contactWaId` (normalized Arabic/Latin phone digits).
 * - Filters match `all`, `mine`, `unassigned`, `unread`, `waiting`, `closed`.
 */
export function matchesWhatsAppConversation(
  row: WhatsAppConversationRow,
  filter: WhatsAppInboxFilter,
  rawQuery: string,
): boolean {
  const q = rawQuery.trim().toLowerCase()
  const phone = normalizeWhatsAppSearchPhone(rawQuery)

  if (q.length > 0) {
    const nameMatch = (row.displayName ?? "").toLowerCase().includes(q)
    const companyMatch = (row.company ?? "").toLowerCase().includes(q)
    const phoneMatch = phone.length > 0 && row.contactWaId.includes(phone)
    if (!nameMatch && !companyMatch && !phoneMatch) {
      return false
    }
  }

  if (filter === "all") return true
  if (filter === "closed") return row.state === "closed"
  if (filter === "unread") return row.unread > 0
  if (row.state !== "open") return false
  if (filter === "mine") return row.mine
  if (filter === "unassigned") return !row.assigneeId
  if (filter === "waiting") {
    return (
      row.direction === "in" ||
      row.delivery === "failed" ||
      row.delivery === "unknown" ||
      row.delivery === "queued"
    )
  }
  return true
}

export function parseWhatsAppQueueResponse(raw: unknown): WhatsAppQueuePage {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {}
  const rowsRaw = Array.isArray(obj.rows) ? obj.rows : []
  const rows: WhatsAppConversationRow[] = rowsRaw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
    .map((item) => ({
      id: asString(item.id),
      displayName: asNullableString(item.display_name ?? item.displayName),
      company: asNullableString(item.company),
      contactWaId: asString(item.contact_wa_id ?? item.contactWaId),
      department: asString(item.department, "operations"),
      state: (item.state === "closed" ? "closed" : "open") as "open" | "closed",
      assigneeId: asNullableString(item.assignee_id ?? item.assigneeId),
      assigneeName: asNullableString(item.assignee ?? item.assigneeName),
      mine: Boolean(item.mine),
      unread: Math.max(0, asNumber(item.unread, 0)),
      updatedAt: asNumber(item.updated_at ?? item.updatedAt, 0),
      direction: (item.direction === "in" || item.direction === "out" ? item.direction : null) as "in" | "out" | null,
      delivery: asNullableString(item.delivery),
      preview: asString(item.preview),
      kind: asString(item.kind, "text"),
    }))
    .filter((row) => row.id.length > 0)

  return {
    connected: Boolean(obj.connected),
    unreadTotal: Math.max(0, asNumber(obj.unread, 0)),
    rows,
    more: Boolean(obj.more),
  }
}

export function parseWhatsAppConversationResponse(raw: unknown): WhatsAppConversationDetail | null {
  if (!raw || typeof raw !== "object") return null
  const obj = raw as Record<string, unknown>
  const id = asString(obj.id)
  if (!id) return null

  const rawMsgs = Array.isArray(obj.messages) ? obj.messages : []
  const messages: WhatsAppMessageItem[] = rawMsgs
    .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === "object"))
    .map((m) => ({
      messageId: asNumber(m.message_id ?? m.messageId, 0),
      direction: (m.direction === "out" ? "out" : "in") as "in" | "out",
      kind: asString(m.kind, "text"),
      body: asString(m.body),
      sentAt: asNumber(m.sent_at ?? m.sentAt, 0),
      delivery: asNullableString(m.delivery),
      events: Array.isArray(m.events)
        ? m.events
            .filter((e): e is Record<string, unknown> => Boolean(e && typeof e === "object"))
            .map((e) => ({
              state: asString(e.state),
              at: asNumber(e.at, 0),
              code: asNullableString(e.code),
            }))
        : [],
    }))
    .filter((m) => m.messageId > 0)

  return {
    id,
    department: asString(obj.department, "operations"),
    displayName: asNullableString(obj.display_name ?? obj.displayName),
    company: asNullableString(obj.company),
    contactWaId: asString(obj.contact_wa_id ?? obj.contactWaId),
    state: obj.state === "closed" ? "closed" : "open",
    assigneeId: asNullableString(obj.assignee_id ?? obj.assigneeId),
    assigneeName: asNullableString(obj.assignee ?? obj.assigneeName),
    canReply: Boolean(obj.canReply ?? obj.can_reply),
    replyUntil: asNumber(obj.replyUntil, 0),
    more: Boolean(obj.more),
    messages,
  }
}

function createPreviewDataset(locale: AppLocale): WhatsAppConversationRow[] {
  const ar = locale === "ar"
  const now = Date.now()
  return [
    {
      id: "wa_conv_zanaty_01",
      displayName: ar ? "معاذ الزناتي" : "Moaz El-Zanaty",
      company: ar ? "شركة الزناتي للاستيراد والتصدير" : "El-Zanaty Import & Export Co.",
      contactWaId: "201000018549",
      department: "operations",
      state: "open",
      assigneeId: "usr_staff_me",
      assigneeName: ar ? "أحمد طارق" : "Ahmed Tarek",
      mine: true,
      unread: 2,
      updatedAt: now - 4 * 60_000,
      direction: "in",
      delivery: null,
      preview: ar
        ? "مساء الخير، هل وصلت بوليصة الشحن الأصلية لميناء الإسكندرية؟"
        : "Hi team, has the original Bill of Lading arrived at Alexandria port?",
      kind: "text",
    },
    {
      id: "wa_conv_delta_02",
      displayName: ar ? "هاني عبد الرحمن" : "Hany Abdelrahman",
      company: ar ? "الدلتا للتجارة والتوريدات" : "Delta Trading & Supplies",
      contactWaId: "201122334455",
      department: "sales",
      state: "open",
      assigneeId: null,
      assigneeName: null,
      mine: false,
      unread: 1,
      updatedAt: now - 22 * 60_000,
      direction: "in",
      delivery: null,
      preview: ar
        ? "نحتاج عرض سعر لحاوية 40 قدم من شنغهاي إلى العين السخنة"
        : "Need a freight quote for 1x40ft HC from Shanghai to Ain Sokhna",
      kind: "text",
    },
    {
      id: "wa_conv_pharos_03",
      displayName: ar ? "مارينا يوسف" : "Marina Youssef",
      company: ar ? "فاروس للصناعات الهندسية" : "Pharos Engineering Industries",
      contactWaId: "201277889900",
      department: "accounts",
      state: "open",
      assigneeId: "usr_staff_acc",
      assigneeName: ar ? "كريم عادل" : "Karim Adel",
      mine: false,
      unread: 0,
      updatedAt: now - 95 * 60_000,
      direction: "out",
      delivery: "delivered",
      preview: ar
        ? "تم إرسال كشف الحساب المحدث بصيغة PDF ومراجعة التحويل البنكي."
        : "Updated PDF statement sent and bank transfer confirmed.",
      kind: "text",
    },
    {
      id: "wa_conv_nile_04",
      displayName: ar ? "خالد منصور" : "Khaled Mansour",
      company: ar ? "النيل الأخضر للحاصلات الزراعية" : "Green Nile Agro Exports",
      contactWaId: "201099887766",
      department: "operations",
      state: "open",
      assigneeId: "usr_staff_me",
      assigneeName: ar ? "أحمد طارق" : "Ahmed Tarek",
      mine: true,
      unread: 1,
      updatedAt: now - 3 * 3600_000,
      direction: "in",
      delivery: null,
      preview: "[Media]",
      kind: "document",
    },
    {
      id: "wa_conv_med_05",
      displayName: ar ? "تامر السيد" : "Tamer El-Sayed",
      company: ar ? "المتوسط للمعدات الطبية" : "Mediterranean Medical Equip.",
      contactWaId: "201554433221",
      department: "operations",
      state: "closed",
      assigneeId: "usr_staff_me",
      assigneeName: ar ? "أحمد طارق" : "Ahmed Tarek",
      mine: true,
      unread: 0,
      updatedAt: now - 28 * 3600_000,
      direction: "out",
      delivery: "read",
      preview: ar
        ? "تم تسليم الشحنة وإغلاق الملف بنجاح. شكرًا لتعاملكم مع نايل لينك."
        : "Cargo delivered and file closed. Thank you for shipping with NileLink.",
      kind: "text",
    },
  ]
}

export function createIsolatedWebPreviewWhatsAppQueue(
  sim: WhatsAppInboxPreviewSim,
  filter: WhatsAppInboxFilter,
  searchQuery: string,
  locale: AppLocale,
): WhatsAppQueuePage {
  if (sim === "channel_inactive") {
    return { connected: false, unreadTotal: 0, rows: [], more: false }
  }
  if (sim === "empty") {
    return { connected: true, unreadTotal: 0, rows: [], more: false }
  }
  const allRows = createPreviewDataset(locale)
  const unreadTotal = allRows.reduce((sum, r) => sum + r.unread, 0)
  const rows = allRows.filter((row) => matchesWhatsAppConversation(row, filter, searchQuery))
  return {
    connected: true,
    unreadTotal,
    rows,
    more: false,
  }
}

export function createIsolatedWebPreviewWhatsAppDetail(
  id: string,
  locale: AppLocale,
): WhatsAppConversationDetail {
  const ar = locale === "ar"
  const allRows = createPreviewDataset(locale)
  const row = allRows.find((r) => r.id === id) ?? allRows[0]!
  const now = Date.now()
  const baseTs = row.updatedAt
  return {
    id: row.id,
    department: row.department,
    displayName: row.displayName,
    company: row.company,
    contactWaId: row.contactWaId,
    state: row.state,
    assigneeId: row.assigneeId,
    assigneeName: row.assigneeName,
    canReply: row.state === "open",
    replyUntil: row.state === "open" ? now + 18 * 3600_000 : now - 4 * 3600_000,
    more: false,
    messages: [
      {
        messageId: 110,
        direction: row.direction ?? "in",
        kind: row.kind,
        body: row.preview,
        sentAt: baseTs,
        delivery: row.delivery,
        events:
          row.direction === "out" && row.delivery
            ? [
                { state: "queued", at: baseTs - 3_000 },
                { state: "accepted", at: baseTs - 2_000 },
                { state: "sent", at: baseTs - 1_500 },
                ...(row.delivery === "delivered" || row.delivery === "read"
                  ? [{ state: "delivered", at: baseTs - 800 }]
                  : []),
                ...(row.delivery === "read" ? [{ state: "read", at: baseTs }] : []),
              ]
            : [],
      },
      {
        messageId: 109,
        direction: "in",
        kind: "document",
        body: "Bill_of_Lading_NL20260049.pdf",
        sentAt: baseTs - 45_000,
        delivery: null,
        events: [],
      },
      {
        messageId: 108,
        direction: "in",
        kind: "image",
        body: ar ? "صورة ختم الحاوية — ميناء الإسكندرية" : "Container seal photo — Alexandria port",
        sentAt: baseTs - 70_000,
        delivery: null,
        events: [],
      },
      {
        messageId: 107,
        direction: "in",
        kind: "audio",
        body: "[Media]",
        sentAt: baseTs - 95_000,
        delivery: null,
        events: [],
      },
      {
        messageId: 106,
        direction: "out",
        kind: "text",
        body: ar
          ? "تم إرسال إشعار الإفراج المبدئي — بانتظار تأكيد التسليم من الشبكة."
          : "Preliminary clearance notice submitted — awaiting delivery confirmation.",
        sentAt: baseTs - 3 * 60_000,
        delivery: "accepted",
        events: [
          { state: "queued", at: baseTs - 3 * 60_000 - 1_500 },
          { state: "accepted", at: baseTs - 3 * 60_000 },
        ],
      },
      {
        messageId: 105,
        direction: "out",
        kind: "text",
        body: ar
          ? "تم إرسال نسخة مسودة البيان الجمركي للمراجعة."
          : "Draft customs declaration sent for review.",
        sentAt: baseTs - 7 * 60_000,
        delivery: "failed",
        events: [
          { state: "queued", at: baseTs - 7 * 60_000 - 3_000 },
          { state: "accepted", at: baseTs - 7 * 60_000 - 1_500 },
          { state: "failed", at: baseTs - 7 * 60_000, code: "131047" },
        ],
      },
      {
        messageId: 104,
        direction: "out",
        kind: "text",
        body: ar
          ? "جاري مطابقة أرقام الحاويات مع وكيل الخط الملاحي."
          : "Matching container numbers with the shipping line agent.",
        sentAt: baseTs - 11 * 60_000,
        delivery: "sent",
        events: [
          { state: "queued", at: baseTs - 11 * 60_000 - 2_000 },
          { state: "accepted", at: baseTs - 11 * 60_000 - 1_000 },
          { state: "sent", at: baseTs - 11 * 60_000 },
        ],
      },
      {
        messageId: 103,
        direction: "out",
        kind: "text",
        body: ar
          ? "تم تسجيل البوليصة في نظام التخليص، وسيصلك رقم ACI فور الاعتماد."
          : "Bill of Lading logged in customs clearance; ACI reference follows shortly.",
        sentAt: baseTs - 16 * 60_000,
        delivery: "delivered",
        events: [
          { state: "queued", at: baseTs - 16 * 60_000 - 4_000 },
          { state: "accepted", at: baseTs - 16 * 60_000 - 3_000 },
          { state: "sent", at: baseTs - 16 * 60_000 - 2_000 },
          { state: "delivered", at: baseTs - 16 * 60_000 },
        ],
      },
      {
        messageId: 102,
        direction: "out",
        kind: "text",
        body: ar
          ? "أهلًا بك في نايل لينك لوجستكس، جاري مراجعة رقم الشحنة وتحديثك بالتفاصيل فورًا."
          : "Welcome to NileLink Logistics. We are checking your shipment reference and will update you shortly.",
        sentAt: baseTs - 22 * 60_000,
        delivery: "read",
        events: [
          { state: "queued", at: baseTs - 22 * 60_000 - 5_000 },
          { state: "accepted", at: baseTs - 22 * 60_000 - 4_000 },
          { state: "sent", at: baseTs - 22 * 60_000 - 3_000 },
          { state: "delivered", at: baseTs - 22 * 60_000 - 2_000 },
          { state: "read", at: baseTs - 22 * 60_000 },
        ],
        quotedReply: {
          messageId: 101,
          direction: "in",
          preview: ar
            ? "السلام عليكم، بخصوص الشحنة رقم NL-2026-0049 بميناء الإسكندرية."
            : "Hello, following up on shipment NL-2026-0049 at Alexandria port.",
        },
      },
      {
        messageId: 101,
        direction: "in",
        kind: "text",
        body: ar
          ? "السلام عليكم، بخصوص الشحنة رقم NL-2026-0049 بميناء الإسكندرية."
          : "Hello, following up on shipment NL-2026-0049 at Alexandria port.",
        sentAt: baseTs - 35 * 60_000,
        delivery: null,
        events: [],
      },
    ],
  }
}

// ── MOB-045: Live Auto-Sync, Single-Occurrence Deduplication & Per-User Read Cursors ──

/**
 * Deduplicates WhatsApp messages strictly by `messageId` (latest version wins)
 * and sorts descending (`newest -> oldest`) so incoming messages appear ONCE.
 */
export function dedupeWhatsAppMessages(
  messages: readonly WhatsAppMessageItem[],
): WhatsAppMessageItem[] {
  const byId = new Map<number, WhatsAppMessageItem>()
  for (const msg of messages) {
    if (!Number.isSafeInteger(msg.messageId) || msg.messageId <= 0) continue
    byId.set(msg.messageId, msg)
  }
  return Array.from(byId.values()).sort((a, b) => b.messageId - a.messageId)
}

/**
 * Mirrors `WhatsAppInbox.tsx` `mergeThread` + strict `messageId` deduplication:
 * - When new messages arrive during background/live polling, keeps previously loaded
 *   older history if pages overlap, and guarantees ZERO duplicate message bubbles!
 */
export function mergeWhatsAppConversationPages(
  previous: WhatsAppConversationDetail | null,
  latest: WhatsAppConversationDetail,
): WhatsAppConversationDetail {
  if (!previous || previous.id !== latest.id) {
    return { ...latest, messages: dedupeWhatsAppMessages(latest.messages) }
  }
  if (!latest.more) {
    return { ...latest, messages: dedupeWhatsAppMessages(latest.messages) }
  }
  const latestOldestId = latest.messages[latest.messages.length - 1]?.messageId
  if (!latestOldestId) {
    return { ...latest, messages: dedupeWhatsAppMessages(latest.messages) }
  }
  const overlapIdx = previous.messages.findIndex((m) => m.messageId === latestOldestId)
  if (overlapIdx < 0) {
    return { ...latest, messages: dedupeWhatsAppMessages(latest.messages) }
  }
  const preservedOlder = previous.messages.slice(overlapIdx + 1)
  return {
    ...latest,
    messages: dedupeWhatsAppMessages([...latest.messages, ...preservedOlder]),
    more: previous.more,
  }
}

/**
 * Deduplicates synced queue rows by conversation `id` while preserving server ordering.
 */
export function mergeWhatsAppQueueSync(latest: WhatsAppQueuePage): WhatsAppQueuePage {
  const seen = new Set<string>()
  const uniqueRows: WhatsAppConversationRow[] = []
  for (const row of latest.rows) {
    if (!row.id || seen.has(row.id)) continue
    seen.add(row.id)
    uniqueRows.push(row)
  }
  return {
    connected: latest.connected,
    unreadTotal: Math.max(0, latest.unreadTotal),
    rows: uniqueRows,
    more: latest.more,
  }
}

/**
 * Updates the local queue snapshot ONLY AFTER `POST /api/admin/whatsapp/conversations/{id}?last=...`
 * succeeds for the current user, clearing ONLY that conversation's unread count for this user.
 */
export function applyConfirmedReadToQueue(
  queue: WhatsAppQueuePage | null,
  conversationId: string,
): WhatsAppQueuePage | null {
  if (!queue) return null
  let clearedCount = 0
  const nextRows = queue.rows.map((row) => {
    if (row.id !== conversationId) return row
    clearedCount = row.unread
    return { ...row, unread: 0 }
  })
  return {
    ...queue,
    unreadTotal: Math.max(0, queue.unreadTotal - clearedCount),
    rows: nextRows,
  }
}

/**
 * Strictly per-user monotonic WhatsApp read-cursor tracker mirroring server table
 * `wa_reads(conversation_id, user_id, last_message_id)`.
 * - Guarantees reading as Staff A advances ONLY Staff A's cursor and NEVER resets Staff B's unread count!
 * - Prevents redundant `markRead` POSTs and blocks stale rollbacks.
 */
export class PerUserWhatsAppReadTracker {
  private readonly cursorsByUser = new Map<string, Map<string, number>>()

  getLastConfirmed(userId: string, conversationId: string): number {
    return this.cursorsByUser.get(userId)?.get(conversationId) ?? 0
  }

  needsMarkRead(userId: string, conversationId: string, newestMessageId: number): boolean {
    if (!userId.trim() || !conversationId.trim()) return false
    if (!Number.isSafeInteger(newestMessageId) || newestMessageId <= 0) return false
    return newestMessageId > this.getLastConfirmed(userId, conversationId)
  }

  confirmRead(userId: string, conversationId: string, messageId: number): number {
    if (!userId.trim() || !conversationId.trim() || !Number.isSafeInteger(messageId) || messageId <= 0) {
      return this.getLastConfirmed(userId, conversationId)
    }
    let userMap = this.cursorsByUser.get(userId)
    if (!userMap) {
      userMap = new Map<string, number>()
      this.cursorsByUser.set(userId, userMap)
    }
    const next = Math.max(userMap.get(conversationId) ?? 0, messageId)
    userMap.set(conversationId, next)
    return next
  }

  /**
   * Computes unread inbound messages strictly for ONE user (`userId`), matching
   * `SELECT count(*) FROM wa_messages WHERE direction='in' AND id > coalesce(r.last_message_id, 0)`.
   */
  countUnreadForUser(
    userId: string,
    conversations: ReadonlyArray<{
      conversationId: string
      messages: ReadonlyArray<Pick<WhatsAppMessageItem, "messageId" | "direction">>
    }>,
  ): number {
    let total = 0
    for (const conv of conversations) {
      const lastRead = this.getLastConfirmed(userId, conv.conversationId)
      for (const msg of conv.messages) {
        if (msg.direction === "in" && msg.messageId > lastRead) {
          total += 1
        }
      }
    }
    return total
  }

  clearUser(userId: string): void {
    this.cursorsByUser.delete(userId)
  }

  clearAll(): void {
    this.cursorsByUser.clear()
  }
}

/**
 * Pure helper for inserting an incoming WhatsApp message into preview/local state
 * with strict deduplication by `messageId` (guarantees the message appears ONCE!).
 */
export function applyIncomingMessageWithoutDuplicate(params: {
  queue: WhatsAppQueuePage
  detail: WhatsAppConversationDetail | null
  conversationId: string
  incoming: WhatsAppMessageItem
  isConversationCurrentlyOpen: boolean
}): {
  queue: WhatsAppQueuePage
  detail: WhatsAppConversationDetail | null
  inserted: boolean
} {
  const { queue, detail, conversationId, incoming, isConversationCurrentlyOpen } = params
  const alreadyInDetail =
    detail?.id === conversationId &&
    detail.messages.some((m) => m.messageId === incoming.messageId)

  if (alreadyInDetail) {
    return { queue, detail, inserted: false }
  }

  const nextDetail =
    detail && detail.id === conversationId
      ? {
          ...detail,
          messages: dedupeWhatsAppMessages([incoming, ...detail.messages]),
        }
      : detail

  const incrementUnread = incoming.direction === "in" && !isConversationCurrentlyOpen ? 1 : 0
  let rowUpdated = false
  const nextRows = queue.rows.map((row) => {
    if (row.id !== conversationId) return row
    rowUpdated = true
    return {
      ...row,
      updatedAt: Math.max(row.updatedAt, incoming.sentAt),
      direction: incoming.direction,
      kind: incoming.kind,
      preview: incoming.body,
      unread: row.unread + incrementUnread,
    }
  })

  // Sort most recently updated conversation to top
  nextRows.sort((a, b) => b.updatedAt - a.updatedAt)

  return {
    queue: {
      ...queue,
      unreadTotal: queue.unreadTotal + (rowUpdated ? incrementUnread : 0),
      rows: nextRows,
    },
    detail: nextDetail,
    inserted: true,
  }
}

// ── MOB-046: Text Reply, Message Quoting, 24h Window Guard & Zero-Duplicate Controller ──

export type WhatsAppReplyBlockReason =
  | "denied"
  | "closed"
  | "expired"
  | "queued"
  | "unknown"

export type WhatsAppReplyOutcomeCode =
  | "accepted"
  | "stale"
  | "failed"
  | "unavailable"
  | "denied"
  | "unknown"

export interface WhatsAppQuoteTarget {
  messageId: number
  direction: "in" | "out"
  label: string
}

export type WhatsAppReplyPreviewSim = "normal" | "uncertain_network" | "window_expired" | "denied"

const CONFIRMED_QUOTABLE_OUTGOING = new Set(["accepted", "sent", "delivered", "read"])
const UUID_V4_REGEX = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i

export function generateWhatsAppReplyUuid(): string {
  const g = globalThis as { crypto?: { randomUUID?: () => string } }
  if (typeof g.crypto?.randomUUID === "function") {
    return g.crypto.randomUUID()
  }
  const hex = () => Math.floor(Math.random() * 0x10000).toString(16).padStart(4, "0")
  return `${hex()}${hex()}-${hex()}-4${hex().slice(1)}-a${hex().slice(1)}-${hex()}${hex()}${hex()}`
}

export function isValidWhatsAppReplyUuid(value: string): boolean {
  return UUID_V4_REGEX.test(value)
}

/**
 * Mirrors `ReplyBox.tsx` lines 64-67 & `lib/whatsapp/inbox.ts` lines 177-187:
 * - Blocks reply if `!canReply`, `state === "closed"`, missing/expired `replyUntil`,
 *   OR latest outgoing message is still `queued` / `unknown` (prevents duplicate sends!).
 */
export function resolveWhatsAppReplyBlockReason(
  detail: Pick<WhatsAppConversationDetail, "canReply" | "state" | "replyUntil" | "messages"> | null,
  nowMs = Date.now(),
): WhatsAppReplyBlockReason | null {
  if (!detail) return "denied"
  if (!detail.canReply) return "denied"
  if (detail.state === "closed") return "closed"
  const latest = detail.messages[0]
  if (!latest || !detail.replyUntil || detail.replyUntil <= nowMs) {
    return "expired"
  }
  if (
    latest.direction === "out" &&
    (!latest.delivery || latest.delivery === "queued" || latest.delivery === "unknown")
  ) {
    return latest.delivery === "queued" ? "queued" : "unknown"
  }
  return null
}

/**
 * Mirrors `WhatsAppInbox.tsx` line 229 & `lib/whatsapp/inbox.ts` line 169:
 * - Only non-hidden messages can be quoted when the user is allowed to reply,
 *   and outgoing messages must be accepted/sent/delivered/read (have a valid provider `wamid.`).
 */
export function canQuoteWhatsAppMessage(
  detail: Pick<WhatsAppConversationDetail, "canReply" | "state" | "replyUntil" | "messages"> | null,
  message: Pick<WhatsAppMessageItem, "messageId" | "kind" | "direction" | "delivery">,
  nowMs = Date.now(),
): boolean {
  if (!detail || resolveWhatsAppReplyBlockReason(detail, nowMs) !== null) return false
  if (!Number.isSafeInteger(message.messageId) || message.messageId <= 0) return false
  if (message.kind === "hidden") return false
  if (message.direction === "in") return true
  return Boolean(message.delivery && CONFIRMED_QUOTABLE_OUTGOING.has(message.delivery))
}

export function buildWhatsAppQuoteTarget(
  message: Pick<WhatsAppMessageItem, "messageId" | "direction" | "kind" | "body">,
  locale: AppLocale,
): WhatsAppQuoteTarget {
  const rawLabel =
    message.kind === "text"
      ? message.body.trim().slice(0, 120)
      : formatWhatsAppPreviewLine({ kind: message.kind, preview: message.body }, locale)
  return {
    messageId: message.messageId,
    direction: message.direction,
    label: rawLabel,
  }
}

export function validateWhatsAppReplyText(
  rawText: string,
): { valid: true; trimmed: string } | { valid: false; reason: "empty" | "too_long" } {
  const trimmed = rawText.trim()
  if (!trimmed) return { valid: false, reason: "empty" }
  if (trimmed.length > WHATSAPP_MAX_REPLY_LENGTH) {
    return { valid: false, reason: "too_long" }
  }
  return { valid: true, trimmed }
}

export function formatWhatsAppReplyWindowRemaining(
  replyUntilMs: number,
  locale: AppLocale,
  nowMs = Date.now(),
): string {
  const ar = locale === "ar"
  const diffMs = replyUntilMs - nowMs
  if (!Number.isFinite(diffMs) || diffMs <= 0) {
    return ar ? "انتهت نافذة الرد" : "Reply window expired"
  }
  const totalMinutes = Math.max(1, Math.ceil(diffMs / 60_000))
  const hours = Math.floor(totalMinutes / 60)
  const mins = totalMinutes % 60
  if (hours >= 1) {
    return ar
      ? `نافذة الرد: ${hours} س${mins > 0 ? ` ${mins} د` : ""}`
      : `Reply window: ${hours}h${mins > 0 ? ` ${mins}m` : ""} left`
  }
  return ar ? `نافذة الرد: ${mins} دقيقة` : `Reply window: ${mins}m left`
}

export function getWhatsAppReplyStatusLabel(
  code: WhatsAppReplyBlockReason | WhatsAppReplyOutcomeCode | string,
  locale: AppLocale,
): string {
  const ar = locale === "ar"
  switch (code) {
    case "queued":
      return ar
        ? "توجد رسالة قيد الإرسال — انتظر التأكيد قبل إرسال رد جديد."
        : "A previous message is still sending — wait for confirmation."
    case "accepted":
      return ar ? "تم قبول الرسالة في Meta." : "Accepted by Meta."
    case "failed":
      return ar ? "فشل الإرسال. راجع الحالة قبل المحاولة مجددًا." : "Send failed. Check status before retrying."
    case "unknown":
      return ar
        ? "الإرسال غير مؤكد. راجع الحالة قبل الرد مجددًا (لا يتم إعادة الإرسال تلقائيًا)."
        : "Delivery uncertain. Check status before replying again (no automatic retry)."
    case "stale":
      return ar
        ? "المحادثة اتغيّرت أو انتهت مهلة الرد. راجعها أولًا."
        : "Conversation changed or reply window expired. Review before sending."
    case "unavailable":
      return ar ? "الإرسال غير متاح حاليًا." : "Sending unavailable right now."
    case "closed":
      return ar ? "المحادثة مغلقة — لا يمكن إرسال رد." : "Conversation closed — replies disabled."
    case "expired":
      return ar
        ? "انتهت مهلة الرد (24 ساعة). انتظر رسالة جديدة من العميل."
        : "24-hour reply window closed. Wait for a new customer message."
    case "denied":
      return ar ? "ليس لديك صلاحية الرد على هذه المحادثة." : "You cannot reply to this conversation."
    default:
      return ar ? "تعذر تأكيد حالة الإرسال." : "Could not confirm send outcome."
  }
}

export interface WhatsAppReplySendParams {
  conversationId: string
  text: string
  key: string
  lastMessageId: number
  quoteMessageId?: number
}

export interface WhatsAppReplySubmissionResult {
  outcome: WhatsAppReplyOutcomeCode
  key: string
  shouldClearDraft: boolean
  shouldClearQuote: boolean
  autoRetried: false
}

/**
 * Single-flight WhatsApp text reply controller (`MOB-046`):
 * - Enforces client-side `canReply` / `replyUntil` / `state` / pending-send checks BEFORE calling transport.
 * - Prevents double-tap duplicate sends via an in-flight lock.
 * - Strictly NEVER auto-retries when the transport throws or returns an ambiguous/uncertain outcome (`unknown`)!
 */
export class WhatsAppReplyController {
  private inflight = false
  private readonly transport: (
    params: WhatsAppReplySendParams,
  ) => Promise<{ result?: string }>

  constructor(
    transport: (params: WhatsAppReplySendParams) => Promise<{ result?: string }>,
  ) {
    this.transport = transport
  }

  isBusy(): boolean {
    return this.inflight
  }

  async submit(params: {
    detail: Pick<WhatsAppConversationDetail, "id" | "canReply" | "state" | "replyUntil" | "messages">
    text: string
    quote?: WhatsAppQuoteTarget | null
    nowMs?: number
    keyOverride?: string
  }): Promise<WhatsAppReplySubmissionResult | { blocked: WhatsAppReplyBlockReason } | { invalid: "empty" | "too_long" | "busy" }> {
    if (this.inflight) return { invalid: "busy" }

    const blockReason = resolveWhatsAppReplyBlockReason(params.detail, params.nowMs)
    if (blockReason) return { blocked: blockReason }

    const validated = validateWhatsAppReplyText(params.text)
    if (!validated.valid) return { invalid: validated.reason }

    const latestMessageId = params.detail.messages[0]?.messageId ?? 0
    if (latestMessageId <= 0) return { blocked: "expired" }

    const key = params.keyOverride && isValidWhatsAppReplyUuid(params.keyOverride)
      ? params.keyOverride
      : generateWhatsAppReplyUuid()

    this.inflight = true
    let outcome: WhatsAppReplyOutcomeCode = "unknown"
    try {
      const response = await this.transport({
        conversationId: params.detail.id,
        text: validated.trimmed,
        key,
        lastMessageId: latestMessageId,
        quoteMessageId: params.quote?.messageId,
      })
      const r = response?.result
      if (
        r === "accepted" ||
        r === "stale" ||
        r === "failed" ||
        r === "unavailable" ||
        r === "denied" ||
        r === "unknown"
      ) {
        outcome = r
      } else {
        outcome = "unknown"
      }
    } catch (err) {
      // Strictly classify 403/404 as denied; ANY network/timeout/5xx remains `unknown` with ZERO auto-retry!
      const status =
        err && typeof err === "object" && "httpStatus" in err
          ? Number((err as { httpStatus?: unknown }).httpStatus)
          : 0
      outcome = status === 403 || status === 404 ? "denied" : "unknown"
    } finally {
      this.inflight = false
    }

    // Matching ReplyBox.tsx: clear draft & quote on `accepted` OR `unknown` so user cannot accidentally double-send!
    const clearComposer = outcome === "accepted" || outcome === "unknown"
    return {
      outcome,
      key,
      shouldClearDraft: clearComposer,
      shouldClearQuote: clearComposer,
      autoRetried: false,
    }
  }
}

// ── MOB-050: Separate Correction, Hide-For-Me Only & Quick Cursor Emojis ──

export const WHATSAPP_QUICK_EMOJIS = ["✅", "🚢", "📦", "📄", "🌹"] as const
export type WhatsAppQuickEmoji = (typeof WHATSAPP_QUICK_EMOJIS)[number]

export type WhatsAppActionPreviewSim =
  | "normal"
  | "correction"
  | "hide_confirm"
  | "emoji_open"
  | "hidden_msg"

export interface WhatsAppCorrectionTarget {
  messageId: number
  originalBody: string
  previewLabel: string
}

export function getWhatsAppCorrectionPrefix(locale: AppLocale): string {
  return locale === "ar" ? "تصحيح: " : "Correction: "
}

export function getWhatsAppCorrectionMaxInputLength(locale: AppLocale): number {
  return WHATSAPP_MAX_REPLY_LENGTH - getWhatsAppCorrectionPrefix(locale).length
}

/**
 * Mirrors `WhatsAppInbox.tsx` line 247:
 * Only confirmed outgoing TEXT messages (`accepted`, `sent`, `delivered`, `read`) within an
 * active reply window can have a separate linked correction sent for them.
 */
export function canCorrectWhatsAppMessage(
  detail: Pick<WhatsAppConversationDetail, "canReply" | "state" | "replyUntil" | "messages"> | null,
  message: Pick<WhatsAppMessageItem, "messageId" | "direction" | "kind" | "delivery">,
  nowMs = Date.now(),
): boolean {
  if (!detail || resolveWhatsAppReplyBlockReason(detail, nowMs) !== null) return false
  if (!Number.isSafeInteger(message.messageId) || message.messageId <= 0) return false
  if (message.direction !== "out" || message.kind !== "text") return false
  return Boolean(message.delivery && CONFIRMED_QUOTABLE_OUTGOING.has(message.delivery))
}

export function buildWhatsAppCorrectionTarget(
  message: Pick<WhatsAppMessageItem, "messageId" | "body">,
): WhatsAppCorrectionTarget {
  const original = message.body.trim()
  return {
    messageId: message.messageId,
    originalBody: original,
    previewLabel: original.slice(0, 120),
  }
}

/**
 * Builds the exact separate correction text payload (`تصحيح: ...` / `Correction: ...`)
 * linked via `x-quote-id` to the original message — NEVER alters the original message!
 */
export function buildWhatsAppCorrectionPayload(
  revisedBody: string,
  locale: AppLocale,
): { valid: true; fullText: string } | { valid: false; reason: "empty" | "too_long" } {
  const trimmed = revisedBody.trim()
  if (!trimmed) return { valid: false, reason: "empty" }
  const fullText = `${getWhatsAppCorrectionPrefix(locale)}${trimmed}`
  if (fullText.length > WHATSAPP_MAX_REPLY_LENGTH) {
    return { valid: false, reason: "too_long" }
  }
  return { valid: true, fullText }
}

/**
 * Honest disclosure notices (`MOB-050 AC`): NEVER promise editing or deleting for everyone!
 */
export function getWhatsAppCorrectionDisclosure(locale: AppLocale): string {
  return locale === "ar"
    ? "سيصل التصحيح كرسالة جديدة مرتبطة بالأصل، وسيظل الأصل عند العميل وفي سجل التدقيق."
    : "This sends a separate correction linked to the original. The original remains with the customer and in the audit log."
}

export function getWhatsAppHideForMeDisclosure(locale: AppLocale): string {
  return locale === "ar"
    ? "سيتم إخفاء هذه الرسالة من عرضك فقط. تظل الرسالة الأصلية عند العميل وبقية الفريق وفي سجل التدقيق."
    : "This hides the message from your view only. The original remains with the customer, your team, and the audit log."
}

export function canHideWhatsAppMessageForMe(
  message: Pick<WhatsAppMessageItem, "messageId" | "kind">,
): boolean {
  return Number.isSafeInteger(message.messageId) && message.messageId > 0 && message.kind !== "hidden"
}

/**
 * Applies per-actor hide locally (`kind: "hidden", body: ""`) mirroring `WhatsAppInbox.tsx` line 144.
 * Strictly affects only the current staff member's local view; server audit records `hide:{actor}:{mid}`.
 */
export function applyHiddenWhatsAppMessageForMe(
  detail: WhatsAppConversationDetail | null,
  messageId: number,
): WhatsAppConversationDetail | null {
  if (!detail) return null
  return {
    ...detail,
    messages: detail.messages.map((m) =>
      m.messageId === messageId ? { ...m, kind: "hidden", body: "" } : m,
    ),
  }
}

/**
 * Inserts one of the quick WhatsApp emojis (`✅`, `🚢`, `📦`, `📄`, `🌹`) at the exact cursor
 * selection `[start, end]`, respecting `maxLength`, and advances cursor directly past the symbol.
 */
export function insertWhatsAppEmojiAtSelection(params: {
  text: string
  symbol: string
  selectionStart: number
  selectionEnd: number
  maxLength?: number
}): {
  inserted: boolean
  text: string
  nextSelection: { start: number; end: number }
} {
  const maxLen = params.maxLength ?? WHATSAPP_MAX_REPLY_LENGTH
  const len = params.text.length
  const start = Math.max(0, Math.min(len, Math.floor(params.selectionStart)))
  const end = Math.max(start, Math.min(len, Math.floor(params.selectionEnd)))
  const next = params.text.slice(0, start) + params.symbol + params.text.slice(end)
  if (next.length > maxLen) {
    return {
      inserted: false,
      text: params.text,
      nextSelection: { start, end },
    }
  }
  const cursor = start + params.symbol.length
  return {
    inserted: true,
    text: next,
    nextSelection: { start: cursor, end: cursor },
  }
}

// ── MOB-047: Delivery Marks, Confirmed Status Rules, English Diagnostics & Secret Redaction ──

export type WhatsAppDeliveryState =
  | "queued"
  | "accepted"
  | "sent"
  | "delivered"
  | "read"
  | "failed"
  | "unknown"

export type WhatsAppDeliveryMarkIcon =
  | "clock"
  | "check"
  | "check-check"
  | "alert-circle"
  | "alert-triangle"

export interface WhatsAppDeliveryMarkMeta {
  state: WhatsAppDeliveryState
  icon: WhatsAppDeliveryMarkIcon
  color: string
  label: string
  /** Strictly true ONLY for confirmed `delivered` or `read` (Meta `accepted` alone NEVER proves delivery!). */
  provesDelivery: boolean
}

export interface WhatsAppDiagnosticTimelineItem {
  state: WhatsAppDeliveryState
  stageLabelEn: string
  at: number
  isoTimestamp: string
  safeCode: string | null
}

export interface WhatsAppDeliveryDiagnostics {
  state: WhatsAppDeliveryState
  title: "Message details"
  summary: string
  provesDelivery: boolean
  hasMetaAcceptance: boolean
  faultCode: string | null
  advisory: string | null
  timeline: WhatsAppDiagnosticTimelineItem[]
  plainTextReport: string
}

const VALID_DELIVERY_STATES = new Set<WhatsAppDeliveryState>([
  "queued",
  "accepted",
  "sent",
  "delivered",
  "read",
  "failed",
  "unknown",
])

const DELIVERY_STAGE_LABELS_EN: Record<WhatsAppDeliveryState, string> = {
  queued: "Request queued",
  accepted: "Accepted by Meta",
  sent: "Sent by WhatsApp",
  delivered: "Delivered to recipient",
  read: "Read by recipient",
  failed: "Delivery failed",
  unknown: "Uncertain outcome",
}

const DELIVERY_SHORT_LABELS: Record<WhatsAppDeliveryState, readonly [string, string]> = {
  queued: ["جارٍ الإرسال", "Sending"],
  accepted: ["قبلت Meta الرسالة", "Accepted by Meta"],
  sent: ["تم الإرسال", "Sent"],
  delivered: ["تم التسليم", "Delivered"],
  read: ["تمت القراءة", "Read"],
  failed: ["فشل الإرسال", "Failed"],
  unknown: [
    "الإرسال غير مؤكد. راجع الحالة قبل الرد مجددًا.",
    "Delivery uncertain. Check the status before replying.",
  ],
}

const SENSITIVE_DIAGNOSTIC_PATTERN =
  /bearer\s+\S+|EAA[A-Za-z0-9_-]{8,}|eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+|(?:access_?token|api_?key|secret|password|authorization|cookie|set-cookie|x-api-key)\s*[:=]|https?:\/\/|\b(?:SELECT|INSERT|UPDATE|DELETE)\b.+\bFROM\b|\sat\s+\S+\s*\(/i

const SAFE_ERROR_CODE_PATTERN = /^[A-Z0-9][A-Z0-9_.:-]{0,47}$/i

/**
 * Strictly redacts any access token, JWT, header, URL, SQL fragment, or raw log line
 * so MOB-047 diagnostic timelines NEVER leak credentials or sensitive internal logs.
 */
export function sanitizeWhatsAppDiagnosticCode(rawCode?: string | null): string | null {
  if (typeof rawCode !== "string") return null
  const trimmed = rawCode.trim()
  if (!trimmed) return null
  if (trimmed.length > 64 || /[\r\n]/.test(trimmed) || SENSITIVE_DIAGNOSTIC_PATTERN.test(trimmed)) {
    return "[REDACTED]"
  }
  if (!SAFE_ERROR_CODE_PATTERN.test(trimmed)) {
    return "[REDACTED]"
  }
  return trimmed
}

export function normalizeWhatsAppDeliveryState(
  rawStatus?: string | null,
): WhatsAppDeliveryState {
  if (typeof rawStatus === "string" && VALID_DELIVERY_STATES.has(rawStatus as WhatsAppDeliveryState)) {
    return rawStatus as WhatsAppDeliveryState
  }
  return "unknown"
}

/**
 * Exact `v1.0` (`ReplyBox.tsx` + `whatsapp.css`) delivery icon & color mapping:
 * - `queued` / `accepted` -> gray Clock (`accepted` NEVER shows checkmarks or proves delivery!)
 * - `sent` -> gray single Check
 * - `delivered` -> gray double Check
 * - `read` -> blue double Check (`#006ac4` light / `#57c8ff` dark)
 * - `failed` -> red AlertCircle (`#b91c1c` light / `#ff9090` dark)
 * - `unknown` -> amber AlertTriangle (`#a44800` light / `#ffba71` dark)
 */
export function resolveWhatsAppDeliveryMark(
  rawStatus: string | null | undefined,
  resolvedTheme: ResolvedTheme,
  locale: AppLocale,
): WhatsAppDeliveryMarkMeta {
  const state = normalizeWhatsAppDeliveryState(rawStatus)
  const dark = resolvedTheme === "dark"
  const neutralColor = dark ? "#bec9ce" : "#58666c"

  const iconMap: Record<WhatsAppDeliveryState, WhatsAppDeliveryMarkIcon> = {
    queued: "clock",
    accepted: "clock",
    sent: "check",
    delivered: "check-check",
    read: "check-check",
    failed: "alert-circle",
    unknown: "alert-triangle",
  }

  const colorMap: Record<WhatsAppDeliveryState, string> = {
    queued: neutralColor,
    accepted: neutralColor,
    sent: neutralColor,
    delivered: neutralColor,
    read: dark ? "#57c8ff" : "#006ac4",
    failed: dark ? "#ff9090" : "#b91c1c",
    unknown: dark ? "#ffba71" : "#a44800",
  }

  return {
    state,
    icon: iconMap[state],
    color: colorMap[state],
    label: DELIVERY_SHORT_LABELS[state][locale === "ar" ? 0 : 1],
    provesDelivery: state === "delivered" || state === "read",
  }
}

/**
 * Builds the strictly English (`lang="en"`, `dir="ltr"`) diagnostic timeline & copyable report
 * matching `ReplyBox.tsx` lines 28-36, with mandatory redaction of any sensitive token/log strings.
 */
export function buildWhatsAppDeliveryDiagnostics(
  message: Pick<WhatsAppMessageItem, "delivery" | "events" | "sentAt">,
): WhatsAppDeliveryDiagnostics {
  const state = normalizeWhatsAppDeliveryState(message.delivery)
  const rawEvents = Array.isArray(message.events) ? message.events : []

  const timeline: WhatsAppDiagnosticTimelineItem[] = [...rawEvents]
    .filter((e) => e && typeof e.at === "number" && Number.isFinite(e.at))
    .sort((a, b) => a.at - b.at)
    .map((e) => {
      const normalizedState = normalizeWhatsAppDeliveryState(e.state)
      const safeCode = sanitizeWhatsAppDiagnosticCode(e.code)
      return {
        state: normalizedState,
        stageLabelEn: DELIVERY_STAGE_LABELS_EN[normalizedState],
        at: e.at,
        isoTimestamp: new Date(e.at).toISOString(),
        safeCode,
      }
    })

  const faultCode = timeline.find((item) => item.safeCode)?.safeCode ?? null
  const hasMetaAcceptance = timeline.some((e) =>
    e.state === "accepted" || e.state === "sent" || e.state === "delivered" || e.state === "read",
  )

  let summary: string
  if (state === "failed") {
    if (hasMetaAcceptance) {
      summary = "Meta accepted the message, then reported delivery failure."
    } else if (faultCode?.startsWith("UPLOAD:")) {
      summary = "Meta rejected the media upload. Message not submitted."
    } else if (faultCode?.startsWith("SEND:")) {
      summary = "Meta rejected the send request."
    } else if (faultCode === "MEDIA_PREPARATION_FAILED") {
      summary = "Media preparation failed before message submission."
    } else {
      summary = "Delivery failed. Check the provider status."
    }
  } else if (state === "unknown") {
    summary = "No confirmed outcome. Check before retrying."
  } else if (state === "queued") {
    summary = "Queued locally. Waiting for confirmation."
  } else if (state === "accepted") {
    summary = "Accepted by Meta. Waiting for delivery confirmation."
  } else {
    summary = DELIVERY_SHORT_LABELS[state][1]
  }

  const advisory =
    faultCode || state === "failed" || state === "unknown"
      ? "Check the code in Meta diagnostics. Avoid duplicate sends."
      : null

  const lines = [
    "Message details",
    summary,
    ...timeline.map(
      (item) =>
        `${item.isoTimestamp}  ${item.state}${item.safeCode ? `  Code: ${item.safeCode}` : ""}`,
    ),
    ...(timeline.length === 0
      ? [`${new Date(message.sentAt || 0).toISOString()}  ${state}  (no provider receipt yet)`]
      : []),
    ...(advisory ? [advisory] : []),
  ]

  return {
    state,
    title: "Message details",
    summary,
    provesDelivery: state === "delivered" || state === "read",
    hasMetaAcceptance: hasMetaAcceptance || state === "accepted",
    faultCode,
    advisory,
    timeline,
    plainTextReport: lines.join("\n"),
  }
}
