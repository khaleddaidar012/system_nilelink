/**
 * MOB-051 — Employee Mailbox Core (Connect/Disconnect, Folder Deduplication & Grouping,
 * Threaded Conversation View & Single Message View).
 *
 * Pure TypeScript domain module (zero React Native dependency -> fast deterministic tests):
 * - Matches website `v1.0` (`lib/mailbox/handler.ts`, `MailboxPanel.tsx`, `thread-utils.ts`) verbatim:
 *   - Own work mailbox ONLY (`@nilelinklogistics.com`); never accepts a cross-employee selector.
 *   - When `Sent Items` exists alongside duplicate `Sent`: hides the duplicate `Sent` folder tab
 *     while keeping ALL messages from hidden `Sent` seamlessly merged and accessible!
 *   - Groups `Deleted Items` and `Trash` under ONE single Trash icon with an explicit source
 *     switcher (`Primary` / `Other deleted messages`) — NEVER moves or deletes messages!
 *   - Supports both Threaded (`chat`) and Single (`single`) views with subject normalization,
 *     INBOX + Sent conversation merging, quoted reply stripping, and accurate unread counting.
 */

import type { AppLocale } from "../i18n/translations"
import { enforceLatinNumerals } from "../theme/formatting"

export const MAILBOX_COMPANY_DOMAIN = "nilelinklogistics.com"
export const MAILBOX_WEBMAIL_URL =
  "https://webmail.nilelinklogistics.com/Mondo/lang/sys/login.aspx"
export const MAILBOX_POLL_INTERVAL_MS = 60_000

export type MailboxViewMode = "chat" | "single"

export type MailboxPreviewSim =
  | "connected"
  | "disconnected"
  | "needs_setup"
  | "empty"
  | "unauthorized"

export interface MailboxPersonalDetails {
  name: string
  title: string
  phone: string
  email?: string
  chatQuery?: string
}

export interface MailboxStatusSnapshot {
  available: boolean
  connected: boolean
  email: string | null
  employeeName: string | null
  canPrepareQuotation?: boolean
  unread: number
  needsServerSetup: boolean
  personal?: MailboxPersonalDetails
}

export interface MailAddress {
  name: string
  address: string
}

export interface MailSummary {
  uid: number
  subject: string
  from: MailAddress[]
  to: MailAddress[]
  date: string | null
  seen: boolean
  size: number
}

export interface MailAttachmentMeta {
  index: number
  name: string
  size: number
  contentType: string
}

export interface MailMessage extends MailSummary {
  cc?: MailAddress[]
  text: string
  html?: string
  replyTo: MailAddress[]
  attachments: MailAttachmentMeta[]
}

export interface MailFolder {
  path: string
  name: string
  specialUse: string | null
}

export interface MailListing {
  messages: MailSummary[]
  folders: MailFolder[]
  folder: string
  uidValidity: string
  hasMore: boolean
  unread: number
}

export interface IndexedMailSummary extends MailSummary {
  folder: string
  uidValidity: string
  outgoing: boolean
}

export interface ThreadMessage extends MailMessage {
  folder: string
  uidValidity: string
  outgoing: boolean
}

export interface MailThread {
  key: string
  subject: string
  counterpart: string
  counterpartEmail: string
  latestDate: string | null
  unreadCount: number
  messages: IndexedMailSummary[]
}

export type MailFolderIconKey =
  | "inbox"
  | "send"
  | "file-text"
  | "shield-alert"
  | "trash-2"
  | "mail"

export interface VisibleMailboxFoldersPlan {
  /** Deduplicated folder tabs shown in the toolbar (no duplicate `Sent`, no separate `Trash`). */
  visibleFolders: MailFolder[]
  /** Primary `Sent Items` folder if present. */
  sentItemsFolder: MailFolder | null
  /** Hidden duplicate `Sent` folder(s) whose messages remain merged & accessible under `Sent Items`. */
  hiddenDuplicateSentFolders: MailFolder[]
  /** Grouped Deleted Items + Trash pair under ONE Trash icon, if both exist with distinct paths. */
  groupedDeleted: { primary: MailFolder; secondary: MailFolder } | null
}

export function isSentMailFolder(
  folder: Pick<MailFolder, "path" | "name" | "specialUse">,
): boolean {
  const path = folder.path.trim().toLowerCase()
  const name = folder.name.trim().toLowerCase()
  const special = (folder.specialUse || "").trim().toLowerCase()
  const combined = `${path} ${name} ${special}`
  return (
    special.includes("\\sent") ||
    /sent items/.test(combined) ||
    /(^|[\\/ ])sent([\\/ ]|$)/.test(combined)
  )
}

/**
 * Exact `MOB-051` folder deduplication & grouping plan matching `MailboxPanel.tsx` lines 450-453 & 505-516:
 * - When `Sent Items` exists alongside duplicate `Sent`: hides the duplicate `Sent` tab while
 *   returning `hiddenDuplicateSentFolders` so its messages stay merged & readable under `Sent Items`.
 * - When BOTH `Deleted Items` and `Trash` exist (distinct paths): hides the duplicate `Trash` tab
 *   and groups them under ONE Trash icon with source switcher (`Primary` vs `Other deleted messages`).
 * - Strictly read-only presentation — NEVER moves or deletes messages on the mail server!
 */
