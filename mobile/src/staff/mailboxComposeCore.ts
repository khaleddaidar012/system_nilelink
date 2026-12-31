/**
 * MOB-053 — Employee Mailbox Sending, Quick Reply, Full Reply, Reply All, CC,
 * Attachments (up to 5 files / 5 MiB), Recipient Deduplication/Self-Exclusion,
 * Saved IMAP Reference Selection & Stable Attempt ID Guard on Uncertain Outcomes.
 *
 * Pure TypeScript domain module (zero React Native dependency -> fast deterministic tests):
 * - Matches website `v1.0` (`replyAll.ts`, `lib/mailbox/handler.ts`, `MailboxPanel.tsx`):
 *   - `computeReplyAllRecipients`: excludes employee's own address & deduplicates `To` / `CC`.
 *   - `pickSavedReplySource`: ALWAYS picks a server-saved message (`Number(uidValidity) > 0`),
 *     NEVER an optimistic locally appended bubble (`uidValidity === "0"`), so 2+ consecutive
 *     replies stay properly threaded!
 *   - `MailboxSendAttemptGuard`: binds a stable RFC 4122 UUID `requestId` per logical attempt;
 *     locks on uncertain outcomes (`SEND_OUTCOME_UNKNOWN` / network drop / `REQUEST_CONFLICT`)
 *     so duplicate emails are NEVER auto-sent.
 *   - `buildOptimisticSentThreadMessage`: appends the accepted reply AND its rendered HTML
 *     signature immediately into the conversation stream without needing a refresh!
 */

import type { AppLocale } from "../i18n/translations"
import type { MailAddress, MailMessage, ThreadMessage } from "./mailboxCore"
import { escapeHtmlText } from "./mailboxEmailRenderCore"

export const MAILBOX_MAX_RECIPIENTS_PER_FIELD = 20
export const MAILBOX_MAX_ATTACHMENTS = 5
export const MAILBOX_MAX_ATTACHMENTS_TOTAL_BYTES = 5 * 1024 * 1024
export const MAILBOX_MAX_SUBJECT_LENGTH = 250
export const MAILBOX_MAX_BODY_LENGTH = 100_000

export interface MailboxReplyRef {
  folder: string
  uid: number
  uidValidity: string
}

export interface MailboxDraftAttachment {
  name: string
  contentType: string
  base64: string
  sizeBytes: number
}

export interface MailboxComposeDraft {
  requestId: string
  mode: "new" | "reply" | "reply_all"
  to: string
  cc: string
  subject: string
  text: string
  quote?: string
  includeSignature: boolean
  includePersonal: boolean
  reply?: MailboxReplyRef
  attachments: MailboxDraftAttachment[]
}

export interface MailboxSendResult {
  accepted: boolean
  partialDelivery: boolean
  sentCopySaved: boolean
  sentBody?: { text: string; html?: string }
}

export interface RecipientReviewSummary {
  to: string[]
  cc: string[]
  invalidAddresses: string[]
  excludedSelfCount: number
  deduplicatedCount: number
  exceedsLimit: boolean
}

// ── RFC 4122 UUID v4 Generator (works identically on Web, Hermes, iOS, Android, Node) ──

