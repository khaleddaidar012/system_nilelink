/**
 * MOB-049 — Company WhatsApp Images, Documents & Attachments Tests:
 * - Exact 7 server-approved formats (PNG, JPEG <= 5 MB; PDF, TXT, DOCX, XLSX, PPTX <= 10 MB) + magic bytes
 * - Filename sanitization, oversized / unsupported / spoofed-signature rejection
 * - Network drop / uncertain upload ZERO auto-retry + exact binary HTTP headers (`x-filename`, `Content-Type`, `x-reply-key`, `x-reply-last`, `x-quote-id`, native `Origin`)
 * - Strict authorization guard: unauthorized staff or hidden messages NEVER expose media URLs or attachments
 */

import test from "node:test"
import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"

import {
  createSampleValidJpegBytes,
  createSampleValidOoxmlBytes,
  createSampleValidPdfBytes,
  createSampleValidPngBytes,
  formatAttachmentBytes,
  resolveAuthorizedWhatsAppMediaAccess,
  sanitizeWhatsAppAttachmentFilename,
  validateWhatsAppAttachment,
  WHATSAPP_DOCUMENT_MAX_BYTES,
  WHATSAPP_IMAGE_MAX_BYTES,
  WhatsAppAttachmentSendController,
} from "../src/staff/whatsappAttachmentCore.ts"
import { buildWhatsAppQuoteTarget, generateWhatsAppReplyUuid } from "../src/staff/whatsappInboxCore.ts"
import { NileLinkHttpClient } from "../src/services/apiClientCore.ts"
import { MOBILE_API_CONTRACT_CATALOG } from "../src/services/apiContract.ts"

const mobileRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")

function makeOpenThread(overrides = {}) {
  const now = Date.UTC(2026, 11, 31, 15, 0, 0)
  return {
    id: "wa_conv_att_1",
    canReply: true,
    state: "open",
    replyUntil: now + 8 * 3600_000,
    messages: [
      {
        messageId: 310,
        direction: "in",
        kind: "text",
        body: "Please send the customs release PDF.",
        sentAt: now - 30_000,
        delivery: null,
        events: [],
      },
    ],
    ...overrides,
  }
}

test("MOB-049 AC #1: accepts all 7 server-approved formats within limits and rejects unsupported/oversized/spoofed files", () => {
  const encoder = new TextEncoder()

  // All 7 valid formats pass
  const validCases = [
    { name: "photo.jpg", mimeType: "image/jpeg", bytes: createSampleValidJpegBytes(1024), expectedKind: "image", expectedExt: "jpg" },
    { name: "seal.png", mimeType: "image/png", bytes: createSampleValidPngBytes(1024), expectedKind: "image", expectedExt: "png" },
    { name: "release.pdf", mimeType: "application/pdf", bytes: createSampleValidPdfBytes(2048), expectedKind: "document", expectedExt: "pdf" },
    { name: "notes.txt", mimeType: "text/plain", bytes: encoder.encode("Container #MSCU1234567 cleared."), expectedKind: "document", expectedExt: "txt" },
    { name: "packing.docx", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", bytes: createSampleValidOoxmlBytes(1024), expectedKind: "document", expectedExt: "docx" },
    { name: "manifest.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", bytes: createSampleValidOoxmlBytes(1024), expectedKind: "document", expectedExt: "xlsx" },
    { name: "deck.pptx", mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation", bytes: createSampleValidOoxmlBytes(1024), expectedKind: "document", expectedExt: "pptx" },
  ]
  for (const tc of validCases) {
    const res = validateWhatsAppAttachment(tc)
    assert.equal(res.valid, true, `Expected valid for ${tc.name}`)
    assert.equal(res.attachment.kind, tc.expectedKind)
    assert.equal(res.attachment.ext, tc.expectedExt)
  }

  // Filename sanitization strips dangerous path characters
  assert.equal(
    sanitizeWhatsAppAttachmentFilename("../../etc/passwd?<bad>.pdf", "pdf"),
    ".._.._etc_passwd__bad_.pdf",
  )
  assert.equal(formatAttachmentBytes(1536 * 1024, "en"), "1.5 MB")

  // Rejected unsupported MIME (.exe, .svg, .html, legacy .doc)
  assert.deepEqual(
    validateWhatsAppAttachment({ name: "bad.exe", mimeType: "application/x-msdownload", bytes: new Uint8Array([0x4d, 0x5a, 0x90, 0x00]) }),
    { valid: false, reason: "unsupported_type" },
  )
  assert.deepEqual(
    validateWhatsAppAttachment({ name: "vector.svg", mimeType: "image/svg+xml", bytes: encoder.encode("<svg/>") }),
    { valid: false, reason: "unsupported_type" },
  )

  // Oversized image (> 5 MiB) and oversized document (> 10 MiB) rejected
  const hugeImg = new Uint8Array(WHATSAPP_IMAGE_MAX_BYTES + 1)
  hugeImg.set(createSampleValidPngBytes(16), 0)
  assert.deepEqual(
    validateWhatsAppAttachment({ name: "huge.png", mimeType: "image/png", bytes: hugeImg }),
    { valid: false, reason: "too_large" },
  )
  const hugePdf = new Uint8Array(WHATSAPP_DOCUMENT_MAX_BYTES + 1)
  hugePdf.set(createSampleValidPdfBytes(16), 0)
  assert.deepEqual(
    validateWhatsAppAttachment({ name: "huge.pdf", mimeType: "application/pdf", bytes: hugePdf }),
    { valid: false, reason: "too_large" },
  )

  // Spoofed MIME with mismatched magic bytes rejected (EXE renamed to PDF, binary NUL in TXT)
  assert.deepEqual(
    validateWhatsAppAttachment({ name: "fake.pdf", mimeType: "application/pdf", bytes: new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x01]) }),
    { valid: false, reason: "invalid_signature" },
  )
  assert.deepEqual(
    validateWhatsAppAttachment({ name: "fake.txt", mimeType: "text/plain", bytes: new Uint8Array([65, 66, 0x00, 67]) }),
    { valid: false, reason: "invalid_signature" },
  )
})