export function resolveVisibleMailboxFolders(
  rawFolders: readonly MailFolder[],
): VisibleMailboxFoldersPlan {
  const folders =
    rawFolders.length > 0
      ? [...rawFolders]
      : [{ path: "INBOX", name: "INBOX", specialUse: "\\Inbox" }]

  const sentItemsFolder =
    folders.find((f) => /^sent items$/i.test(f.name.trim())) ?? null
  const hiddenDuplicateSentFolders = sentItemsFolder
    ? folders.filter(
        (f) => /^sent$/i.test(f.name.trim()) && f.path !== sentItemsFolder.path,
      )
    : []
  const hiddenSentPaths = new Set(hiddenDuplicateSentFolders.map((f) => f.path))

  const deleted =
    folders.find((f) => /^deleted items$/i.test(f.name.trim())) ?? null
  const trash = folders.find((f) => /^trash$/i.test(f.name.trim())) ?? null
  const groupedDeleted =
    deleted && trash && deleted.path !== trash.path
      ? { primary: deleted, secondary: trash }
      : null

  const visibleFolders = folders.filter((f) => {
    if (groupedDeleted && f.path === groupedDeleted.secondary.path) return false
    if (hiddenSentPaths.has(f.path)) return false
    return true
  })

  return {
    visibleFolders,
    sentItemsFolder,
    hiddenDuplicateSentFolders,
    groupedDeleted,
  }
}

export function isViewingGroupedDeletedFolder(
  plan: VisibleMailboxFoldersPlan,
  activeFolderPath: string,
): boolean {
  if (!plan.groupedDeleted) return false
  return (
    activeFolderPath === plan.groupedDeleted.primary.path ||
    activeFolderPath === plan.groupedDeleted.secondary.path
  )
}

export function getMailboxFolderPresentation(
  folder: Pick<MailFolder, "path" | "name" | "specialUse">,
  locale: AppLocale,
): { label: string; icon: MailFolderIconKey } {
  const ar = locale === "ar"
  const path = folder.path.trim().toLowerCase()
  const name = folder.name.trim().toLowerCase()
  const special = (folder.specialUse || "").trim().toLowerCase()
  const text = `${path} ${name} ${special}`

  if (path === "inbox" || name === "inbox" || special.includes("\\inbox")) {
    return { label: ar ? "الوارد" : "Inbox", icon: "inbox" }
  }
  if (/sent items/.test(text)) {
    return { label: ar ? "عناصر المرسل" : "Sent Items", icon: "send" }
  }
  if (special.includes("\\sent") || /(^|[\\/ ])sent([\\/ ]|$)/.test(text)) {
    return { label: ar ? "المرسل" : "Sent", icon: "send" }
  }
  if (special.includes("\\drafts") || /draft/.test(text)) {
    return { label: ar ? "المسودات" : "Drafts", icon: "file-text" }
  }
  if (special.includes("\\junk") || /junk|spam|bulk/.test(text)) {
    return { label: ar ? "البريد المزعج" : "Junk E-mail", icon: "shield-alert" }
  }
  if (/deleted items|deleted/.test(text)) {
    return { label: ar ? "العناصر المحذوفة" : "Deleted Items", icon: "trash-2" }
  }
  if (special.includes("\\trash") || /(^|[\\/ ])trash([\\/ ]|$)/.test(text)) {
    return { label: ar ? "المهملات" : "Trash", icon: "trash-2" }
  }
  return { label: folder.name, icon: "mail" }
}

/**
 * Merges a primary folder listing with companion hidden duplicate Sent listings
 * (deduplicated by `folder:uid`, sorted newest-first) so hiding the duplicate `Sent` tab
 * NEVER makes its messages unreachable!
 */
export function mergeMailboxListingsForFolder(
  primary: MailListing,
  companionListings: readonly MailListing[],
  ownEmail: string | null | undefined,
): IndexedMailSummary[] {
  const seen = new Set<string>()
  const merged: IndexedMailSummary[] = []
  const primaryMeta = primary.folders.find((f) => f.path === primary.folder) ?? {
    path: primary.folder,
    name: primary.folder,
    specialUse: null,
  }
  const primaryIsSent = isSentMailFolder(primaryMeta)

  for (const m of primary.messages) {
    const key = `${primary.folder}:${m.uid}`
    if (seen.has(key)) continue
    seen.add(key)
    merged.push({
      ...m,
      folder: primary.folder,
      uidValidity: primary.uidValidity,
      outgoing: isOutgoingMailAddress(m, ownEmail, primaryIsSent),
    })
  }

  for (const comp of companionListings) {
    const compMeta = primary.folders.find((f) => f.path === comp.folder) ?? {
      path: comp.folder,
      name: comp.folder,
      specialUse: null,
    }
    const compIsSent = isSentMailFolder(compMeta)
    for (const m of comp.messages) {
      const key = `${comp.folder}:${m.uid}`
      if (seen.has(key)) continue
      seen.add(key)
      merged.push({
        ...m,
        folder: comp.folder,
        uidValidity: comp.uidValidity,
        outgoing: isOutgoingMailAddress(m, ownEmail, compIsSent),
      })
    }
  }

  merged.sort((a, b) => {
    const ta = a.date ? Date.parse(a.date) : 0
    const tb = b.date ? Date.parse(b.date) : 0
    return tb - ta
  })
  return merged
}

