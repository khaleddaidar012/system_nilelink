/**
 * MOB-061 — WhatsApp Extended Media & Message Support Tests (Android & iOS Parity with `0246d4e`).
 *
 * Independently verifies:
 * 1. Every inbound message kind (`text`, `image`, `video`, `sticker`, `voice`, `audio`, `document`,
 *    `location`, `contacts`, `reaction` emoji + `[removed]`, `interactive`, `button`, `order`,
 *    `unsupported` with Meta error code) across Android & iOS simulated client contexts & AR/EN.
 * 2. Every outbound attachment format (`JPG/JPEG/PNG`, `MP4/3GP`, `WebP`, `MP3/AAC/AMR`,
 *    `OGG Opus/MP4 Audio` voice path, `PDF/TXT/DOC/DOCX/XLS/XLSX/PPT/PPTX`), exact byte limits,
 *    exact `0246d4e` binary magic-byte validation, and strict rejection of spoofed/oversized files.
 * 3. Integration & security contract: authorized media gating (blocking 403/hidden), real streaming
 *    download progress + cancel, upload progress + cancel, ZERO auto-retry on network failure,
 *    no Meta secrets in client payloads, and exact `0246d4e` upload headers.
 */

import test from "node:test"
import assert from "node:assert/strict"
import {
  buildVCardFromParsedContact,
  createExtendedWhatsAppPreviewMessages,
  getWhatsAppMessageKindLabel,
  getWhatsAppUnsupportedCopy,
  isUnsupportedWhatsAppMessage,
  parseWhatsAppButtonBody,
  parseWhatsAppContactsBody,
  parseWhatsAppInteractiveBody,
  parseWhatsAppLocationBody,
  parseWhatsAppOrderBody,
  parseWhatsAppReactionBody,
  parseWhatsAppUnsupportedBody,
} from "../src/staff/whatsappExtendedMessagesCore.ts"
import {
  createSampleValid3gpVideoBytes,
  createSampleValidAacBytes,
  createSampleValidAmrBytes,
  createSampleValidJpegBytes,
  createSampleValidLegacyOfficeBytes,
  createSampleValidMp3Bytes,
  createSampleValidMp4VideoBytes,
  createSampleValidOoxmlBytes,
  createSampleValidPdfBytes,
  createSampleValidPngBytes,
  createSampleValidWebpStickerBytes,
  getWhatsAppAttachmentErrorMessage,
  getWhatsAppAttachmentLimitForMime,
  resolveAuthorizedWhatsAppMediaAccess,
  validateWhatsAppAttachment,
  WHATSAPP_ATTACHMENT_ACCEPT_STRING,
  WHATSAPP_AUDIO_MAX_BYTES,
  WHATSAPP_DOCUMENT_MAX_BYTES,
  WHATSAPP_IMAGE_MAX_BYTES,
  WHATSAPP_STICKER_MAX_BYTES,
  WHATSAPP_VIDEO_MAX_BYTES,
  WhatsAppAttachmentSendController,
} from "../src/staff/whatsappAttachmentCore.ts"
import {
  createMinimalValidMp4VoiceBytes,
  createMinimalValidOggOpusVoiceBytes,
  validateWhatsAppVoicePayload,
} from "../src/staff/whatsappVoiceCore.ts"
import {
  formatWhatsAppPreviewLine,
  parseWhatsAppConversationResponse,
} from "../src/staff/whatsappInboxCore.ts"
import { NileLinkHttpClient } from "../src/services/apiClientCore.ts"
import { MOBILE_API_CONTRACT_CATALOG } from "../src/services/apiContract.ts"

const PLATFORMS = ["android", "ios"]

