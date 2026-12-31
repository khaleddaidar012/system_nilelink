/**
 * MOB-049 & MOB-061 — Company WhatsApp Extended Media, Video, Stickers, Audio & Documents Core.
 *
 * Pure TypeScript domain module (zero React Native dependency -> fast deterministic tests):
 * - Matches website commit `0246d4e` (`lib/whatsapp/inbox.ts` lines 151-175 & `ReplyBox.tsx`) verbatim:
 *   - Images: `image/jpeg` (`.jpg`, FF D8 FF) & `image/png` (`.png`, 89 50 4E 47) <= 5 MiB (`5_242_880`).
 *   - Videos: `video/mp4` (`.mp4`, `ftyp` @ 4..8) & `video/3gpp` (`.3gp`, `ftyp` @ 4..8) <= 16 MiB (`16_777_216`).
 *   - Stickers: `image/webp` (`.webp`, `RIFF` + `WEBP` @ 8..12) <= 100 KiB (`102_400`).
 *   - Audio files: `audio/mpeg` (`.mp3`, `ID3` or MPEG sync `0xFF (b1 & 0xE0)===0xE0`),
 *     `audio/aac` (`.aac`, ADTS `0xFF (b1 & 0xF6)===0xF0`),
 *     `audio/amr` (`.amr`, `#!AMR`) <= 4 MiB (`4_194_304`).
 *     (Voice notes `audio/ogg` Opus & `audio/mp4` AAC continue via `whatsappVoiceCore.ts` <= 4 MiB.)
 *   - Documents: `application/pdf` (`.pdf`, `%PDF-`), `text/plain` (`.txt`, no NUL),
 *     legacy OLE2 `application/msword` (`.doc`), `application/vnd.ms-excel` (`.xls`),
 *     `application/vnd.ms-powerpoint` (`.ppt`) (`D0 CF 11 E0 A1 B1 1A E1`),
 *     OOXML `docx`, `xlsx`, `pptx` (`PK\x03\x04`) <= 10 MiB (`10_485_760`).
 * - NEVER rewrites extensions to spoof unsupported formats!
 * - Strictly gates authorized media URLs, supports real upload progress & pre-dispatch cancellation,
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

export const WHATSAPP_IMAGE_MAX_BYTES = 5 * 1024 * 1024 // 5_242_880 (5 MiB)
export const WHATSAPP_VIDEO_MAX_BYTES = 16 * 1024 * 1024 // 16_777_216 (16 MiB)
export const WHATSAPP_AUDIO_MAX_BYTES = 4 * 1024 * 1024 // 4_194_304 (4 MiB)
export const WHATSAPP_DOCUMENT_MAX_BYTES = 10 * 1024 * 1024 // 10_485_760 (10 MiB)
export const WHATSAPP_STICKER_MAX_BYTES = 100 * 1024 // 102_400 (100 KiB)

export const WHATSAPP_ATTACHMENT_FORMATS = {
  "image/jpeg": { ext: "jpg", kind: "image", maxBytes: WHATSAPP_IMAGE_MAX_BYTES, badge: "JPEG" },
  "image/png": { ext: "png", kind: "image", maxBytes: WHATSAPP_IMAGE_MAX_BYTES, badge: "PNG" },
  "video/mp4": { ext: "mp4", kind: "video", maxBytes: WHATSAPP_VIDEO_MAX_BYTES, badge: "MP4" },
  "video/3gpp": { ext: "3gp", kind: "video", maxBytes: WHATSAPP_VIDEO_MAX_BYTES, badge: "3GP" },
  "image/webp": { ext: "webp", kind: "sticker", maxBytes: WHATSAPP_STICKER_MAX_BYTES, badge: "WEBP" },
  "audio/mpeg": { ext: "mp3", kind: "audio", maxBytes: WHATSAPP_AUDIO_MAX_BYTES, badge: "MP3" },
  "audio/aac": { ext: "aac", kind: "audio", maxBytes: WHATSAPP_AUDIO_MAX_BYTES, badge: "AAC" },
  "audio/amr": { ext: "amr", kind: "audio", maxBytes: WHATSAPP_AUDIO_MAX_BYTES, badge: "AMR" },
  "application/pdf": { ext: "pdf", kind: "document", maxBytes: WHATSAPP_DOCUMENT_MAX_BYTES, badge: "PDF" },
  "text/plain": { ext: "txt", kind: "document", maxBytes: WHATSAPP_DOCUMENT_MAX_BYTES, badge: "TXT" },
  "application/msword": { ext: "doc", kind: "document", maxBytes: WHATSAPP_DOCUMENT_MAX_BYTES, badge: "DOC" },
  "application/vnd.ms-excel": { ext: "xls", kind: "document", maxBytes: WHATSAPP_DOCUMENT_MAX_BYTES, badge: "XLS" },
  "application/vnd.ms-powerpoint": {
    ext: "ppt",
    kind: "document",
    maxBytes: WHATSAPP_DOCUMENT_MAX_BYTES,
    badge: "PPT",
  },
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
export type WhatsAppAttachmentKind = "image" | "video" | "sticker" | "audio" | "document"

export const WHATSAPP_ATTACHMENT_ACCEPT_STRING =
  ".jpg,.jpeg,.png,.pdf,.docx,.xlsx,.pptx,.txt,.mp4,.3gp,.webp,.mp3,.aac,.amr,.doc,.xls,.ppt"

export type WhatsAppAttachmentPreviewSim =
  | "normal"
  | "rich_thread"
  | "staged_pdf"
  | "staged_image"
  | "staged_video"
  | "staged_sticker"
  | "staged_audio"
  | "uploading"
  | "rejected_file"
  | "preview_image"
  | "preview_video"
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
  isObjectUrl?: boolean
}

export interface WhatsAppTransferProgress {
  loaded: number
  total: number
  percent: number
}

export type WhatsAppAttachmentValidationFailure =
  | "unsupported_type"
  | "empty_file"
  | "too_large"
  | "invalid_signature"

export type WhatsAppAttachmentValidationResult =
  | { valid: true; attachment: WhatsAppSelectedAttachment }
  | { valid: false; reason: WhatsAppAttachmentValidationFailure }

export function getWhatsAppAttachmentLimitForMime(
  mimeType: string,
): { kind: WhatsAppAttachmentKind; maxBytes: number } | undefined {
  const cleanMime = mimeType.split(";")[0]?.trim().toLowerCase() ?? ""
  if (!Object.prototype.hasOwnProperty.call(WHATSAPP_ATTACHMENT_FORMATS, cleanMime)) {
    return undefined
  }
  const spec = WHATSAPP_ATTACHMENT_FORMATS[cleanMime as WhatsAppAttachmentMimeType]
  return { kind: spec.kind, maxBytes: spec.maxBytes }
}

const OLE2_MAGIC = [208, 207, 17, 224, 161, 177, 26, 225] as const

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
 * Only used AFTER strict MIME + binary magic-byte validation passes (never spoofs formats!).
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
 * Validates file MIME, exact server size limit, AND binary magic signature matching
 * `lib/whatsapp/inbox.ts` at commit `0246d4e` verbatim:
 * - `mp4` / `3gp`: `head.slice(4, 8) === "ftyp"` (<= 16 MiB)
 * - `webp`: `head.startsWith("RIFF") && head.slice(8, 12) === "WEBP"` (<= 100 KiB)
 * - `mp3`: `head.startsWith("ID3") || (sig[0] === 0xFF && (sig[1] & 0xE0) === 0xE0)` (<= 4 MiB)
 * - `aac`: `sig[0] === 0xFF && (sig[1] & 0xF6) === 0xF0` (<= 4 MiB)
 * - `amr`: `head.startsWith("#!AMR")` (<= 4 MiB)
 * - `doc` / `xls` / `ppt`: OLE2 `[208, 207, 17, 224, 161, 177, 26, 225]` (<= 10 MiB)
 * - `jpg`: `0xFF 0xD8 0xFF` (<= 5 MiB)
 * - `png`: `0x89 'P' 'N' 'G'` (<= 5 MiB)
 * - `pdf`: `%PDF-` (<= 10 MiB)
 * - `txt`: no NUL (`\0`) byte in first 64 bytes (<= 10 MiB)
 * - `docx` / `xlsx` / `pptx`: `PK\x03\x04` (<= 10 MiB)
 */