export function normalizeMailSubject(subject: string): string {
  return (subject || "")
    .replace(/^(\s*(re|fwd|fw|aw|sv|رد|إعادة\s*توجيه)\s*[:：]\s*)+/i, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase()
}

export function isOutgoingMailAddress(
  msg: Pick<MailSummary, "from">,
  ownEmail: string | null | undefined,
  folderIsSent: boolean,
): boolean {
  if (folderIsSent) return true
  const me = (ownEmail || "").trim().toLowerCase()
  if (!me) return false
  return msg.from.some((a) => (a.address || "").trim().toLowerCase() === me)
}

function counterpartOf(
  msg: MailSummary,
  ownEmail: string | null | undefined,
  outgoing: boolean,
): { label: string; email: string } {
  const me = (ownEmail || "").trim().toLowerCase()
  const list = outgoing ? msg.to : msg.from
  const primary =
    list.find((a) => (a.address || "").trim().toLowerCase() !== me) ||
    list[0] ||
    msg.from[0] ||
    msg.to[0]
  const email = (primary?.address || "").trim().toLowerCase()
  const label = (primary?.name || "").trim() || email || "Unknown"
  return { label, email }
}

/**
 * Exact `v1.0` conversation thread grouper (`components/admin/mailbox/thread-utils.ts`).
 */
export function buildMailThreads(
  items: readonly IndexedMailSummary[],
  ownEmail: string | null | undefined,
): MailThread[] {
  const seenKey = new Set<string>()
  const unique: IndexedMailSummary[] = []
  for (const item of items) {
    const dedupKey = `${item.folder}:${item.uid}`
    if (seenKey.has(dedupKey)) continue
    seenKey.add(dedupKey)
    unique.push(item)
  }

  const groups = new Map<string, IndexedMailSummary[]>()
  for (const item of unique) {
    const normSubj = normalizeMailSubject(item.subject)
    const cp = counterpartOf(item, ownEmail, item.outgoing)
    const groupKey = normSubj
      ? `subj:${normSubj}::${cp.email || "any"}`
      : `uid:${item.folder}:${item.uid}`
    const arr = groups.get(groupKey)
    if (arr) arr.push(item)
    else groups.set(groupKey, [item])
  }

  const threads: MailThread[] = []
  for (const [key, list] of groups.entries()) {
    list.sort((a, b) => {
      const ta = a.date ? Date.parse(a.date) : 0
      const tb = b.date ? Date.parse(b.date) : 0
      return ta - tb
    })
    const latest = list[list.length - 1]!
    const firstNonEmptySubject =
      list.find((m) => (m.subject || "").trim())?.subject || latest.subject || ""
    const incomingLatest = [...list].reverse().find((m) => !m.outgoing) || latest
    const cp = counterpartOf(incomingLatest, ownEmail, incomingLatest.outgoing)
    threads.push({
      key,
      subject:
        firstNonEmptySubject
          .replace(/^(\s*(re|fwd|fw)\s*[:：]\s*)+/i, "")
          .trim() || firstNonEmptySubject,
      counterpart: cp.label,
      counterpartEmail: cp.email,
      latestDate: latest.date,
      unreadCount: list.filter((m) => !m.seen && !m.outgoing).length,
      messages: list,
    })
  }

  threads.sort((a, b) => {
    const ta = a.latestDate ? Date.parse(a.latestDate) : 0
    const tb = b.latestDate ? Date.parse(b.latestDate) : 0
    return tb - ta
  })
  return threads
}

export function stripQuotedEmailReply(text: string): { main: string; quoted: string } {
  const normalized = (text || "").replace(/\r\n/g, "\n").trim()
  if (!normalized) return { main: "", quoted: "" }
  const patterns = [
    /\nOn\s.+wrote:\s*\n/i,
    /\nفي\s.+كتب.+\n/i,
    /\n-{2,}\s*Original Message\s*-{2,}\n/i,
    /\nFrom:\s.+\n(?:Sent|Date):\s/i,
    /\nمن:\s.+\n(?:التاريخ|تاريخ):\s/i,
  ]
  let cutIndex = -1
  for (const regex of patterns) {
    const match = regex.exec(normalized)
    if (match && (cutIndex === -1 || match.index < cutIndex)) {
      cutIndex = match.index
    }
  }
  if (cutIndex > 0) {
    return {
      main: normalized.slice(0, cutIndex).trim(),
      quoted: normalized.slice(cutIndex).trim(),
    }
  }
  return { main: normalized, quoted: "" }
}

/**
 * Validates and normalizes employee work email (`username` -> `username@nilelinklogistics.com`),
 * enforcing `@nilelinklogistics.com` strictly matching `lib/mailbox/handler.ts` line 73.
 */
export function normalizeMailboxConnectEmail(
  rawInput: string,
): { valid: true; email: string } | { valid: false; code: "INVALID_REQUEST" | "DOMAIN_NOT_ALLOWED" } {
  const trimmed = rawInput.trim().toLowerCase()
  if (!trimmed || /[\r\n\s]/.test(trimmed)) {
    return { valid: false, code: "INVALID_REQUEST" }
  }
  const full = trimmed.includes("@")
    ? trimmed
    : `${trimmed}@${MAILBOX_COMPANY_DOMAIN}`
  const parts = full.split("@")
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { valid: false, code: "INVALID_REQUEST" }
  }
  if (parts[1] !== MAILBOX_COMPANY_DOMAIN) {
    return { valid: false, code: "DOMAIN_NOT_ALLOWED" }
  }
  if (full.length > 254 || !/^[a-z0-9._%+-]+$/.test(parts[0])) {
    return { valid: false, code: "INVALID_REQUEST" }
  }
  return { valid: true, email: full }
}

