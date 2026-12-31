/**
 * MOB-050 — Company WhatsApp Separate Correction, Hide-For-Me Only & Quick Cursor Emojis Tests.
 */

import test from "node:test"
import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"

import {
  applyHiddenWhatsAppMessageForMe,
  buildWhatsAppCorrectionPayload,
  buildWhatsAppCorrectionTarget,
  canCorrectWhatsAppMessage,
  canHideWhatsAppMessageForMe,
  getWhatsAppCorrectionDisclosure,
  getWhatsAppCorrectionMaxInputLength,
  getWhatsAppHideForMeDisclosure,
  insertWhatsAppEmojiAtSelection,
  WHATSAPP_MAX_REPLY_LENGTH,
  WHATSAPP_QUICK_EMOJIS,
} from "../src/staff/whatsappInboxCore.ts"
import { NileLinkHttpClient } from "../src/services/apiClientCore.ts"
import { MOBILE_API_CONTRACT_CATALOG } from "../src/services/apiContract.ts"

const mobileRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")

function makeDetail(overrides = {}) {
  const now = Date.UTC(2026, 11, 31, 16, 0, 0)
  return {
    id: "wa_conv_mob050",
    department: "operations",
    displayName: "Moaz El-Zanaty",
    company: "Zanaty Co.",
    contactWaId: "201000018549",
    state: "open",
    assigneeId: "usr_staff_me",
    assigneeName: "Ahmed Tarek",
    canReply: true,
    replyUntil: now + 6 * 3600_000,
    more: false,
    messages: [
      {
        messageId: 403,
        direction: "in",
        kind: "text",
        body: "Please confirm container count.",
        sentAt: now - 30_000,
        delivery: null,
        events: [],
      },
      {
        messageId: 402,
        direction: "out",
        kind: "text",
        body: "Total is 3 containers.",
        sentAt: now - 60_000,
        delivery: "delivered",
        events: [],
      },
      {
        messageId: 401,
        direction: "out",
        kind: "text",
        body: "Failed send",
        sentAt: now - 90_000,
        delivery: "failed",
        events: [],
      },
    ],
    ...overrides,
  }
}

test("MOB-050 AC #1: separate correction links to original with exact prefix and keeps original untouched", () => {
  const now = Date.UTC(2026, 11, 31, 16, 0, 0)
  const detail = makeDetail()

  // Eligible ONLY for confirmed outgoing text messages within 24h window
  assert.equal(canCorrectWhatsAppMessage(detail, detail.messages[1], now), true)
  assert.equal(canCorrectWhatsAppMessage(detail, detail.messages[0], now), false) // inbound
  assert.equal(canCorrectWhatsAppMessage(detail, detail.messages[2], now), false) // failed
  assert.equal(
    canCorrectWhatsAppMessage(detail, { messageId: 404, direction: "out", kind: "audio", delivery: "read" }, now),
    false,
  )
  assert.equal(
    canCorrectWhatsAppMessage(makeDetail({ replyUntil: now - 1000 }), detail.messages[1], now),
    false,
  )

  const target = buildWhatsAppCorrectionTarget(detail.messages[1])
  assert.equal(target.messageId, 402)
  assert.equal(target.originalBody, "Total is 3 containers.")

  // Exact Arabic & English prefixes
  assert.deepEqual(buildWhatsAppCorrectionPayload("الإجمالي 4 حاويات.", "ar"), {
    valid: true,
    fullText: "تصحيح: الإجمالي 4 حاويات.",
  })
  assert.deepEqual(buildWhatsAppCorrectionPayload("Total is 4 containers.", "en"), {
    valid: true,
    fullText: "Correction: Total is 4 containers.",
  })
  assert.deepEqual(buildWhatsAppCorrectionPayload("   ", "ar"), { valid: false, reason: "empty" })

  // Enforces 4096 total length including prefix
  const maxBody = getWhatsAppCorrectionMaxInputLength("en")
  assert.equal(buildWhatsAppCorrectionPayload("a".repeat(maxBody), "en").valid, true)
  assert.deepEqual(buildWhatsAppCorrectionPayload("a".repeat(maxBody + 1), "en"), {
    valid: false,
    reason: "too_long",
  })

  // Original message in thread remains 100% intact
  assert.equal(detail.messages[1].body, "Total is 3 containers.")
})