export function validateWhatsAppAttachment(params: {
  name: string
  mimeType: string
  bytes: Uint8Array
  previewUri?: string | null
  isObjectUrl?: boolean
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
  const b0 = params.bytes[0] ?? 0
  const b1 = params.bytes[1] ?? 0
  const b2 = params.bytes[2] ?? 0
  const b3 = params.bytes[3] ?? 0

  let sigOk = false
  if (spec.kind === "video") {
    sigOk = sizeBytes >= 8 && head.slice(4, 8) === "ftyp"
  } else if (spec.ext === "webp") {
    sigOk = sizeBytes >= 12 && head.startsWith("RIFF") && head.slice(8, 12) === "WEBP"
  } else if (spec.ext === "mp3") {
    sigOk = sizeBytes >= 3 && (head.startsWith("ID3") || (b0 === 255 && (b1 & 224) === 224))
  } else if (spec.ext === "aac") {
    sigOk = sizeBytes >= 2 && b0 === 255 && (b1 & 246) === 240
  } else if (spec.ext === "amr") {
    sigOk = sizeBytes >= 5 && head.startsWith("#!AMR")
  } else if (spec.ext === "doc" || spec.ext === "xls" || spec.ext === "ppt") {
    sigOk = sizeBytes >= 8 && OLE2_MAGIC.every((v, i) => params.bytes[i] === v)
  } else if (spec.ext === "jpg") {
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
      isObjectUrl: params.isObjectUrl ?? false,
    },
  }
}