export function getMailboxErrorMessage(code: string, locale: AppLocale): string {
  const ar = locale === "ar"
  const values: Record<string, readonly [string, string]> = {
    MAILBOX_NOT_CONFIGURED: [
      "موصل البريد لم يُربط بالسيرفر بعد. تواصل مع مسؤول النظام.",
      "The mail connector is not configured yet. Contact your administrator.",
    ],
    MAIL_SERVER_UNAVAILABLE: [
      "تعذر الاتصال بصندوق البريد. راجع بيانات الدخول واتصال السيرفر.",
      "Could not connect to the mailbox. Check the credentials and server connection.",
    ],
    SEND_OUTCOME_UNKNOWN: [
      "تعذر تأكيد نتيجة الإرسال. راجع صندوق المرسل قبل إعادة الإرسال؛ لن نكرر الإرسال تلقائيًا.",
      "The sending result is uncertain. Check Sent before resending; this message will not auto-resend.",
    ],
    MAILBOX_CHANGED: [
      "تغيّر صندوق البريد. حدّث قائمة الرسائل ثم افتح الرسالة من جديد.",
      "The mailbox changed. Refresh the list and reopen the message.",
    ],
    MESSAGE_TOO_LARGE: [
      "هذه الرسالة أكبر من حد العرض (8 ميجابايت). افتحها من الويب ميل.",
      "This message exceeds the 8 MB display limit. Open it in webmail.",
    ],
    MESSAGE_NOT_FOUND: [
      "الرسالة لم تعد موجودة. حدّث القائمة.",
      "This message is no longer available. Refresh the list.",
    ],
    ACCOUNT_CHANGED: [
      "تغيّرت إعدادات الحساب أثناء العملية. حدّث الصفحة وحاول مجددًا.",
      "Account settings changed during the operation. Refresh and try again.",
    ],
    DOMAIN_NOT_ALLOWED: [
      "استخدم بريد الشركة المنتهي بـ @nilelinklogistics.com.",
      "Use your @nilelinklogistics.com work email.",
    ],
    RATE_LIMIT: [
      "طلبات كثيرة. انتظر قليلًا ثم حاول مجددًا.",
      "Too many requests. Please wait and try again.",
    ],
    STAFF_REQUIRED: [
      "صندوق البريد مخصص لموظفي نايل لينك لوجستكس فقط.",
      "Employee Mailbox is restricted to NileLink Logistics staff accounts.",
    ],
  }
  return (
    values[code]?.[ar ? 0 : 1] ||
    (ar
      ? "تعذر إتمام الطلب. تحقق من البيانات وحاول مجددًا."
      : "Could not complete the request. Check the details and try again.")
  )
}

export function formatMailboxDate(iso: string | null, locale: AppLocale): string {
  if (!iso) return ""
  const ms = Date.parse(iso)
  if (!Number.isFinite(ms)) return ""
  const d = new Date(ms)
  const day = String(d.getDate()).padStart(2, "0")
  const mon = String(d.getMonth() + 1).padStart(2, "0")
  const hh = String(d.getHours()).padStart(2, "0")
  const mm = String(d.getMinutes()).padStart(2, "0")
  return enforceLatinNumerals(locale === "ar" ? `${day}/${mon} · ${hh}:${mm}` : `${day}/${mon} ${hh}:${mm}`)
}

// ── Response Parsers ──────────────────────────────────────────────────────────

function parseAddressList(raw: unknown): MailAddress[] {
  if (!Array.isArray(raw)) return []
  return raw
    .filter((a): a is Record<string, unknown> => Boolean(a && typeof a === "object"))
    .map((a) => ({
      name: typeof a.name === "string" ? a.name : "",
      address: typeof a.address === "string" ? a.address : "",
    }))
    .filter((a) => a.address.length > 0 || a.name.length > 0)
}

export function parseMailboxStatusResponse(raw: unknown): MailboxStatusSnapshot {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {}
  return {
    available: Boolean(obj.available),
    connected: Boolean(obj.connected),
    email: typeof obj.email === "string" ? obj.email : null,
    employeeName: typeof obj.employeeName === "string" ? obj.employeeName : null,
    canPrepareQuotation:
      typeof obj.canPrepareQuotation === "boolean" ? obj.canPrepareQuotation : undefined,
    unread: Math.max(0, Number(obj.unread) || 0),
    needsServerSetup: Boolean(obj.needsServerSetup),
    personal:
      obj.personal && typeof obj.personal === "object"
        ? (obj.personal as MailboxPersonalDetails)
        : undefined,
  }
}