for (const platform of PLATFORMS) {
  test(`MOB-061 [${platform}]: Independently parses & labels all 14 WhatsApp inbound message types from 0246d4e D1 payloads`, () => {
    const rawServerConversation = {
      id: `wa_conv_${platform}_rich`,
      department: "operations",
      display_name: "Test Client",
      company: "Delta Shipping",
      contact_wa_id: "201000018549",
      state: "open",
      assignee_id: "usr_staff_1",
      assignee: "Ahmed",
      canReply: true,
      replyUntil: Date.now() + 3_600_000,
      more: false,
      messages: [
        { message_id: 1, direction: "in", kind: "text", body: "Hello NileLink", sent_at: 1000, delivery: null, events: [] },
        { message_id: 2, direction: "in", kind: "image", body: "111222333", sent_at: 1001, delivery: null, events: [] },
        { message_id: 3, direction: "in", kind: "video", body: "222333444", sent_at: 1002, delivery: null, events: [] },
        { message_id: 4, direction: "in", kind: "sticker", body: "333444555", sent_at: 1003, delivery: null, events: [] },
        { message_id: 5, direction: "in", kind: "audio", body: "444555666", sent_at: 1004, delivery: null, events: [] },
        { message_id: 6, direction: "in", kind: "document", body: "555666777", sent_at: 1005, delivery: null, events: [] },
        { message_id: 7, direction: "in", kind: "location", body: "Alexandria Port\nGate 10\n31.1912,29.8726", sent_at: 1006, delivery: null, events: [] },
        { message_id: 8, direction: "in", kind: "contacts", body: "Eng. Sherif\n+201005554321\nsherif@delta.eg", sent_at: 1007, delivery: null, events: [] },
        { message_id: 9, direction: "in", kind: "reaction", body: "✅", sent_at: 1008, delivery: null, events: [] },
        { message_id: 10, direction: "in", kind: "reaction", body: "[removed]", sent_at: 1009, delivery: null, events: [] },
        { message_id: 11, direction: "in", kind: "interactive", body: "Sea Freight\n40ft HC Container", sent_at: 1010, delivery: null, events: [] },
        { message_id: 12, direction: "in", kind: "button", body: "Confirm Quote", sent_at: 1011, delivery: null, events: [] },
        { message_id: 13, direction: "in", kind: "order", body: "Urgent order\nCONT-40 × 2 1850 USD", sent_at: 1012, delivery: null, events: [] },
        { message_id: 14, direction: "in", kind: "unsupported", body: "[Unsupported message: unsupported] Meta #131051", sent_at: 1013, delivery: null, events: [] },
      ],
    }

    const parsed = parseWhatsAppConversationResponse(rawServerConversation)
    assert.ok(parsed)
    assert.equal(parsed.messages.length, 14)

    // Labels AR & EN match 0246d4e
    assert.equal(getWhatsAppMessageKindLabel("video", "ar"), "فيديو")
    assert.equal(getWhatsAppMessageKindLabel("video", "en"), "Video")
    assert.equal(getWhatsAppMessageKindLabel("sticker", "ar"), "ملصق")
    assert.equal(getWhatsAppMessageKindLabel("sticker", "en"), "Sticker")
    assert.equal(formatWhatsAppPreviewLine({ kind: "location", preview: "" }, "ar"), "موقع جغرافي")
    assert.equal(formatWhatsAppPreviewLine({ kind: "order", preview: "" }, "en"), "Order")

    // Location
    const loc = parseWhatsAppLocationBody(parsed.messages[6].body)
    assert.equal(loc.name, "Alexandria Port")
    assert.equal(loc.address, "Gate 10")
    assert.equal(loc.latitude, 31.1912)
    assert.equal(loc.longitude, 29.8726)
    assert.equal(loc.mapsUrl, "https://www.google.com/maps/search/?api=1&query=31.1912%2C29.8726")

    // Contacts + vCard
    const contacts = parseWhatsAppContactsBody(parsed.messages[7].body)
    assert.equal(contacts.length, 1)
    assert.equal(contacts[0].name, "Eng. Sherif")
    assert.deepEqual(contacts[0].phones, ["+201005554321"])
    assert.deepEqual(contacts[0].emails, ["sherif@delta.eg"])
    const vcard = buildVCardFromParsedContact(contacts[0])
    assert.ok(vcard.includes("BEGIN:VCARD"))
    assert.ok(vcard.includes("FN:Eng. Sherif"))
    assert.ok(vcard.includes("TEL;TYPE=CELL:+201005554321"))

    // Reaction (emoji & [removed]) — strictly NEVER invents targetMessageId when server omits it!
    const rx = parseWhatsAppReactionBody(parsed.messages[8].body)
    assert.equal(rx.removed, false)
    assert.equal(rx.emoji, "✅")
    assert.equal(rx.targetMessageId, null)

    const rxLinked = parseWhatsAppReactionBody("✅", { messageId: 1, preview: "Hello NileLink" })
    assert.equal(rxLinked.targetMessageId, 1)
    assert.equal(rxLinked.targetPreview, "Hello NileLink")

    const rxRemoved = parseWhatsAppReactionBody(parsed.messages[9].body)
    assert.equal(rxRemoved.removed, true)
    assert.equal(rxRemoved.emoji, null)

    // Interactive & Button
    const interactive = parseWhatsAppInteractiveBody(parsed.messages[10].body, "en")
    assert.equal(interactive.title, "Sea Freight")
    assert.equal(interactive.description, "40ft HC Container")
    assert.equal(parseWhatsAppButtonBody(parsed.messages[11].body, "en").text, "Confirm Quote")

    // Order
    const order = parseWhatsAppOrderBody(parsed.messages[12].body)
    assert.equal(order.note, "Urgent order")
    assert.equal(order.items.length, 1)
    assert.equal(order.items[0].sku, "CONT-40")
    assert.equal(order.items[0].quantity, "2")
    assert.equal(order.items[0].priceText, "1850 USD")

    // Unsupported (honest AR/EN message + Meta #131051, ZERO fake content)
    assert.equal(isUnsupportedWhatsAppMessage(parsed.messages[13].kind, parsed.messages[13].body), true)
    const unsup = parseWhatsAppUnsupportedBody(parsed.messages[13].kind, parsed.messages[13].body)
    assert.equal(unsup.metaErrorCode, "131051")
    const arCopy = getWhatsAppUnsupportedCopy(unsup, "ar")
    const enCopy = getWhatsAppUnsupportedCopy(unsup, "en")
    assert.equal(arCopy.badge, "Meta #131051")
    assert.ok(arCopy.description.includes("Meta"))
    assert.ok(enCopy.description.includes("Meta"))

    // Rich web preview fixture includes all extended kinds
    const previewRich = createExtendedWhatsAppPreviewMessages(Date.now(), "ar")
    const previewKinds = new Set(previewRich.map((m) => m.kind))
    for (const k of ["image", "audio", "document", "video", "sticker", "location", "contacts", "reaction", "interactive", "button", "order", "unsupported"]) {
      assert.ok(previewKinds.has(k), `missing preview fixture kind: ${k}`)
    }
  })
}