export function getWhatsAppAttachmentErrorMessage(
  reason: WhatsAppAttachmentValidationFailure | "unauthorized" | "download_failed" | "cancelled",
  locale: AppLocale,
  details?: { kind?: WhatsAppAttachmentKind; maxBytes?: number; sizeBytes?: number },
): string {
  const ar = locale === "ar"
  const limitsSummary =
    "JPG/PNG 5 MB · MP4/3GP 16 MB · MP3/AAC/AMR 4 MB · PDF/Office/TXT 10 MB · WebP 100 KB"
  switch (reason) {
    case "too_large": {
      if (details?.maxBytes) {
        const cap = formatAttachmentBytes(details.maxBytes, locale)
        return ar
          ? `حجم الملف يتجاوز الحد المسموح (${cap}). الحدود المعتمدة: ${limitsSummary}`
          : `File exceeds the maximum allowed size (${cap}). Server limits: ${limitsSummary}`
      }
      return ar
        ? `حجم الملف أكبر من الحد المسموح. ${limitsSummary}`
        : `File exceeds allowed size limit. ${limitsSummary}`
    }
    case "empty_file":
      return ar
        ? "الملف فارغ ولا يمكن إرساله."
        : "The selected file is empty and cannot be sent."
    case "unsupported_type":
      return ar
        ? `صيغة الملف غير مدعومة. الصيغ المقبولة: ${limitsSummary}`
        : `Unsupported file format. Accepted: ${limitsSummary}`
    case "invalid_signature":
      return ar
        ? "محتوى الملف لا يطابق ترميز الصيغة المعلنة وتم رفضه لحماية النظام (لا يتم تغيير الامتداد لتجاوز الفحص)."
        : "File binary signature does not match its declared MIME type and was rejected for security."
    case "unauthorized":
      return ar
        ? "غير مصرح بعرض أو تنزيل هذا المرفق."
        : "You are not authorized to view or download this attachment."
    case "cancelled":
      return ar
        ? "تم إلغاء عملية الرفع/التنزيل."
        : "Transfer cancelled."
    default:
      return ar
        ? "تعذّر تحميل أو فتح المرفق حاليًا. قد تكون صلاحيته انتهت أو انقطع الاتصال."
        : "Could not load or open attachment. It may be expired or the connection dropped."
  }
}