export function parseMailboxListingResponse(raw: unknown): MailListing {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {}
  const folders: MailFolder[] = Array.isArray(obj.folders)
    ? obj.folders
        .filter((f): f is Record<string, unknown> => Boolean(f && typeof f === "object"))
        .map((f) => ({
          path: typeof f.path === "string" ? f.path : "",
          name: typeof f.name === "string" ? f.name : "",
          specialUse: typeof f.specialUse === "string" ? f.specialUse : null,
        }))
        .filter((f) => f.path.length > 0)
    : [{ path: "INBOX", name: "INBOX", specialUse: "\\Inbox" }]

  const messages: MailSummary[] = Array.isArray(obj.messages)
    ? obj.messages
        .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === "object"))
        .map((m) => ({
          uid: Number(m.uid) || 0,
          subject: typeof m.subject === "string" ? m.subject : "",
          from: parseAddressList(m.from),
          to: parseAddressList(m.to),
          date: typeof m.date === "string" ? m.date : null,
          seen: Boolean(m.seen),
          size: Number(m.size) || 0,
        }))
        .filter((m) => m.uid > 0)
    : []

  return {
    messages,
    folders,
    folder: typeof obj.folder === "string" && obj.folder ? obj.folder : "INBOX",
    uidValidity: String(obj.uidValidity ?? "1"),
    hasMore: Boolean(obj.hasMore),
    unread: Math.max(0, Number(obj.unread) || 0),
  }
}

export function parseMailboxMessageResponse(raw: unknown): MailMessage | null {
  if (!raw || typeof raw !== "object") return null
  const obj = raw as Record<string, unknown>
  const uid = Number(obj.uid) || 0
  if (uid <= 0) return null
  return {
    uid,
    subject: typeof obj.subject === "string" ? obj.subject : "",
    from: parseAddressList(obj.from),
    to: parseAddressList(obj.to),
    cc: parseAddressList(obj.cc),
    replyTo: parseAddressList(obj.replyTo),
    date: typeof obj.date === "string" ? obj.date : null,
    seen: Boolean(obj.seen),
    size: Number(obj.size) || 0,
    text: typeof obj.text === "string" ? obj.text : "",
    html: typeof obj.html === "string" ? obj.html : undefined,
    attachments: Array.isArray(obj.attachments)
      ? obj.attachments
          .filter((a): a is Record<string, unknown> => Boolean(a && typeof a === "object"))
          .map((a, idx) => ({
            index: Number.isSafeInteger(Number(a.index)) ? Number(a.index) : idx,
            name: typeof a.name === "string" ? a.name : `attachment-${idx + 1}`,
            size: Number(a.size) || 0,
            contentType:
              typeof a.contentType === "string" ? a.contentType : "application/octet-stream",
          }))
      : [],
  }
}

// ── Isolated Web Preview Dataset (Covers Sent Items + Duplicate Sent + Grouped Deleted/Trash) ──

export interface IsolatedMailboxPreviewBundle {
  status: MailboxStatusSnapshot
  folders: MailFolder[]
  listingsByFolder: Record<string, MailListing>
  messagesByKey: Record<string, MailMessage>
}