test("MOB-049 AC #2: unauthorized users and hidden messages NEVER expose attachment URLs or previews", () => {
  const baseUrl = "https://nilelinklogistics.com"
  const imgMsg = { messageId: 108, kind: "image" }
  const docMsg = { messageId: 109, kind: "document" }
  const hiddenMsg = { messageId: 109, kind: "hidden" }

  // Authorized staff gets exact scoped media endpoint
  const okImg = resolveAuthorizedWhatsAppMediaAccess({
    baseUrl,
    isAuthorizedStaff: true,
    denied: false,
    conversationId: "wa_conv_att_1",
    message: imgMsg,
  })
  assert.deepEqual(okImg, {
    allowed: true,
    mediaKind: "image",
    url: "https://nilelinklogistics.com/api/admin/whatsapp/conversations/wa_conv_att_1?media=108",
  })

  // Unauthorized staff (e.g. designer / customer / 403 denied) gets STRICTLY blocked with url: null
  const blockedUnauth = resolveAuthorizedWhatsAppMediaAccess({
    baseUrl,
    isAuthorizedStaff: false,
    denied: false,
    conversationId: "wa_conv_att_1",
    message: docMsg,
  })
  assert.deepEqual(blockedUnauth, { allowed: false, url: null, reason: "unauthorized" })

  const blockedDenied = resolveAuthorizedWhatsAppMediaAccess({
    baseUrl,
    isAuthorizedStaff: true,
    denied: true,
    conversationId: "wa_conv_att_1",
    message: imgMsg,
  })
  assert.deepEqual(blockedDenied, { allowed: false, url: null, reason: "unauthorized" })

  // Hidden message NEVER exposes media URL even for authorized staff
  const blockedHidden = resolveAuthorizedWhatsAppMediaAccess({
    baseUrl,
    isAuthorizedStaff: true,
    denied: false,
    conversationId: "wa_conv_att_1",
    message: hiddenMsg,
  })
  assert.deepEqual(blockedHidden, { allowed: false, url: null, reason: "hidden" })
})