/**
 * Strictly gates authorized media URLs (`MOB-049 & MOB-061 AC`: unauthorized staff/customers
 * NEVER receive or load media URLs; hidden messages are blocked).
 */
export function resolveAuthorizedWhatsAppMediaAccess(params: {
  baseUrl: string
  isAuthorizedStaff: boolean
  denied: boolean
  conversationId: string
  message: Pick<WhatsAppMessageItem, "messageId" | "kind">
}):
  | { allowed: true; url: string; mediaKind: WhatsAppAttachmentKind }
  | { allowed: false; url: null; reason: "unauthorized" | "hidden" | "not_media" } {
  if (!params.isAuthorizedStaff || params.denied) {
    return { allowed: false, url: null, reason: "unauthorized" }
  }
  if (params.message.kind === "hidden") {
    return { allowed: false, url: null, reason: "hidden" }
  }
  const kind = params.message.kind
  if (
    kind !== "image" &&
    kind !== "video" &&
    kind !== "sticker" &&
    kind !== "audio" &&
    kind !== "document"
  ) {
    return { allowed: false, url: null, reason: "not_media" }
  }
  if (
    !params.conversationId.trim() ||
    !Number.isSafeInteger(params.message.messageId) ||
    params.message.messageId <= 0
  ) {
    return { allowed: false, url: null, reason: "not_media" }
  }
  const cleanBase = params.baseUrl.replace(/\/+$/, "")
  const queryKey = kind === "audio" ? "audio" : "media"
  return {
    allowed: true,
    mediaKind: kind,
    url: `${cleanBase}/api/admin/whatsapp/conversations/${encodeURIComponent(
      params.conversationId,
    )}?${queryKey}=${encodeURIComponent(String(params.message.messageId))}`,
  }
}

// ── Deterministic Binary Sample Builders (Tests & Isolated Preview ONLY) ─────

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

export function createSampleValidLegacyOfficeBytes(totalBytes = 1024): Uint8Array {
  const buf = new Uint8Array(Math.max(32, totalBytes))
  for (let i = 0; i < OLE2_MAGIC.length; i++) buf[i] = OLE2_MAGIC[i]!
  return buf
}

export function createSampleValidMp4VideoBytes(totalBytes = 4096): Uint8Array {
  const buf = new Uint8Array(Math.max(32, totalBytes))
  buf[3] = 24
  const head = "ftypisom\x00\x00\x02\x00isommp42"
  for (let i = 0; i < head.length; i++) buf[4 + i] = head.charCodeAt(i)
  return buf
}

export function createSampleValid3gpVideoBytes(totalBytes = 4096): Uint8Array {
  const buf = new Uint8Array(Math.max(32, totalBytes))
  buf[3] = 20
  const head = "ftyp3gp4\x00\x00\x02\x003gp4"
  for (let i = 0; i < head.length; i++) buf[4 + i] = head.charCodeAt(i)
  return buf
}

export function createSampleValidWebpStickerBytes(totalBytes = 24_576): Uint8Array {
  const buf = new Uint8Array(Math.max(32, totalBytes))
  const riff = "RIFF"
  const webp = "WEBP"
  for (let i = 0; i < 4; i++) buf[i] = riff.charCodeAt(i)
  for (let i = 0; i < 4; i++) buf[8 + i] = webp.charCodeAt(i)
  return buf
}

