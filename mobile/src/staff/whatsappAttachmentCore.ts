/**
 * MOB-049 — Company WhatsApp Images, Documents & Attachments Core.
 *
 * Pure TypeScript domain module (zero React Native dependency -> fast deterministic tests):
 * - Matches website `v1.0` (`lib/whatsapp/inbox.ts` lines 151-175 & 267-289) verbatim:
 *   - Images: `image/jpeg` (`.jpg`, FF D8 FF) and `image/png` (`.png`, 89 50 4E 47) up to 5 MiB (`5_242_880` bytes).
 *   - Documents: `application/pdf` (`.pdf`, `%PDF-`), `text/plain` (`.txt`, no NUL bytes),
 *     `application/vnd.openxmlformats-officedocument.wordprocessingml.document` (`.docx`, `PK\x03\x04`),
 *     `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet` (`.xlsx`, `PK\x03\x04`),
 *     `application/vnd.openxmlformats-officedocument.presentationml.presentation` (`.pptx`, `PK\x03\x04`)
 *     up to 10 MiB (`10_485_760` bytes).
 * - Sanitizes filenames identically to server (`x-filename`), blocks unauthorized attachment viewing,
 *   and enforces single-flight zero-auto-retry upload on uncertain network outcomes!
 */

import type { AppLocale } from "../i18n/translations"
import { enforceLatinNumerals } from "../theme/formatting"
import {
  generateWhatsAppReplyUuid,
  isValidWhatsAppReplyUuid,
  resolveWhatsAppReplyBlockReason,
  type WhatsAppConversationDetail,
  type WhatsAppMessageItem,
  type WhatsAppQuoteTarget,
  type WhatsAppReplyBlockReason,
  type WhatsAppReplyOutcomeCode,
} from "./whatsappInboxCore"

export const WHATSAPP_IMAGE_MAX_BYTES = 5 * 1024 * 1024 // 5 MiB
export const WHATSAPP_DOCUMENT_MAX_BYTES = 10 * 1024 * 1024 // 10 MiB

export const WHATSAPP_ATTACHMENT_FORMATS = {
  "image/jpeg": { ext: "jpg", kind: "image", maxBytes: WHATSAPP_IMAGE_MAX_BYTES, badge: "JPEG" },
  "image/png": { ext: "png", kind: "image", maxBytes: WHATSAPP_IMAGE_MAX_BYTES, badge: "PNG" },
  "application/pdf": { ext: "pdf", kind: "document", maxBytes: WHATSAPP_DOCUMENT_MAX_BYTES, badge: "PDF" },
  "text/plain": { ext: "txt", kind: "document", maxBytes: WHATSAPP_DOCUMENT_MAX_BYTES, badge: "TXT" },
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": {
    ext: "docx",
    kind: "document",
    maxBytes: WHATSAPP_DOCUMENT_MAX_BYTES,
    badge: "DOCX",
  },
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": {
    ext: "xlsx",
    kind: "document",
    maxBytes: WHATSAPP_DOCUMENT_MAX_BYTES,
    badge: "XLSX",
  },
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": {
    ext: "pptx",
    kind: "document",
    maxBytes: WHATSAPP_DOCUMENT_MAX_BYTES,
    badge: "PPTX",
  },
} as const

export type WhatsAppAttachmentMimeType = keyof typeof WHATSAPP_ATTACHMENT_FORMATS
export type WhatsAppAttachmentKind = "image" | "document"

export const WHATSAPP_ATTACHMENT_ACCEPT_STRING =
  ".jpg,.jpeg,.png,.pdf,.docx,.xlsx,.pptx,.txt"

export type WhatsAppAttachmentPreviewSim =
  | "normal"
  | "staged_pdf"
  | "staged_image"
  | "rejected_file"
  | "preview_image"
  | "network_error"

export interface WhatsAppSelectedAttachment {
  name: string
  sanitizedName: string
  mimeType: WhatsAppAttachmentMimeType
  kind: WhatsAppAttachmentKind
  ext: string
  badge: string
  bytes: Uint8Array
  sizeBytes: number
  previewUri?: string | null
}