export function generateMailboxRequestUuid(): string {
  if (
    typeof globalThis !== "undefined" &&
    globalThis.crypto &&
    typeof globalThis.crypto.randomUUID === "function"
  ) {
    return globalThis.crypto.randomUUID()
  }
  const hex = "0123456789abcdef"
  const bytes = new Uint8Array(16)
  if (
    typeof globalThis !== "undefined" &&
    globalThis.crypto &&
    typeof globalThis.crypto.getRandomValues === "function"
  ) {
    globalThis.crypto.getRandomValues(bytes)
  } else {
    for (let i = 0; i < 16; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256)
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  let out = ""
  for (let i = 0; i < 16; i += 1) {
    if (i === 4 || i === 6 || i === 8 || i === 10) out += "-"
    out += hex[(bytes[i] >> 4) & 0x0f] + hex[bytes[i] & 0x0f]
  }
  return out
}

// ── Exact v1.0 `replyAll` & `replySource` Port ───────────────────────────────

export function computeReplyAllRecipients(
  msg: Pick<MailMessage, "from" | "to" | "cc" | "replyTo">,
  ownEmail?: string | null,
): { toList: string[]; ccList: string[]; to: string; cc: string } {
  const seen = new Set<string>([ownEmail?.trim().toLowerCase() || ""])

  function collectUnique(list: readonly MailAddress[] | undefined): string[] {
    if (!list || list.length === 0) return []
    const out: string[] = []
    for (const item of list) {
      const addr = (item.address || "").trim()
      const key = addr.toLowerCase()
      if (!addr || seen.has(key)) continue
      seen.add(key)
      out.push(addr)
    }
    return out
  }

  const toList = collectUnique(msg.replyTo && msg.replyTo.length > 0 ? msg.replyTo : msg.from)
  const others = collectUnique(msg.to)
  const ccList = collectUnique(msg.cc)

  if (toList.length > 0) {
    ccList.unshift(...others)
  } else {
    toList.push(...others)
  }
  if (toList.length === 0 && ccList.length > 0) {
    toList.push(ccList.shift()!)
  }

  return {
    toList,
    ccList,
    to: toList.join(", "),
    cc: ccList.join(", "),
  }
}

/**
 * Picks ONLY a server-saved IMAP message (`Number(uidValidity) > 0`) as the `In-Reply-To`
 * reply reference — NEVER an optimistic bubble (`uidValidity === "0"`), matching `v1.0` `replyAll.ts`!
 * Prefers the latest incoming saved message; falls back to the latest saved message in thread.
 */
export function pickSavedReplySource<T extends { uidValidity: string; outgoing: boolean }>(
  messages: readonly T[],
): T | undefined {
  const synced = messages.filter((m) => Number(m.uidValidity) > 0)
  if (synced.length === 0) return undefined
  const reversed = [...synced].reverse()
  return reversed.find((m) => !m.outgoing) ?? reversed[0]
}

// ── Recipient Validation, Deduplication & Pre-Send Review Summary ────────────

const SIMPLE_EMAIL_RE = /^[^\s@<>(),;:"'\\]+@[^\s@<>(),;:"'\\]+\.[^\s@<>(),;:"'\\]{2,}$/

export function isValidEmailAddress(raw: string): boolean {
  const trimmed = raw.trim()
  if (!trimmed || trimmed.length > 254 || /[\r\n]/.test(trimmed)) return false
  return SIMPLE_EMAIL_RE.test(trimmed)
}

function splitEmailList(raw: string): string[] {
  return (raw || "")
    .split(/[,;\n]+/)
    .map((v) => v.trim())
    .filter(Boolean)
}

/**
 * Parses `To` & `CC` strings, validates every address, optionally excludes employee's own
 * address (on replies), deduplicates across both `To` and `CC` (case-insensitive), and
 * returns a review summary shown to the employee before sending!
 */
export function buildRecipientReviewSummary(params: {
  toInput: string
  ccInput: string
  ownEmail?: string | null
  excludeOwnEmail?: boolean
}): RecipientReviewSummary {
  const ownKey = params.excludeOwnEmail ? (params.ownEmail || "").trim().toLowerCase() : ""
  const seen = new Set<string>()
  const to: string[] = []
  const cc: string[] = []
  const invalidAddresses: string[] = []
  let excludedSelfCount = 0
  let deduplicatedCount = 0

  const ingest = (raw: string, bucket: string[]) => {
    for (const token of splitEmailList(raw)) {
      if (!isValidEmailAddress(token)) {
        invalidAddresses.push(token)
        continue
      }
      const key = token.toLowerCase()
      if (ownKey && key === ownKey) {
        excludedSelfCount += 1
        continue
      }
      if (seen.has(key)) {
        deduplicatedCount += 1
        continue
      }
      seen.add(key)
      bucket.push(token)
    }
  }

  ingest(params.toInput, to)
  ingest(params.ccInput, cc)

  const exceedsLimit =
    to.length > MAILBOX_MAX_RECIPIENTS_PER_FIELD ||
    cc.length > MAILBOX_MAX_RECIPIENTS_PER_FIELD

  return {
    to,
    cc,
    invalidAddresses,
    excludedSelfCount,
    deduplicatedCount,
    exceedsLimit,
  }
}

// ── Draft Builder (New / Full Reply / Reply All) ─────────────────────────────

export function buildMailboxSendDraft(params: {
  mode: "new" | "reply" | "reply_all"
  targetMessage?: (MailMessage & { folder?: string; uidValidity?: string; outgoing?: boolean }) | null
  ownEmail?: string | null
  fallbackFolder?: string
  fallbackUidValidity?: string
  includePersonal?: boolean
}): MailboxComposeDraft {
  const requestId = generateMailboxRequestUuid()
  const refMsg = params.targetMessage ?? null

  if (params.mode === "new" || !refMsg) {
    return {
      requestId,
      mode: "new",
      to: "",
      cc: "",
      subject: "",
      text: "",
      includeSignature: true,
      includePersonal: Boolean(params.includePersonal),
      attachments: [],
    }
  }

  const refFolder = refMsg.folder || params.fallbackFolder || "INBOX"
  const refValidity = refMsg.uidValidity || params.fallbackUidValidity || ""
  const hasSavedRef = Number(refValidity) > 0 && refMsg.uid > 0

  let to = ""
  let cc = ""
  if (params.mode === "reply_all") {
    const resolved = computeReplyAllRecipients(refMsg, params.ownEmail)
    to = resolved.to
    cc = resolved.cc
  } else {
    const ownKey = (params.ownEmail || "").trim().toLowerCase()
    const rawTargets =
      refMsg.outgoing === true
        ? refMsg.to
        : refMsg.replyTo && refMsg.replyTo.length > 0
          ? refMsg.replyTo
          : refMsg.from
    const uniqueTo: string[] = []
    const seen = new Set<string>([ownKey])
    for (const addr of rawTargets) {
      const cleaned = (addr.address || "").trim()
      const key = cleaned.toLowerCase()
      if (!cleaned || seen.has(key)) continue
      seen.add(key)
      uniqueTo.push(cleaned)
    }
    to = uniqueTo.join(", ")
  }

  const subject = /^re:/i.test(refMsg.subject || "")
    ? refMsg.subject
    : `Re: ${refMsg.subject || ""}`

  const fromLine = refMsg.from.map((a) => a.address).filter(Boolean).join(", ")
  const quote = `From: ${fromLine}${refMsg.date ? `\nDate: ${refMsg.date}` : ""}\n\n${refMsg.text || ""}`

  return {
    requestId,
    mode: params.mode,
    to,
    cc,
    subject,
    text: "",
    quote,
    includeSignature: true,
    includePersonal: Boolean(params.includePersonal),
    ...(hasSavedRef
      ? { reply: { folder: refFolder, uid: refMsg.uid, uidValidity: refValidity } }
      : {}),
    attachments: [],
  }
}

// ── Attachments Validation (Max 5 Files / 5 MiB Total) ───────────────────────

export function estimateBase64Bytes(base64: string): number {
  const cleaned = (base64 || "").replace(/\s+/g, "")
  if (!cleaned) return 0
  const padding = cleaned.endsWith("==") ? 2 : cleaned.endsWith("=") ? 1 : 0
  return Math.max(0, Math.floor((cleaned.length * 3) / 4) - padding)
}

export function sanitizeAttachmentFilename(rawName: string): string {
  const cleaned = (rawName || "attachment")
    .replace(/[\r\n/\\\u0000-\u001F]+/g, "_")
    .trim()
    .slice(0, 180)
  return cleaned || "attachment"
}

export function validateMailboxDraftAttachments(
  existing: readonly MailboxDraftAttachment[],
  incoming: readonly { name: string; contentType?: string; base64: string; sizeBytes?: number }[],
):
  | { ok: true; next: MailboxDraftAttachment[]; totalBytes: number }
  | { ok: false; code: "TOO_MANY_FILES" | "ATTACHMENTS_TOO_LARGE" | "INVALID_ATTACHMENT" } {
  if (existing.length + incoming.length > MAILBOX_MAX_ATTACHMENTS) {
    return { ok: false, code: "TOO_MANY_FILES" }
  }

  let totalBytes = existing.reduce((sum, item) => sum + item.sizeBytes, 0)
  const sanitizedIncoming: MailboxDraftAttachment[] = []

  for (const item of incoming) {
    const cleanBase64 = (item.base64 || "").replace(/\s+/g, "")
    if (!cleanBase64 || !/^[A-Za-z0-9+/]*={0,2}$/.test(cleanBase64)) {
      return { ok: false, code: "INVALID_ATTACHMENT" }
    }
    const contentType =
      item.contentType && /^[\w.+-]+\/[\w.+-]+$/.test(item.contentType.trim())
        ? item.contentType.trim()
        : "application/octet-stream"
    const sizeBytes =
      typeof item.sizeBytes === "number" && Number.isFinite(item.sizeBytes) && item.sizeBytes > 0
        ? Math.ceil(item.sizeBytes)
        : estimateBase64Bytes(cleanBase64)
    totalBytes += sizeBytes
    if (totalBytes > MAILBOX_MAX_ATTACHMENTS_TOTAL_BYTES) {
      return { ok: false, code: "ATTACHMENTS_TOO_LARGE" }
    }
    sanitizedIncoming.push({
      name: sanitizeAttachmentFilename(item.name),
      contentType,
      base64: cleanBase64,
      sizeBytes,
    })
  }

  return {
    ok: true,
    next: [...existing, ...sanitizedIncoming],
    totalBytes,
  }
}

// ── Stable Attempt ID Guard & Uncertain Outcome Classification ───────────────

const DEFINITE_PRE_SEND_FAILURE_CODES = new Set([
  "INVALID_REQUEST",
  "ATTACHMENTS_TOO_LARGE",
  "RATE_LIMIT",
  "MAILBOX_NOT_CONFIGURED",
  "MAILBOX_NOT_CONNECTED",
  "DOMAIN_NOT_ALLOWED",
  "STAFF_REQUIRED",
  "AUTHENTICATION_REQUIRED",
])

export function isUncertainMailboxSendError(code: string | null | undefined): boolean {
  const normalized = (code || "").trim().toUpperCase()
  if (!normalized) return true
  if (normalized === "SEND_OUTCOME_UNKNOWN" || normalized === "REQUEST_CONFLICT") {
    return true
  }
  return !DEFINITE_PRE_SEND_FAILURE_CODES.has(normalized)
}

/**
 * Guarantees stable `requestId` UUID per logical send attempt (Quick Reply or Full Draft):
 * - Same fingerprint -> reuses the EXACT same UUID!
 * - Uncertain outcome -> locks attempt with that exact UUID so caller NEVER auto-retries!
 * - Confirmed acceptance -> clears attempt so the NEXT consecutive reply mints a brand-new UUID!
 */
export class MailboxSendAttemptGuard {
  private active: { fingerprint: string; requestId: string; uncertain: boolean } | null = null

  getOrCreateRequestId(fingerprint: string): { requestId: string; lockedUncertain: boolean } {
    if (this.active && this.active.fingerprint === fingerprint) {
      return {
        requestId: this.active.requestId,
        lockedUncertain: this.active.uncertain,
      }
    }
    const requestId = generateMailboxRequestUuid()
    this.active = { fingerprint, requestId, uncertain: false }
    return { requestId, lockedUncertain: false }
  }

  markUncertain(fingerprint: string): string {
    const { requestId } = this.getOrCreateRequestId(fingerprint)
    this.active = { fingerprint, requestId, uncertain: true }
    return requestId
  }

  markConfirmedAccepted(): void {
    this.active = null
  }

  resetAfterManualUserReview(): void {
    this.active = null
  }

  getSnapshot(): { fingerprint: string; requestId: string; uncertain: boolean } | null {
    return this.active ? { ...this.active } : null
  }
}

// ── Immediate Optimistic Thread Bubble + Preview Signature Parity ────────────

export function buildPreviewEmailSignature(params: {
  locale: AppLocale
  employeeName?: string | null
  employeeEmail?: string | null
  employeeTitle?: string | null
  employeePhone?: string | null
}): { text: string; html: string } {
  const ar = params.locale === "ar"
  const name = params.employeeName?.trim() || (ar ? "فريق نايل لينك لوجستكس" : "NileLink Logistics Team")
  const title = params.employeeTitle?.trim() || (ar ? "عمليات الشحن والتخليص الجمركي" : "Freight & Customs Operations")
  const email = params.employeeEmail?.trim() || "operations@nilelinklogistics.com"
  const phone = params.employeePhone?.trim() || "+20 100 001 8549"

  const text = `${name} — ${title}\nNileLink Logistics\n${email} · ${phone}\nhttps://nilelinklogistics.com`
  const html =
    `<div data-nilelink-signature="1" dir="${ar ? "rtl" : "ltr"}" style="margin-top:14px;padding-top:10px;border-top:1.5px solid #e2d9d1;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Tahoma,Arial,sans-serif;font-size:12px;line-height:1.6;color:#5a4f46">` +
    `<div style="font-weight:700;color:#1e1b18">${escapeHtmlText(name)}</div>` +
    `<div>${escapeHtmlText(title)} · <strong style="color:#b34c2a">NileLink Logistics</strong></div>` +
    `<div><a href="mailto:${escapeHtmlText(email)}" target="_blank" rel="noopener noreferrer">${escapeHtmlText(email)}</a> · ` +
    `<a href="tel:${escapeHtmlText(phone.replace(/\s+/g, ""))}" target="_blank" rel="noopener noreferrer">${escapeHtmlText(phone)}</a> · ` +
    `<a href="https://nilelinklogistics.com" target="_blank" rel="noopener noreferrer">nilelinklogistics.com</a></div>` +
    `</div>`

  return { text, html }
}

/**
 * Mirrors server `handler.ts` lines 106-116 (`sentBody: { text, html }`) for isolated web preview
 * so immediate replies show BOTH their text AND rendered signature right away without refreshing!
 */
export function buildPreviewAcceptedSentBody(params: {
  text: string
  quote?: string
  includeSignature: boolean
  locale: AppLocale
  employeeName?: string | null
  employeeEmail?: string | null
  employeeTitle?: string | null
  employeePhone?: string | null
}): { text: string; html?: string } {
  const trimmed = params.text.trim()
  const sig = params.includeSignature
    ? buildPreviewEmailSignature({
        locale: params.locale,
        employeeName: params.employeeName,
        employeeEmail: params.employeeEmail,
        employeeTitle: params.employeeTitle,
        employeePhone: params.employeePhone,
      })
    : null

  const combinedText = [trimmed, sig?.text, params.quote?.trim()].filter(Boolean).join("\n\n")
  if (!sig) {
    return { text: combinedText }
  }

  const plainHtml = trimmed
    ? `<div dir="auto" style="font:14px/1.65 -apple-system,BlinkMacSystemFont,'Segoe UI',Tahoma,Arial,sans-serif;color:#1e1b18">${escapeHtmlText(trimmed).replace(/\r?\n/g, "<br>")}</div>`
    : ""
  const quoteHtml = params.quote?.trim()
    ? `<blockquote style="margin:14px 0 0;border-left:2px solid #cbd5e1;padding:4px 0 4px 12px;color:#52647a;font-size:12px">${escapeHtmlText(params.quote.trim()).replace(/\r?\n/g, "<br>")}</blockquote>`
    : ""

  return {
    text: combinedText,
    html: `${plainHtml}${sig.html}${quoteHtml}`,
  }
}

let optimisticUidSeq = 0

/**
 * Creates the immediate thread bubble appended upon accepted send (`uidValidity: "0"` so
 * `pickSavedReplySource` skips it for any subsequent consecutive reply!).
 */
export function buildOptimisticSentThreadMessage(params: {
  subject: string
  fromName?: string | null
  fromEmail?: string | null
  to: readonly string[]
  cc: readonly string[]
  sentBody: { text: string; html?: string }
  attachments?: readonly MailboxDraftAttachment[]
  nowMs?: number
}): ThreadMessage {
  const ts = params.nowMs ?? Date.now()
  optimisticUidSeq += 1
  return {
    uid: ts * 10 + (optimisticUidSeq % 10),
    folder: "Sent",
    // Explicitly "0" so pickSavedReplySource() NEVER references an unsynced optimistic bubble!
    uidValidity: "0",
    outgoing: true,
    subject: params.subject,
    from: [{ name: params.fromName || "", address: params.fromEmail || "" }],
    to: params.to.map((address) => ({ name: "", address })),
    cc: params.cc.map((address) => ({ name: "", address })),
    replyTo: [],
    date: new Date(ts).toISOString(),
    seen: true,
    size: params.sentBody.text.length,
    text: params.sentBody.text,
    html: params.sentBody.html,
    attachments: (params.attachments || []).map((att, index) => ({
      index,
      name: att.name,
      size: att.sizeBytes,
      contentType: att.contentType,
    })),
  }
}

export function getMailboxSendOutcomeNotice(
  result: MailboxSendResult,
  locale: AppLocale,
): { tone: "positive" | "warning"; message: string } {
  const ar = locale === "ar"
  if (result.partialDelivery) {
    return {
      tone: "warning",
      message: ar
        ? "قبل السيرفر الإرسال لبعض المستلمين فقط. راجع صندوق المرسل قبل أي إعادة محاولة."
        : "The server accepted delivery to only some recipients. Check Sent before retrying.",
    }
  }
  if (!result.sentCopySaved) {
    return {
      tone: "warning",
      message: ar
        ? "قبل السيرفر الرسالة للإرسال، لكن تعذر حفظ نسخة في المرسل. لا تعِد إرسالها."
        : "The server accepted the message, but saving a copy in Sent failed. Do not resend it.",
    }
  }
  return {
    tone: "positive",
    message: ar
      ? "تم قبول الرسالة للإرسال وحفظ نسخة في المرسل (القبول لا يضمن الوصول إلى صندوق الوارد)."
      : "Accepted for delivery and saved to Sent (server acceptance does not guarantee inbox delivery).",
  }
}