test("MOB-050 AC #2: hide-for-me-only hides locally via x-nilelink-action: hide without promising delete-for-everyone", async () => {
  const detail = makeDetail()
  assert.equal(canHideWhatsAppMessageForMe(detail.messages[1]), true)
  assert.equal(canHideWhatsAppMessageForMe({ messageId: 402, kind: "hidden" }), false)

  const updated = applyHiddenWhatsAppMessageForMe(detail, 402)
  assert.equal(updated.messages.find((m) => m.messageId === 402)?.kind, "hidden")
  assert.equal(updated.messages.find((m) => m.messageId === 402)?.body, "")
  // Original source object is not mutated
  assert.equal(detail.messages.find((m) => m.messageId === 402)?.kind, "text")

  // HTTP POST ?message=402 sends x-nilelink-action: hide + native approved Origin
  const calls = []
  const nativeClient = new NileLinkHttpClient({
    baseUrl: "https://nilelinklogistics.com",
    isNativeClient: true,
    fetchImpl: async (url, init) => {
      calls.push({ url: String(url), method: init?.method, headers: init?.headers ?? {} })
      return new Response(JSON.stringify({ ok: true }), { status: 200 })
    },
  })
  const res = await nativeClient.hideWhatsAppMessageForMe("wa_conv_mob050", 402)
  assert.equal(res.ok, true)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].method, "POST")
  assert.equal(
    calls[0].url,
    "https://nilelinklogistics.com/api/admin/whatsapp/conversations/wa_conv_mob050?message=402",
  )
  assert.equal(calls[0].headers["x-nilelink-action"], "hide")
  assert.equal(calls[0].headers.origin, "https://nilelinklogistics.com")
  assert.ok(MOBILE_API_CONTRACT_CATALOG.find((op) => op.id === "admin.whatsapp.conversations.hide"))
})

test("MOB-050 AC #3: quick emojis ✅ 🚢 📦 📄 🌹 insert cleanly at cursor and copy NEVER promises edit/delete for everyone", async () => {
  assert.deepEqual([...WHATSAPP_QUICK_EMOJIS], ["✅", "🚢", "📦", "📄", "🌹"])

  // Insert mid-string at exact cursor position
  const mid = insertWhatsAppEmojiAtSelection({
    text: "Container  cleared",
    symbol: "🚢",
    selectionStart: 10,
    selectionEnd: 10,
  })
  assert.equal(mid.inserted, true)
  assert.equal(mid.text, "Container 🚢 cleared")
  assert.deepEqual(mid.nextSelection, { start: 10 + "🚢".length, end: 10 + "🚢".length })

  // Replace active selection range cleanly
  const replaced = insertWhatsAppEmojiAtSelection({
    text: "Status: PENDING done",
    symbol: "✅",
    selectionStart: 8,
    selectionEnd: 15,
  })
  assert.equal(replaced.inserted, true)
  assert.equal(replaced.text, "Status: ✅ done")

  // Respects maxLength cap
  const full = insertWhatsAppEmojiAtSelection({
    text: "x".repeat(WHATSAPP_MAX_REPLY_LENGTH),
    symbol: "📦",
    selectionStart: 5,
    selectionEnd: 5,
  })
  assert.equal(full.inserted, false)

  // Mandatory honest disclosure notices (NEVER promise edit or delete for everyone!)
  assert.match(getWhatsAppCorrectionDisclosure("ar"), /سيظل الأصل عند العميل/)
  assert.match(getWhatsAppCorrectionDisclosure("en"), /remains with the customer/i)
  assert.match(getWhatsAppHideForMeDisclosure("ar"), /عرضك فقط/)
  assert.match(getWhatsAppHideForMeDisclosure("en"), /your view only/i)

  const screenSrc = await readFile(path.join(mobileRoot, "src/screens/StaffWhatsAppInboxScreen.tsx"), "utf8")
  assert.match(screenSrc, /WHATSAPP_QUICK_EMOJIS/)
  assert.match(screenSrc, /handleStartCorrection/)
  assert.match(screenSrc, /handleConfirmHideForMe/)
  assert.doesNotMatch(screenSrc, /حذف لدى الجميع|delete for everyone/i)
})
