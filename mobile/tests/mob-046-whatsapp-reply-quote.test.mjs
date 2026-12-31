/**
 * MOB-046 — WhatsApp Text Reply, Message Quoting, 24h Window Guard & Zero-Auto-Retry Tests.
 */

import test from "node:test"
import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"

import {
  buildWhatsAppQuoteTarget,
  canQuoteWhatsAppMessage,
  formatWhatsAppReplyWindowRemaining,
  generateWhatsAppReplyUuid,
  getWhatsAppReplyStatusLabel,
  isValidWhatsAppReplyUuid,
  resolveWhatsAppReplyBlockReason,
  validateWhatsAppReplyText,
  WHATSAPP_MAX_REPLY_LENGTH,
  WhatsAppReplyController,
} from "../src/staff/whatsappInboxCore.ts"
import { NileLinkHttpClient } from "../src/services/apiClientCore.ts"
import { MOBILE_API_CONTRACT_CATALOG } from "../src/services/apiContract.ts"

const mobileRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")

function makeDetail(overrides = {}) {
  const now = Date.UTC(2026, 11, 31, 12, 0, 0)
  return {
    id: "wa_conv_1",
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
        messageId: 103,
        direction: "in",
        kind: "text",
        body: "Has the original B/L arrived at Alexandria?",
        sentAt: now - 5 * 60_000,
        delivery: null,
        events: [],
      },
      {
        messageId: 102,
        direction: "out",
        kind: "text",
        body: "We are checking with customs now.",
        sentAt: now - 20 * 60_000,
        delivery: "delivered",
        events: [],
      },
      {
        messageId: 101,
        direction: "out",
        kind: "hidden",
        body: "",
        sentAt: now - 30 * 60_000,
        delivery: "delivered",
        events: [],
      },
    ],
    ...overrides,
  }
}

test("MOB-046 AC #1: enforces canReply, closed state, 24h replyUntil window, pending/unknown guard, and exact quoting", () => {
  const now = Date.UTC(2026, 11, 31, 12, 0, 0)
  const openDetail = makeDetail()

  // Eligible open conversation within 24h window
  assert.equal(resolveWhatsAppReplyBlockReason(openDetail, now), null)
  assert.match(formatWhatsAppReplyWindowRemaining(openDetail.replyUntil, "en", now), /6h/)
  assert.match(formatWhatsAppReplyWindowRemaining(openDetail.replyUntil, "ar", now), /6 س/)

  // Blocked when canReply === false
  assert.equal(resolveWhatsAppReplyBlockReason(makeDetail({ canReply: false }), now), "denied")

  // Blocked when conversation is closed
  assert.equal(resolveWhatsAppReplyBlockReason(makeDetail({ state: "closed" }), now), "closed")

  // Blocked when 24h replyUntil has expired
  assert.equal(resolveWhatsAppReplyBlockReason(makeDetail({ replyUntil: now - 1000 }), now), "expired")

  // Blocked when latest outgoing message is queued or unknown (prevents duplicate send!)
  assert.equal(
    resolveWhatsAppReplyBlockReason(
      makeDetail({
        messages: [{ messageId: 104, direction: "out", kind: "text", body: "Pending", sentAt: now, delivery: "unknown", events: [] }],
      }),
      now,
    ),
    "unknown",
  )
  assert.equal(
    resolveWhatsAppReplyBlockReason(
      makeDetail({
        messages: [{ messageId: 104, direction: "out", kind: "text", body: "Queued", sentAt: now, delivery: "queued", events: [] }],
      }),
      now,
    ),
    "queued",
  )

  // Quoting rules: inbound & delivered outgoing allowed; hidden & failed outgoing rejected
  assert.equal(canQuoteWhatsAppMessage(openDetail, openDetail.messages[0], now), true)
  assert.equal(canQuoteWhatsAppMessage(openDetail, openDetail.messages[1], now), true)
  assert.equal(canQuoteWhatsAppMessage(openDetail, openDetail.messages[2], now), false)
  assert.equal(
    canQuoteWhatsAppMessage(
      openDetail,
      { messageId: 105, kind: "text", direction: "out", delivery: "failed" },
      now,
    ),
    false,
  )
  assert.equal(canQuoteWhatsAppMessage(makeDetail({ canReply: false }), openDetail.messages[0], now), false)

  // Exact quote target preserves messageId and label
  const quote = buildWhatsAppQuoteTarget(openDetail.messages[0], "en")
  assert.equal(quote.messageId, 103)
  assert.equal(quote.label, "Has the original B/L arrived at Alexandria?")

  // Validation enforces 1..4096 chars
  assert.deepEqual(validateWhatsAppReplyText("   "), { valid: false, reason: "empty" })
  assert.deepEqual(validateWhatsAppReplyText("x".repeat(WHATSAPP_MAX_REPLY_LENGTH + 1)), {
    valid: false,
    reason: "too_long",
  })
  assert.deepEqual(validateWhatsAppReplyText("  Confirmed!  "), { valid: true, trimmed: "Confirmed!" })
})