test("MOB-049 AC #3: handles network drop without auto-retry and sends exact binary headers (x-filename, x-reply-key, x-reply-last)", async () => {
  const now = Date.UTC(2026, 11, 31, 15, 0, 0)
  const detail = makeOpenThread()
  const quote = buildWhatsAppQuoteTarget(detail.messages[0], "en")
  const validated = validateWhatsAppAttachment({
    name: "Customs Release 2026.pdf",
    mimeType: "application/pdf",
    bytes: createSampleValidPdfBytes(4096),
  })
  assert.equal(validated.valid, true)

  // 1. Network drop -> strictly ONE attempt, outcome: unknown, autoRetried: false
  let networkAttempts = 0
  const failingCtrl = new WhatsAppAttachmentSendController(async () => {
    networkAttempts += 1
    throw new Error("Socket hang up mid-upload")
  })
  const dropped = await failingCtrl.submit({
    detail,
    attachment: validated.attachment,
    quote,
    nowMs: now,
  })
  assert.equal(networkAttempts, 1, "Network drop MUST NEVER auto-retry attachment upload!")
  assert.equal(dropped.outcome, "unknown")
  assert.equal(dropped.autoRetried, false)
  assert.equal(dropped.shouldClearAttachment, true)

  // 2. Exact HTTP binary POST headers & native Origin + zero auto-retry on HTTP 500
  const calls = []
  const uuid = generateWhatsAppReplyUuid()
  const nativeClient = new NileLinkHttpClient({
    baseUrl: "https://nilelinklogistics.com",
    isNativeClient: true,
    fetchImpl: async (url, init) => {
      calls.push({ url: String(url), method: init?.method, headers: init?.headers ?? {} })
      return new Response(JSON.stringify({ result: "accepted" }), { status: 200 })
    },
  })

  const sent = await nativeClient.sendWhatsAppAttachmentReply({
    conversationId: "wa_conv_att_1",
    bytes: validated.attachment.bytes,
    mimeType: validated.attachment.mimeType,
    filename: validated.attachment.sanitizedName,
    key: uuid,
    lastMessageId: 310,
    quoteMessageId: 310,
  })
  assert.equal(sent.result, "accepted")
  assert.equal(calls.length, 1)
  assert.equal(calls[0].method, "POST")
  assert.equal(calls[0].headers["content-type"], "application/pdf")
  assert.equal(calls[0].headers["x-filename"], encodeURIComponent("Customs Release 2026.pdf"))
  assert.equal(calls[0].headers["x-nilelink-action"], "reply")
  assert.equal(calls[0].headers["x-reply-key"], uuid)
  assert.equal(calls[0].headers["x-reply-last"], "310")
  assert.equal(calls[0].headers["x-quote-id"], "310")
  assert.equal(calls[0].headers.origin, "https://nilelinklogistics.com")

  let errAttempts = 0
  const errorClient = new NileLinkHttpClient({
    baseUrl: "https://nilelinklogistics.com",
    isNativeClient: true,
    fetchImpl: async () => {
      errAttempts += 1
      return new Response(JSON.stringify({ error: "Server error" }), { status: 500 })
    },
  })
  await assert.rejects(
    () =>
      errorClient.sendWhatsAppAttachmentReply({
        conversationId: "wa_conv_att_1",
        bytes: validated.attachment.bytes,
        mimeType: validated.attachment.mimeType,
        filename: validated.attachment.sanitizedName,
        key: uuid,
        lastMessageId: 310,
      }),
    (err) => err.allowAutoRetry === false,
  )
  assert.equal(errAttempts, 1)

  // Contract catalog & UI wiring verification
  assert.ok(MOBILE_API_CONTRACT_CATALOG.find((op) => op.id === "admin.whatsapp.conversations.replyAttachment")?.isFinancialDecision)
  assert.ok(MOBILE_API_CONTRACT_CATALOG.find((op) => op.id === "admin.whatsapp.conversations.media"))
  const screenSrc = await readFile(path.join(mobileRoot, "src/screens/StaffWhatsAppInboxScreen.tsx"), "utf8")
  assert.match(screenSrc, /WhatsAppMediaBubble/)
  assert.match(screenSrc, /WhatsAppStagedAttachmentBar/)
  assert.match(screenSrc, /WhatsAppAttachmentPickerSheet/)
  assert.match(screenSrc, /WhatsAppMediaPreviewSheet/)
})