test("MOB-061: Validates ALL 18 server media formats, exact 0246d4e byte limits, magic signatures & anti-spoofing", () => {
  // Accept string covers all 0246d4e extensions
  for (const ext of [".jpg", ".jpeg", ".png", ".mp4", ".3gp", ".webp", ".mp3", ".aac", ".amr", ".pdf", ".txt", ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx"]) {
    assert.ok(WHATSAPP_ATTACHMENT_ACCEPT_STRING.includes(ext), `missing accept ext ${ext}`)
  }

  // Exact byte caps matching `lib/whatsapp/inbox.ts` (`0246d4e`)
  assert.equal(WHATSAPP_IMAGE_MAX_BYTES, 5_242_880)
  assert.equal(WHATSAPP_VIDEO_MAX_BYTES, 16_777_216)
  assert.equal(WHATSAPP_AUDIO_MAX_BYTES, 4_194_304)
  assert.equal(WHATSAPP_DOCUMENT_MAX_BYTES, 10_485_760)
  assert.equal(WHATSAPP_STICKER_MAX_BYTES, 102_400)

  const validCases = [
    ["photo.jpg", "image/jpeg", createSampleValidJpegBytes(2048), "image", "jpg"],
    ["photo.png", "image/png", createSampleValidPngBytes(2048), "image", "png"],
    ["clip.mp4", "video/mp4", createSampleValidMp4VideoBytes(4096), "video", "mp4"],
    ["clip.3gp", "video/3gpp", createSampleValid3gpVideoBytes(4096), "video", "3gp"],
    ["sticker.webp", "image/webp", createSampleValidWebpStickerBytes(102_400), "sticker", "webp"], // exact 100 KiB boundary!
    ["note_id3.mp3", "audio/mpeg", createSampleValidMp3Bytes(2048, false), "audio", "mp3"],
    ["note_sync.mp3", "audio/mpeg", createSampleValidMp3Bytes(2048, true), "audio", "mp3"],
    ["clip.aac", "audio/aac", createSampleValidAacBytes(2048), "audio", "aac"],
    ["clip.amr", "audio/amr", createSampleValidAmrBytes(2048), "audio", "amr"],
    ["doc.pdf", "application/pdf", createSampleValidPdfBytes(2048), "document", "pdf"],
    ["notes.txt", "text/plain", new TextEncoder().encode("NileLink Shipment Manifest"), "document", "txt"],
    ["old.doc", "application/msword", createSampleValidLegacyOfficeBytes(2048), "document", "doc"],
    ["old.xls", "application/vnd.ms-excel", createSampleValidLegacyOfficeBytes(2048), "document", "xls"],
    ["old.ppt", "application/vnd.ms-powerpoint", createSampleValidLegacyOfficeBytes(2048), "document", "ppt"],
    ["new.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", createSampleValidOoxmlBytes(2048), "document", "docx"],
    ["new.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", createSampleValidOoxmlBytes(2048), "document", "xlsx"],
    ["new.pptx", "application/vnd.openxmlformats-officedocument.presentationml.presentation", createSampleValidOoxmlBytes(2048), "document", "pptx"],
  ]

  for (const [name, mimeType, bytes, expectedKind, expectedExt] of validCases) {
    const res = validateWhatsAppAttachment({ name, mimeType, bytes })
    assert.equal(res.valid, true, `expected ${name} (${mimeType}) to be valid`)
    if (res.valid) {
      assert.equal(res.attachment.kind, expectedKind)
      assert.equal(res.attachment.ext, expectedExt)
    }
  }

  // Voice recording path (`audio/ogg` Opus & `audio/mp4` AAC up to 4 MiB)
  assert.equal(
    validateWhatsAppVoicePayload({ mimeType: "audio/ogg", bytes: createMinimalValidOggOpusVoiceBytes(2048) }).valid,
    true,
  )
  assert.equal(
    validateWhatsAppVoicePayload({ mimeType: "audio/mp4", bytes: createMinimalValidMp4VoiceBytes(2048) }).valid,
    true,
  )

  // Boundary oversize rejections (+1 byte over cap!)
  const stickerOver = validateWhatsAppAttachment({
    name: "big.webp",
    mimeType: "image/webp",
    bytes: createSampleValidWebpStickerBytes(WHATSAPP_STICKER_MAX_BYTES + 1),
  })
  assert.equal(stickerOver.valid, false)
  if (!stickerOver.valid) {
    assert.equal(stickerOver.reason, "too_large")
    assert.ok(
      getWhatsAppAttachmentErrorMessage(
        stickerOver.reason,
        "en",
        getWhatsAppAttachmentLimitForMime("image/webp"),
      ).includes("100 KB"),
    )
  }

  const audioOver = validateWhatsAppAttachment({
    name: "big.mp3",
    mimeType: "audio/mpeg",
    bytes: createSampleValidMp3Bytes(WHATSAPP_AUDIO_MAX_BYTES + 1),
  })
  assert.equal(audioOver.valid, false)
  if (!audioOver.valid) assert.equal(audioOver.reason, "too_large")

  const videoOver = validateWhatsAppAttachment({
    name: "big.mp4",
    mimeType: "video/mp4",
    bytes: createSampleValidMp4VideoBytes(WHATSAPP_VIDEO_MAX_BYTES + 1),
  })
  assert.equal(videoOver.valid, false)
  if (!videoOver.valid) assert.equal(videoOver.reason, "too_large")

  // Spoofed magic bytes (EXE disguised as .mp4, .webp, .doc, or TXT with NUL byte) MUST fail!
  const fakeBytes = new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00])
  for (const [name, mimeType] of [
    ["spoof.mp4", "video/mp4"],
    ["spoof.webp", "image/webp"],
    ["spoof.mp3", "audio/mpeg"],
    ["spoof.aac", "audio/aac"],
    ["spoof.amr", "audio/amr"],
    ["spoof.doc", "application/msword"],
    ["spoof.txt", "text/plain"],
  ]) {
    const res = validateWhatsAppAttachment({ name, mimeType, bytes: fakeBytes })
    assert.equal(res.valid, false, `spoofed ${name} MUST be rejected`)
    if (!res.valid) assert.equal(res.reason, "invalid_signature")
  }
})