export function createIsolatedWebPreviewMailboxBundle(
  sim: MailboxPreviewSim,
  locale: AppLocale,
): IsolatedMailboxPreviewBundle {
  const ar = locale === "ar"
  const ownEmail = "operations@nilelinklogistics.com"
  const employeeName = ar ? "أحمد طارق" : "Ahmed Tarek"

  const folders: MailFolder[] = [
    { path: "INBOX", name: "INBOX", specialUse: "\\Inbox" },
    { path: "Sent Items", name: "Sent Items", specialUse: "\\Sent" },
    // Duplicate Sent folder — MUST be hidden from tabs when Sent Items exists, while its messages stay accessible!
    { path: "Sent", name: "Sent", specialUse: "\\Sent" },
    { path: "Drafts", name: "Drafts", specialUse: "\\Drafts" },
    { path: "Junk E-mail", name: "Junk E-mail", specialUse: "\\Junk" },
    // Both Deleted Items & Trash exist — MUST be grouped under ONE Trash icon with source switcher!
    { path: "Deleted Items", name: "Deleted Items", specialUse: "\\Trash" },
    { path: "Trash", name: "Trash", specialUse: "\\Trash" },
  ]

  if (sim === "needs_setup") {
    return {
      status: {
        available: false,
        connected: false,
        email: null,
        employeeName,
        unread: 0,
        needsServerSetup: true,
      },
      folders,
      listingsByFolder: {},
      messagesByKey: {},
    }
  }

  if (sim === "disconnected") {
    return {
      status: {
        available: true,
        connected: false,
        email: null,
        employeeName,
        unread: 0,
        needsServerSetup: false,
      },
      folders,
      listingsByFolder: {},
      messagesByKey: {},
    }
  }

  const now = Date.now()
  const iso = (minsAgo: number) => new Date(now - minsAgo * 60_000).toISOString()

  // Crisp 24x24 white NL monogram on terracotta #b34c2a PNG data URI for instant offline logo preview
  const previewLogoPng =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABgAAAAYCAYAAADgdz34AAAAPElEQVR4nGPY7KP1n5aYYdSCEWgBMiAkjkvtqAVDyAJChg1+C2D8oW0BscGGyzKqpaLBYwG18agFI8ACAB38uVRE3r/DAAAAAElFTkSuQmCC"

  const inboxMsg1: MailMessage = {
    uid: 501,
    subject: ar
      ? "بوليصة شحن وتخليص حاوية 40 قدم — ميناء الإسكندرية"
      : "Bill of Lading & 40ft Container Clearance — Alexandria Port",
    from: [{ name: ar ? "معاذ الزناتي" : "Moaz El-Zanaty", address: "moaz@zanaty-trade.com" }],
    to: [{ name: employeeName, address: ownEmail }],
    cc: [{ name: "Docs Team", address: "docs@zanaty-trade.com" }],
    replyTo: [{ name: ar ? "معاذ الزناتي" : "Moaz El-Zanaty", address: "moaz@zanaty-trade.com" }],
    date: iso(14),
    seen: false,
    size: 48_200,
    text: ar
      ? "مرحبًا فريق نايل لينك،\nمرفق نسخة بوليصة الشحن المحدثة والفاتورة التجارية للشحنة NL-2026-0049.\nيرجى تأكيد موعد الإفراج الجمركي المبدئي.\n\nOn 31 Dec 2026, operations@nilelinklogistics.com wrote:\nتم استلام رقم ACID بنجاح وجارٍ المراجعة."
      : "Hello NileLink team,\nAttached is the revised Bill of Lading and Commercial Invoice for shipment NL-2026-0049.\nPlease confirm the expected customs release date.\n\nOn 31 Dec 2026, operations@nilelinklogistics.com wrote:\nACID reference received and under review.",
    html: ar
      ? `<div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;color:#1e1b18;line-height:1.7">
  <div style="display:flex;align-items:center;justify-content:space-between;border-bottom:2px solid #b34c2a;padding-bottom:10px;margin-bottom:12px">
    <a href="https://nilelinklogistics.com" style="display:inline-flex;align-items:center;gap:8px;text-decoration:none;color:#1e1b18;font-weight:700">
      <img src="${previewLogoPng}" alt="NileLink Logistics" width="24" height="24" style="border-radius:6px;vertical-align:middle" />
      <span>شركة الزناتي للاستيراد والتصدير</span>
    </a>
    <span style="font-size:12px;color:#6b5e54">مرجع: NL-2026-0049</span>
  </div>
  <p style="margin:0 0 10px">مرحبًا فريق <strong>نايل لينك لوجستكس</strong>،</p>
  <p style="margin:0 0 12px">مرفق نسخة بوليصة الشحن المحدثة والفاتورة التجارية للشحنة <strong>NL-2026-0049</strong>. يرجى تأكيد موعد الإفراج الجمركي المبدئي وفق الجدول التالي:</p>
  <table style="width:100%;border-collapse:collapse;font-size:13px;margin:10px 0 14px">
    <thead>
      <tr style="background:#f4ede8;color:#1e1b18">
        <th style="border:1px solid #d9ccc2;padding:7px;text-align:right">رقم الحاوية</th>
        <th style="border:1px solid #d9ccc2;padding:7px;text-align:right">الميناء</th>
        <th style="border:1px solid #d9ccc2;padding:7px;text-align:right">رقم ACID</th>
        <th style="border:1px solid #d9ccc2;padding:7px;text-align:right">الحالة</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td style="border:1px solid #e6dcd4;padding:7px;direction:ltr;text-align:right">MSKU9048214</td>
        <td style="border:1px solid #e6dcd4;padding:7px">ميناء الإسكندرية</td>
        <td style="border:1px solid #e6dcd4;padding:7px;direction:ltr;text-align:right">20260049188211</td>
        <td style="border:1px solid #e6dcd4;padding:7px;color:#15803d;font-weight:700">جاهز للمراجعة</td>
      </tr>
    </tbody>
  </table>
  <p style="margin:0 0 12px">رابط متابعة الشحنة: <a href="https://nilelinklogistics.com/ar/track">https://nilelinklogistics.com/ar/track</a></p>
  <div data-nilelink-signature="1" style="margin-top:14px;padding-top:10px;border-top:1px solid #e2d9d1;font-size:12px;color:#5a4f46">
    <strong style="color:#1e1b18">معاذ الزناتي</strong> — مدير الاستيراد<br/>
    <a href="mailto:moaz@zanaty-trade.com">moaz@zanaty-trade.com</a> · <a href="tel:+201000018549">+20 100 001 8549</a>
  </div>
</div>`
      : `<div dir="ltr" style="font-family:Arial,sans-serif;color:#1e1b18;line-height:1.65">
  <div style="display:flex;align-items:center;justify-content:space-between;border-bottom:2px solid #b34c2a;padding-bottom:10px;margin-bottom:12px">
    <a href="https://nilelinklogistics.com" style="display:inline-flex;align-items:center;gap:8px;text-decoration:none;color:#1e1b18;font-weight:700">
      <img src="${previewLogoPng}" alt="NileLink Logistics" width="24" height="24" style="border-radius:6px;vertical-align:middle" />
      <span>Zanaty Trading Co.</span>
    </a>
    <span style="font-size:12px;color:#6b5e54">Ref: NL-2026-0049</span>
  </div>
  <p style="margin:0 0 10px">Hello <strong>NileLink Logistics</strong> team,</p>
  <p style="margin:0 0 12px">Attached is the revised Bill of Lading and Commercial Invoice for shipment <strong>NL-2026-0049</strong>. Please confirm expected customs release:</p>
  <table style="width:100%;border-collapse:collapse;font-size:13px;margin:10px 0 14px">
    <thead>
      <tr style="background:#f4ede8;color:#1e1b18">
        <th style="border:1px solid #d9ccc2;padding:7px;text-align:left">Container</th>
        <th style="border:1px solid #d9ccc2;padding:7px;text-align:left">Port</th>
        <th style="border:1px solid #d9ccc2;padding:7px;text-align:left">ACID Ref</th>
        <th style="border:1px solid #d9ccc2;padding:7px;text-align:left">Status</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td style="border:1px solid #e6dcd4;padding:7px">MSKU9048214</td>
        <td style="border:1px solid #e6dcd4;padding:7px">Alexandria Port</td>
        <td style="border:1px solid #e6dcd4;padding:7px">20260049188211</td>
        <td style="border:1px solid #e6dcd4;padding:7px;color:#15803d;font-weight:700">Ready for Review</td>
      </tr>
    </tbody>
  </table>
  <p style="margin:0 0 12px">Track shipment: <a href="https://nilelinklogistics.com/en/track">https://nilelinklogistics.com/en/track</a></p>
  <div data-nilelink-signature="1" style="margin-top:14px;padding-top:10px;border-top:1px solid #e2d9d1;font-size:12px;color:#5a4f46">
    <strong style="color:#1e1b18">Moaz El-Zanaty</strong> — Import Manager<br/>
    <a href="mailto:moaz@zanaty-trade.com">moaz@zanaty-trade.com</a> · <a href="tel:+201000018549">+20 100 001 8549</a>
  </div>
</div>`,
    attachments: [
      { index: 0, name: "BL_NL20260049_Revised.pdf", size: 320_400, contentType: "application/pdf" },
    ],
  }

  const inboxMsg2: MailMessage = {
    uid: 502,
    subject: ar
      ? "طلب عرض سعر شحن جوي — شنغهاي إلى القاهرة"
      : "Air Freight Quotation Request — Shanghai to Cairo",
    from: [{ name: ar ? "هاني عبد الرحمن" : "Hany Abdelrahman", address: "hany@delta-supplies.eg" }],
    to: [{ name: employeeName, address: ownEmail }],
    replyTo: [{ name: ar ? "هاني عبد الرحمن" : "Hany Abdelrahman", address: "hany@delta-supplies.eg" }],
    date: iso(72),
    seen: false,
    size: 18_400,
    text: ar
      ? "السلام عليكم،\nنرجو إرسال عرض سعر لشحنة جوية وزنها 650 كجم من مطار بودونغ إلى مطار القاهرة الدولي.\nرابط تفاصيل الشحنة: https://nilelinklogistics.com/ar/quote"
      : "Hello,\nPlease quote 650 kg air cargo from PVG (Shanghai) to Cairo International Airport (CAI).\nReference portal: https://nilelinklogistics.com/en/quote",
    attachments: [],
  }

  const inboxMsg3: MailMessage = {
    uid: 503,
    subject: ar ? "تأكيد تحويل بنكي — كشف حساب ديسمبر" : "Bank Wire Confirmation — December Statement",
    from: [{ name: ar ? "مارينا يوسف" : "Marina Youssef", address: "finance@pharos-eng.com" }],
    to: [{ name: employeeName, address: ownEmail }],
    replyTo: [{ name: ar ? "مارينا يوسف" : "Marina Youssef", address: "finance@pharos-eng.com" }],
    date: iso(210),
    seen: true,
    size: 24_100,
    text: ar
      ? "تم تحويل مبلغ الدفعة المستحقة وإرفاق إيصال التحويل البنكي للمطابقة."
      : "Wire payment completed. Bank receipt attached for reconciliation.",
    attachments: [{ index: 0, name: "Wire_Receipt_Dec2026.pdf", size: 112_000, contentType: "application/pdf" }],
  }

  const sentItemsMsg: MailMessage = {
    uid: 701,
    subject: ar
      ? "Re: بوليصة شحن وتخليص حاوية 40 قدم — ميناء الإسكندرية"
      : "Re: Bill of Lading & 40ft Container Clearance — Alexandria Port",
    from: [{ name: employeeName, address: ownEmail }],
    to: [{ name: ar ? "معاذ الزناتي" : "Moaz El-Zanaty", address: "moaz@zanaty-trade.com" }],
    replyTo: [],
    date: iso(42),
    seen: true,
    size: 12_500,
    text: ar
      ? "تم استلام رقم ACID بنجاح وجارٍ مطابقة المستندات مع الجمارك."
      : "ACID reference received and documents are under customs review.",
    // Short 1-line HTML reply verifying AC #1: compact height with zero giant empty gap!
    html: ar
      ? `<div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;color:#1e1b18">تم استلام رقم ACID بنجاح وجارٍ مطابقة المستندات مع الجمارك.</div>`
      : `<div dir="ltr" style="font-family:Arial,sans-serif;color:#1e1b18">ACID reference received and documents are under customs review.</div>`,
    attachments: [],
  }

  // Message stored ONLY in duplicate `Sent` folder (must remain accessible under `Sent Items`!)
  const duplicateSentOnlyMsg: MailMessage = {
    uid: 901,
    subject: ar
      ? "إشعار وصول الشحنة من مجلد Sent المدمج"
      : "Arrival Notice from Merged Sent Folder",
    from: [{ name: employeeName, address: ownEmail }],
    to: [{ name: "Mediterranean Medical", address: "ops@med-equip.eg" }],
    replyTo: [],
    date: iso(140),
    seen: true,
    size: 11_200,
    text: ar
      ? "تم إرسال إشعار وصول الحاوية بنجاح (محفوظة في مجلد Sent المكرر وظاهرة داخل عناصر المرسل)."
      : "Container arrival notice sent successfully (stored in duplicate Sent and surfaced seamlessly under Sent Items).",
    attachments: [],
  }

  const deletedPrimaryMsg: MailMessage = {
    uid: 801,
    subject: ar ? "مسودة عرض سعر قديمة (Deleted Items)" : "Archived Draft Quote (Deleted Items)",
    from: [{ name: ar ? "خالد منصور" : "Khaled Mansour", address: "khaled@greennile.eg" }],
    to: [{ name: employeeName, address: ownEmail }],
    replyTo: [],
    date: iso(360),
    seen: true,
    size: 9_800,
    text: ar
      ? "رسالة محفوظة في مجلد العناصر المحذوفة الرئيسي (Deleted Items) — عرض قراءة فقط دون نقل أو حذف."
      : "Message inside primary Deleted Items folder — read-only inspection without moving or deleting.",
    attachments: [],
  }

  const trashSecondaryMsg: MailMessage = {
    uid: 851,
    subject: ar ? "إشعار قديم من المهملات الأخرى (Trash)" : "Legacy Notice from Other Deleted (Trash)",
    from: [{ name: "Carrier Alert", address: "alerts@carrier-line.test" }],
    to: [{ name: employeeName, address: ownEmail }],
    replyTo: [],
    date: iso(540),
    seen: true,
    size: 8_400,
    text: ar
      ? "رسالة محفوظة في مجلد Trash الثانوي — يمكن عرضها عبر مبدّل المصدر دون نقلها."
      : "Message inside secondary Trash folder — reachable via source switcher without moving it.",
    attachments: [],
  }

  const toSummary = (m: MailMessage): MailSummary => ({
    uid: m.uid,
    subject: m.subject,
    from: m.from,
    to: m.to,
    date: m.date,
    seen: m.seen,
    size: m.size,
  })

  const emptyMode = sim === "empty"

  const listingsByFolder: Record<string, MailListing> = {
    INBOX: {
      folder: "INBOX",
      folders,
      uidValidity: "1001",
      hasMore: false,
      unread: emptyMode ? 0 : 2,
      messages: emptyMode ? [] : [toSummary(inboxMsg1), toSummary(inboxMsg2), toSummary(inboxMsg3)],
    },
    "Sent Items": {
      folder: "Sent Items",
      folders,
      uidValidity: "1002",
      hasMore: false,
      unread: emptyMode ? 0 : 2,
      messages: emptyMode ? [] : [toSummary(sentItemsMsg)],
    },
    Sent: {
      folder: "Sent",
      folders,
      uidValidity: "1003",
      hasMore: false,
      unread: emptyMode ? 0 : 2,
      messages: emptyMode ? [] : [toSummary(duplicateSentOnlyMsg)],
    },
    Drafts: {
      folder: "Drafts",
      folders,
      uidValidity: "1004",
      hasMore: false,
      unread: emptyMode ? 0 : 2,
      messages: [],
    },
    "Junk E-mail": {
      folder: "Junk E-mail",
      folders,
      uidValidity: "1005",
      hasMore: false,
      unread: emptyMode ? 0 : 2,
      messages: [],
    },
    "Deleted Items": {
      folder: "Deleted Items",
      folders,
      uidValidity: "1006",
      hasMore: false,
      unread: emptyMode ? 0 : 2,
      messages: emptyMode ? [] : [toSummary(deletedPrimaryMsg)],
    },
    Trash: {
      folder: "Trash",
      folders,
      uidValidity: "1007",
      hasMore: false,
      unread: emptyMode ? 0 : 2,
      messages: emptyMode ? [] : [toSummary(trashSecondaryMsg)],
    },
  }

  const messagesByKey: Record<string, MailMessage> = {
    "INBOX:501": inboxMsg1,
    "INBOX:502": inboxMsg2,
    "INBOX:503": inboxMsg3,
    "Sent Items:701": sentItemsMsg,
    "Sent:901": duplicateSentOnlyMsg,
    "Deleted Items:801": deletedPrimaryMsg,
    "Trash:851": trashSecondaryMsg,
  }

  return {
    status: {
      available: true,
      connected: true,
      email: ownEmail,
      employeeName,
      canPrepareQuotation: true,
      unread: emptyMode ? 0 : 2,
      needsServerSetup: false,
      personal: {
        name: "Ahmed Tarek",
        title: "Freight & Customs Operations Lead",
        phone: "01012345678",
        email: ownEmail,
        chatQuery: "?staff=usr_staff_me&key=preview_signed_chat_token",
      },
    },
    folders,
    listingsByFolder,
    messagesByKey,
  }
}