export function createSampleValidMp3Bytes(totalBytes = 2048, useFrameSync = false): Uint8Array {
  const buf = new Uint8Array(Math.max(32, totalBytes))
  if (useFrameSync) {
    buf[0] = 0xff
    buf[1] = 0xfb // 0xFB & 0xE0 === 0xE0 (MPEG1 Layer 3 sync)
    buf[2] = 0x90
  } else {
    buf[0] = 0x49 // I
    buf[1] = 0x44 // D
    buf[2] = 0x33 // 3
    buf[3] = 0x03
  }
  return buf
}

export function createSampleValidAacBytes(totalBytes = 2048): Uint8Array {
  const buf = new Uint8Array(Math.max(32, totalBytes))
  buf[0] = 0xff
  buf[1] = 0xf1 // ADTS MPEG-4 AAC: 0xF1 & 0xF6 === 0xF0
  return buf
}

export function createSampleValidAmrBytes(totalBytes = 2048): Uint8Array {
  const buf = new Uint8Array(Math.max(32, totalBytes))
  const head = "#!AMR\n"
  for (let i = 0; i < head.length; i++) buf[i] = head.charCodeAt(i)
  return buf
}

// ── Upload Controller with Real Progress, Cancellation & Zero Auto-Retry ─────

export interface WhatsAppAttachmentUploadParams {
  conversationId: string
  bytes: Uint8Array
  mimeType: WhatsAppAttachmentMimeType
  filename: string
  key: string
  lastMessageId: number
  quoteMessageId?: number
  signal?: AbortSignal
  onProgress?: (progress: WhatsAppTransferProgress) => void
}

export interface WhatsAppAttachmentSubmissionResult {
  outcome: WhatsAppReplyOutcomeCode | "cancelled"
  key: string
  shouldClearAttachment: boolean
  shouldClearQuote: boolean
  autoRetried: false
}

/**
 * Single-flight WhatsApp attachment upload controller (`MOB-049 & MOB-061`):
 * - Checks `canReply` / `replyUntil` / `state` / pending-send BEFORE uploading.
 * - Re-validates binary container magic bytes & exact size cap BEFORE uploading.
 * - Forwards real `onProgress` callbacks and `AbortSignal` cancellation cleanly.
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
    signal?: AbortSignal
    onProgress?: (progress: WhatsAppTransferProgress) => void
  }): Promise<
    | WhatsAppAttachmentSubmissionResult
    | { blocked: WhatsAppReplyBlockReason }
    | {
        invalid: "busy" | WhatsAppAttachmentValidationFailure
        details?: { kind?: WhatsAppAttachmentKind; maxBytes?: number; sizeBytes?: number }
      }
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
    if (!check.valid) {
      return {
        invalid: check.reason,
        details: getWhatsAppAttachmentLimitForMime(params.attachment.mimeType),
      }
    }

    const latestMessageId = params.detail.messages[0]?.messageId ?? 0
    if (latestMessageId <= 0) return { blocked: "expired" }

    const key =
      params.keyOverride && isValidWhatsAppReplyUuid(params.keyOverride)
        ? params.keyOverride
        : generateWhatsAppReplyUuid()

    this.inflight = true
    let outcome: WhatsAppReplyOutcomeCode | "cancelled" = "unknown"
    try {
      const response = await this.transport({
        conversationId: params.detail.id,
        bytes: check.attachment.bytes,
        mimeType: check.attachment.mimeType,
        filename: check.attachment.sanitizedName,
        key,
        lastMessageId: latestMessageId,
        quoteMessageId: params.quote?.messageId,
        signal: params.signal,
        onProgress: params.onProgress,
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
      const isAbort =
        Boolean(params.signal?.aborted) ||
        (err && typeof err === "object" && "code" in err && (err as { code?: string }).code === "aborted") ||
        (err instanceof Error && err.name === "AbortError")
      if (isAbort) {
        outcome = "cancelled"
      } else {
        const status =
          err && typeof err === "object" && "httpStatus" in err
            ? Number((err as { httpStatus?: unknown }).httpStatus)
            : 0
        outcome = status === 403 || status === 404 ? "denied" : "unknown"
      }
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