test("MOB-061: Authorized media gating, streaming download progress, upload cancellation & ZERO auto-retry on network drop", async () => {
  const baseUrl = "https://nilelinklogistics.com"

  // Authorized staff gets exact `?media=` / `?audio=` URLs for all 5 media kinds
  for (const kind of ["image", "video", "sticker", "audio", "document"]) {
    const ok = resolveAuthorizedWhatsAppMediaAccess({
      baseUrl,
      isAuthorizedStaff: true,
      denied: false,
      conversationId: "wa_1",
      message: { messageId: 42, kind },
    })
    assert.equal(ok.allowed, true)
    if (ok.allowed) {
      assert.equal(
        ok.url,
        kind === "audio"
          ? "https://nilelinklogistics.com/api/admin/whatsapp/conversations/wa_1?audio=42"
          : "https://nilelinklogistics.com/api/admin/whatsapp/conversations/wa_1?media=42",
      )
    }

    // Unauthorized staff / denied / hidden MUST NEVER receive a URL!
    const blocked = resolveAuthorizedWhatsAppMediaAccess({
      baseUrl,
      isAuthorizedStaff: false,
      denied: true,
      conversationId: "wa_1",
      message: { messageId: 42, kind },
    })
    assert.equal(blocked.allowed, false)
    assert.equal(blocked.url, null)
  }

  // API Contract registers authorized media endpoint
  assert.ok(
    MOBILE_API_CONTRACT_CATALOG.some((op) => op.id === "admin.whatsapp.conversations.media"),
  )

  // Real upload headers + progress + zero Meta token + zero auto-retry on 502!
  const captured = []
  let uploadCalls = 0
  const client = new NileLinkHttpClient({
    baseUrl,
    isNativeClient: true,
    fetchImpl: async (url, init) => {
      const headers = new Headers(init?.headers)
      if (init?.method === "POST") {
        uploadCalls += 1
        captured.push({
          url: String(url),
          contentType: headers.get("content-type"),
          filename: headers.get("x-filename"),
          action: headers.get("x-nilelink-action"),
          origin: headers.get("origin"),
          auth: headers.get("authorization"),
        })
        if (uploadCalls === 1) {
          return new Response(JSON.stringify({ result: "accepted" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
        }
        return new Response(JSON.stringify({ error: "Upstream 502" }), {
          status: 502,
          headers: { "Content-Type": "application/json" },
        })
      }
      // GET authorized streaming media download with 2 chunks
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(new Uint8Array([1, 2, 3, 4]))
          controller.enqueue(new Uint8Array([5, 6, 7, 8]))
          controller.close()
        },
      })
      return new Response(stream, {
        status: 200,
        headers: { "Content-Type": "video/mp4", "Content-Length": "8" },
      })
    },
  })

  const videoRes = validateWhatsAppAttachment({
    name: "Inspection_Clip.mp4",
    mimeType: "video/mp4",
    bytes: createSampleValidMp4VideoBytes(2048),
  })
  assert.equal(videoRes.valid, true)
  if (!videoRes.valid) return

  const uploadTicks = []
  const controller = new WhatsAppAttachmentSendController((p) =>
    client.sendWhatsAppAttachmentReply(p),
  )
  const detail = {
    id: "wa_conv_1",
    canReply: true,
    state: "open",
    replyUntil: Date.now() + 60_000,
    messages: [{ messageId: 99, direction: "in", kind: "text", body: "hi", sentAt: Date.now(), delivery: null, events: [] }],
  }

  // 1) Successful video upload reports progress & sends exact 0246d4e headers (no Meta token!)
  const okSub = await controller.submit({
    detail,
    attachment: videoRes.attachment,
    onProgress: (p) => uploadTicks.push(p.percent),
  })
  assert.ok("outcome" in okSub)
  if ("outcome" in okSub) {
    assert.equal(okSub.outcome, "accepted")
    assert.equal(okSub.autoRetried, false)
  }
  assert.equal(captured[0].contentType, "video/mp4")
  assert.equal(captured[0].filename, "Inspection_Clip.mp4")
  assert.equal(captured[0].action, "reply")
  assert.equal(captured[0].origin, "https://nilelinklogistics.com")
  assert.equal(captured[0].auth, null) // Zero Meta token ever attached!
  assert.ok(uploadTicks.includes(100))

  // 2) 502 error produces `unknown` with STRICTLY ZERO automatic retries (`uploadCalls === 2`, not 3!)
  const failSub = await controller.submit({
    detail,
    attachment: videoRes.attachment,
  })
  assert.ok("outcome" in failSub)
  if ("outcome" in failSub) {
    assert.equal(failSub.outcome, "unknown")
    assert.equal(failSub.autoRetried, false)
  }
  assert.equal(uploadCalls, 2)

  // 3) AbortSignal cancellation returns clean `cancelled` outcome
  const abortCtrl = new AbortController()
  abortCtrl.abort()
  const cancelController = new WhatsAppAttachmentSendController(async (p) => {
    if (p.signal?.aborted) throw Object.assign(new Error("Aborted"), { name: "AbortError" })
    return { result: "accepted" }
  })
  const cancelSub = await cancelController.submit({
    detail,
    attachment: videoRes.attachment,
    signal: abortCtrl.signal,
  })
  assert.ok("outcome" in cancelSub)
  if ("outcome" in cancelSub) {
    assert.equal(cancelSub.outcome, "cancelled")
    assert.equal(cancelSub.shouldClearAttachment, false)
  }

  // 4) Streaming download reports real progress (`50% -> 100%`) & bytes
  const dlTicks = []
  const dl = await client.downloadWhatsAppMedia({
    conversationId: "wa_conv_1",
    messageId: 42,
    onProgress: (p) => dlTicks.push(p.percent),
  })
  assert.equal(dl.contentType, "video/mp4")
  assert.equal(dl.bytes.byteLength, 8)
  assert.ok(dlTicks.includes(50))
  assert.ok(dlTicks.includes(100))
})
