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
import type { StaffCapabilities } from "./teamOverviewCore"
import { isStaffRole } from "../navigation/routingCore"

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

export interface WhatsAppMessageItem {
  messageId: number
  direction: "in" | "out"
  kind: string
  body: string
  sentAt: number
  delivery: string | null
  events: WhatsAppDeliveryEvent[]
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
    return ar ? "محتوى غير مدعوم حاليًا" : "Unsupported content"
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
        messageId: 103,
        direction: row.direction ?? "in",
        kind: row.kind,
        body: row.preview,
        sentAt: row.updatedAt,
        delivery: row.delivery,
        events: [],
      },
      {
        messageId: 102,
        direction: "out",
        kind: "text",
        body: ar
          ? "أهلًا بك في نايل لينك لوجستكس، جاري مراجعة رقم الشحنة وتحديثك بالتفاصيل فورًا."
          : "Welcome to NileLink Logistics. We are checking your shipment reference and will update you shortly.",
        sentAt: row.updatedAt - 18 * 60_000,
        delivery: "read",
        events: [],
      },
      {
        messageId: 101,
        direction: "in",
        kind: "text",
        body: ar
          ? "السلام عليكم، بخصوص الشحنة رقم NL-2026-0049 بميناء الإسكندرية."
          : "Hello, following up on shipment NL-2026-0049 at Alexandria port.",
        sentAt: row.updatedAt - 35 * 60_000,
        delivery: null,
        events: [],
      },
    ],
  }
}