export type WhatsAppAttachmentValidationFailure =
  | "unsupported_type"
  | "empty_file"
  | "too_large"
  | "invalid_signature"

export type WhatsAppAttachmentValidationResult =
  | { valid: true; attachment: WhatsAppSelectedAttachment }
  | { valid: false; reason: WhatsAppAttachmentValidationFailure }

function bytesToAscii(bytes: Uint8Array, start: number, end: number): string {
  const limit = Math.min(bytes.length, end)
  let out = ""
  for (let i = start; i < limit; i++) {
    out += String.fromCharCode(bytes[i] ?? 0)
  }
  return out
}

/**
 * Mirrors `lib/whatsapp/inbox.ts` line 156 filename sanitizer verbatim.
 */
export function sanitizeWhatsAppAttachmentFilename(rawName: string, ext: string): string {
  const base = (rawName || "file")
    .trim()
    .replace(/[\x00-\x1f\x7f/\\":<>|?*]/g, "_")
    .replace(/\.[^.]*$/, "")
    .slice(0, 100)
  return `${base || "file"}.${ext}`
}

export function formatAttachmentBytes(sizeBytes: number, locale: AppLocale): string {
  const safe = Math.max(0, Number.isFinite(sizeBytes) ? sizeBytes : 0)
  const ar = locale === "ar"
  if (safe >= 1024 * 1024) {
    const mb = (safe / (1024 * 1024)).toFixed(safe >= 10 * 1024 * 1024 ? 0 : 1)
    return enforceLatinNumerals(ar ? `${mb} ميجابايت` : `${mb} MB`)
  }
  const kb = Math.max(1, Math.round(safe / 1024))
  return enforceLatinNumerals(ar ? `${kb} كيلوبايت` : `${kb} KB`)
}

/**
 * Validates file MIME, exact server size limit (5 MiB image / 10 MiB document),
 * AND binary magic signature matching `lib/whatsapp/inbox.ts` lines 163-167:
 * - `jpg`: `0xFF 0xD8 0xFF`
 * - `png`: `0x89 'P' 'N' 'G'`
 * - `pdf`: `%PDF-`
 * - `txt`: no NUL (`\0`) byte in first 64 bytes
 * - `docx` / `xlsx` / `pptx`: `PK\x03\x04`
 */
export function validateWhatsAppAttachment(params: {
  name: string
  mimeType: string
  bytes: Uint8Array
  previewUri?: string | null
}): WhatsAppAttachmentValidationResult {
  const cleanMime = params.mimeType.split(";")[0]?.trim().toLowerCase() ?? ""
  if (!Object.prototype.hasOwnProperty.call(WHATSAPP_ATTACHMENT_FORMATS, cleanMime)) {
    return { valid: false, reason: "unsupported_type" }
  }
  const mime = cleanMime as WhatsAppAttachmentMimeType
  const spec = WHATSAPP_ATTACHMENT_FORMATS[mime]
  const sizeBytes = params.bytes.byteLength

  if (sizeBytes <= 0) {
    return { valid: false, reason: "empty_file" }
  }
  if (sizeBytes > spec.maxBytes) {
    return { valid: false, reason: "too_large" }
  }

  const head = bytesToAscii(params.bytes, 0, 64)
  const b0 = params.bytes[0]
  const b1 = params.bytes[1]
  const b2 = params.bytes[2]
  const b3 = params.bytes[3]

  let sigOk = false
  if (spec.ext === "jpg") {
    sigOk = sizeBytes >= 3 && b0 === 0xff && b1 === 0xd8 && b2 === 0xff
  } else if (spec.ext === "png") {
    sigOk = sizeBytes >= 4 && b0 === 0x89 && head.slice(1, 4) === "PNG"
  } else if (spec.ext === "pdf") {
    sigOk = head.startsWith("%PDF-")
  } else if (spec.ext === "txt") {
    sigOk = !head.includes("\0")
  } else {
    // OOXML ZIP container (`docx`, `xlsx`, `pptx`)
    sigOk = sizeBytes >= 4 && b0 === 0x50 && b1 === 0x4b && b2 === 0x03 && b3 === 0x04
  }

  if (!sigOk) {
    return { valid: false, reason: "invalid_signature" }
  }

  return {
    valid: true,
    attachment: {
      name: params.name.trim() || `file.${spec.ext}`,
      sanitizedName: sanitizeWhatsAppAttachmentFilename(params.name, spec.ext),
      mimeType: mime,
      kind: spec.kind,
      ext: spec.ext,
      badge: spec.badge,
      bytes: params.bytes,
      sizeBytes,
      previewUri: params.previewUri ?? null,
    },
  }
}

export function getWhatsAppAttachmentErrorMessage(
  reason: WhatsAppAttachmentValidationFailure | "unauthorized" | "download_failed",
  locale: AppLocale,
): string {
  const ar = locale === "ar"
  switch (reason) {
    case "unsupported_type":
    case "too_large":
    case "empty_file":
      return ar
        ? "صورة JPG/PNG حتى 5 ميجا، أو PDF وTXT وDOCX وXLSX وPPTX حتى 10 ميجا فقط."
        : "Only JPG/PNG up to 5 MB, or PDF, TXT, DOCX, XLSX, PPTX up to 10 MB are allowed."
    case "invalid_signature":
      return ar
        ? "محتوى الملف لا يطابق صيغته المعلنة وتم رفضه لحماية النظام."
        : "File content does not match its declared format and was rejected."
    case "unauthorized":
      return ar
        ? "غير مصرح بعرض أو تنزيل هذا المرفق."
        : "You are not authorized to view or download this attachment."
    default:
      return ar
        ? "تعذّر تحميل أو فتح المرفق حاليًا. قد تكون صلاحيته انتهت."
        : "Could not load or open attachment. It may be unavailable or expired."
  }
}

/**
 * Strictly gates attachment preview/download URLs (`MOB-049 AC`: unauthorized users NEVER see attachments!).
 */
export function resolveAuthorizedWhatsAppMediaAccess(params: {
  baseUrl: string
  isAuthorizedStaff: boolean
  denied: boolean
  conversationId: string
  message: Pick<WhatsAppMessageItem, "messageId" | "kind">
}): { allowed: true; url: string; mediaKind: WhatsAppAttachmentKind } | { allowed: false; url: null; reason: "unauthorized" | "hidden" | "not_media" } {
  if (!params.isAuthorizedStaff || params.denied) {
    return { allowed: false, url: null, reason: "unauthorized" }
  }
  if (params.message.kind === "hidden") {
    return { allowed: false, url: null, reason: "hidden" }
  }
  if (params.message.kind !== "image" && params.message.kind !== "document") {
    return { allowed: false, url: null, reason: "not_media" }
  }
  if (!params.conversationId.trim() || !Number.isSafeInteger(params.message.messageId) || params.message.messageId <= 0) {
    return { allowed: false, url: null, reason: "not_media" }
  }
  const cleanBase = params.baseUrl.replace(/\/+$/, "")
  return {
    allowed: true,
    mediaKind: params.message.kind,
    url: `${cleanBase}/api/admin/whatsapp/conversations/${encodeURIComponent(
      params.conversationId,
    )}?media=${encodeURIComponent(String(params.message.messageId))}`,
  }
}

/**
 * Helpers for deterministic unit tests & isolated web preview (never sent to real customers).
 */
export function createSampleValidPdfBytes(totalBytes = 2048): Uint8Array {
  const buf = new Uint8Array(Math.max(32, totalBytes))
  const head = "%PDF-1.7\n%NileLinkSample\n"
  for (let i = 0; i < head.length; i++) buf[i] = head.charCodeAt(i)
  return buf
}

export function createSampleValidPngBytes(totalBytes = 1024): Uint8Array {
  const buf = new Uint8Array(Math.max(32, totalBytes))
  buf[0] = 0x89
  buf[1] = 0x50 // P
  buf[2] = 0x4e // N
  buf[3] = 0x47 // G
  buf[4] = 0x0d
  buf[5] = 0x0a
  buf[6] = 0x1a
  buf[7] = 0x0a
  return buf
}

export function createSampleValidJpegBytes(totalBytes = 1024): Uint8Array {
  const buf = new Uint8Array(Math.max(32, totalBytes))
  buf[0] = 0xff
  buf[1] = 0xd8
  buf[2] = 0xff
  buf[3] = 0xe0
  return buf
}

export function createSampleValidOoxmlBytes(totalBytes = 1024): Uint8Array {
  const buf = new Uint8Array(Math.max(32, totalBytes))
  buf[0] = 0x50 // P
  buf[1] = 0x4b // K
  buf[2] = 0x03
  buf[3] = 0x04
  return buf
}

export interface WhatsAppAttachmentUploadParams {
  conversationId: string
  bytes: Uint8Array
  mimeType: WhatsAppAttachmentMimeType
  filename: string
  key: string
  lastMessageId: number
  quoteMessageId?: number
}

export interface WhatsAppAttachmentSubmissionResult {
  outcome: WhatsAppReplyOutcomeCode
  key: string
  shouldClearAttachment: boolean
  shouldClearQuote: boolean
  autoRetried: false
}

/**
 * Single-flight WhatsApp attachment upload controller (`MOB-049`):
 * - Checks `canReply` / `replyUntil` / `state` / pending-send BEFORE uploading.
 * - Re-validates binary container magic bytes & size cap BEFORE uploading.
 * - Prevents duplicate sends via single-flight mutex and ZERO auto-retry on network drops!
 */
export class WhatsAppAttachmentSendController {
  private inflight = false
  private readonly transport: (
    params: WhatsAppAttachmentUploadParams,
  ) => Promise<{ result?: string }>

  constructor(
    transport: (params: WhatsAppAttachmentUploadParams) => Promise<{ result?: string }>,
  ) {
    this.transport = transport
  }

  isBusy(): boolean {
    return this.inflight
  }

  async submit(params: {
    detail: Pick<WhatsAppConversationDetail, "id" | "canReply" | "state" | "replyUntil" | "messages">
    attachment: WhatsAppSelectedAttachment
    quote?: WhatsAppQuoteTarget | null
    nowMs?: number
    keyOverride?: string
  }): Promise<
    | WhatsAppAttachmentSubmissionResult
    | { blocked: WhatsAppReplyBlockReason }
    | { invalid: "busy" | WhatsAppAttachmentValidationFailure }
  > {
    if (this.inflight) return { invalid: "busy" }

    const blockReason = resolveWhatsAppReplyBlockReason(params.detail, params.nowMs)
    if (blockReason) return { blocked: blockReason }

    const check = validateWhatsAppAttachment({
      name: params.attachment.name,
      mimeType: params.attachment.mimeType,
      bytes: params.attachment.bytes,
      previewUri: params.attachment.previewUri,
    })
    if (!check.valid) return { invalid: check.reason }

    const latestMessageId = params.detail.messages[0]?.messageId ?? 0
    if (latestMessageId <= 0) return { blocked: "expired" }

    const key =
      params.keyOverride && isValidWhatsAppReplyUuid(params.keyOverride)
        ? params.keyOverride
        : generateWhatsAppReplyUuid()

    this.inflight = true
    let outcome: WhatsAppReplyOutcomeCode = "unknown"
    try {
      const response = await this.transport({
        conversationId: params.detail.id,
        bytes: check.attachment.bytes,
        mimeType: check.attachment.mimeType,
        filename: check.attachment.sanitizedName,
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
      const status =
        err && typeof err === "object" && "httpStatus" in err
          ? Number((err as { httpStatus?: unknown }).httpStatus)
          : 0
      outcome = status === 403 || status === 404 ? "denied" : "unknown"
    } finally {
      this.inflight = false
    }

    const shouldClear = outcome === "accepted" || outcome === "unknown"
    return {
      outcome,
      key,
      shouldClearAttachment: shouldClear,
      shouldClearQuote: shouldClear,
      autoRetried: false,
    }
  }
}