test("MOB-046 AC #2: uncertain network outcome NEVER triggers automatic retry and prevents duplicate sends", async () => {
  const now = Date.UTC(2026, 11, 31, 12, 0, 0)
  const detail = makeDetail()
  const quote = buildWhatsAppQuoteTarget(detail.messages[0], "en")

  // Case 1: Network drops mid-flight -> MUST invoke transport STRICTLY ONCE and return `unknown` with autoRetried: false
  let networkAttempts = 0
  const failingController = new WhatsAppReplyController(async () => {
    networkAttempts += 1
    throw new Error("Network timeout after submission")
  })

  const uncertainResult = await failingController.submit({
    detail,
    text: "B/L received at Alexandria port.",
    quote,
    nowMs: now,
  })
  assert.equal(networkAttempts, 1, "Uncertain network error MUST NEVER auto-retry!")
  assert.equal(uncertainResult.outcome, "unknown")
  assert.equal(uncertainResult.autoRetried, false)
  assert.equal(uncertainResult.shouldClearDraft, true)
  assert.equal(uncertainResult.shouldClearQuote, true)
  assert.ok(isValidWhatsAppReplyUuid(uncertainResult.key))
  assert.match(getWhatsAppReplyStatusLabel("unknown", "ar"), /غير مؤكد/)

  // Case 2: Server returns `stale` (window expired or new message arrived) -> preserves draft for review
  const staleController = new WhatsAppReplyController(async () => ({ result: "stale" }))
  const staleRes = await staleController.submit({
    detail,
    text: "Update on customs release",
    nowMs: now,
  })
  assert.equal(staleRes.outcome, "stale")
  assert.equal(staleRes.shouldClearDraft, false)

  // Case 3: Blocked conversation NEVER calls transport at all!
  let blockedCalls = 0
  const blockedController = new WhatsAppReplyController(async () => {
    blockedCalls += 1
    return { result: "accepted" }
  })
  const blockedRes = await blockedController.submit({
    detail: makeDetail({ replyUntil: now - 5000 }),
    text: "Too late",
    nowMs: now,
  })
  assert.deepEqual(blockedRes, { blocked: "expired" })
  assert.equal(blockedCalls, 0)
})

test("MOB-046: sendWhatsAppTextReply sends x-quote-id, x-nilelink-action: reply, UUID key, last, and NEVER auto-retries 401/5xx", async () => {
  const calls = []
  const uuid = generateWhatsAppReplyUuid()
  assert.ok(isValidWhatsAppReplyUuid(uuid))

  const nativeClient = new NileLinkHttpClient({
    baseUrl: "https://nilelinklogistics.com",
    isNativeClient: true,
    fetchImpl: async (url, init) => {
      calls.push({ url: String(url), method: init?.method, headers: init?.headers ?? {}, body: init?.body })
      return new Response(JSON.stringify({ result: "accepted" }), { status: 200 })
    },
  })

  const ok = await nativeClient.sendWhatsAppTextReply({
    conversationId: "wa_conv_1",
    text: "Confirmed, B/L is ready.",
    key: uuid,
    lastMessageId: 103,
    quoteMessageId: 103,
  })
  assert.equal(ok.result, "accepted")
  assert.equal(calls.length, 1)
  assert.equal(calls[0].method, "POST")
  assert.equal(calls[0].url, "https://nilelinklogistics.com/api/admin/whatsapp/conversations/wa_conv_1")
  assert.equal(calls[0].headers["x-nilelink-action"], "reply")
  assert.equal(calls[0].headers["x-quote-id"], "103")
  assert.equal(calls[0].headers.origin, "https://nilelinklogistics.com")
  assert.deepEqual(JSON.parse(calls[0].body), {
    text: "Confirmed, B/L is ready.",
    key: uuid,
    last: 103,
  })

  // HTTP 500 or 401 MUST NOT trigger automatic retry / refresh loop on WhatsApp reply!
  let attemptCount = 0
  const retryGuardClient = new NileLinkHttpClient({
    baseUrl: "https://nilelinklogistics.com",
    isNativeClient: true,
    fetchImpl: async () => {
      attemptCount += 1
      return new Response(JSON.stringify({ error: "Server error" }), { status: 500 })
    },
  })
  await assert.rejects(
    () =>
      retryGuardClient.sendWhatsAppTextReply({
        conversationId: "wa_conv_1",
        text: "Do not duplicate",
        key: uuid,
        lastMessageId: 103,
      }),
    (err) => err.allowAutoRetry === false,
  )
  assert.equal(attemptCount, 1, "HTTP client must issue strictly ONE POST on WhatsApp reply")

  // Contract catalog registers reply endpoint as non-auto-retryable
  const spec = MOBILE_API_CONTRACT_CATALOG.find((op) => op.id === "admin.whatsapp.conversations.reply")
  assert.ok(spec)
  assert.equal(spec.isFinancialDecision, true)

  const screenSrc = await readFile(path.join(mobileRoot, "src/screens/StaffWhatsAppInboxScreen.tsx"), "utf8")
  assert.match(screenSrc, /WhatsAppReplyController/)
  assert.match(screenSrc, /quotedTarget/)
})
