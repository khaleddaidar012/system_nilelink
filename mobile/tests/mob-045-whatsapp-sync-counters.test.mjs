/**
 * MOB-045 — WhatsApp Live Auto-Sync, Single-Occurrence Deduplication & Per-User Unread Counters Tests.
 */

import test from "node:test"
import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"

import {
  applyConfirmedReadToQueue,
  applyIncomingMessageWithoutDuplicate,
  createIsolatedWebPreviewWhatsAppDetail,
  createIsolatedWebPreviewWhatsAppQueue,
  dedupeWhatsAppMessages,
  mergeWhatsAppConversationPages,
  mergeWhatsAppQueueSync,
  PerUserWhatsAppReadTracker,
  WHATSAPP_QUEUE_POLL_MS,
  WHATSAPP_SUMMARY_POLL_MS,
  WHATSAPP_THREAD_POLL_MS,
} from "../src/staff/whatsappInboxCore.ts"
import { NileLinkHttpClient } from "../src/services/apiClientCore.ts"
import { MOBILE_API_CONTRACT_CATALOG } from "../src/services/apiContract.ts"
import { getVisibleTeamMoreDestinations, resolveStaffCapabilities } from "../src/staff/teamOverviewCore.ts"

const mobileRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")

test("MOB-045 AC #1: incoming message synced automatically appears strictly ONCE without duplicates", () => {
  assert.equal(WHATSAPP_QUEUE_POLL_MS, 4000)
  assert.equal(WHATSAPP_THREAD_POLL_MS, 2000)
  assert.equal(WHATSAPP_SUMMARY_POLL_MS, 30000)

  // Dedupe repeated poll snapshots and preserve already-loaded older page
  const previousDetail = {
    id: "conv_1",
    department: "operations",
    displayName: "Moaz",
    company: "Zanaty Co.",
    contactWaId: "201000018549",
    state: "open",
    assigneeId: "usr_a",
    assigneeName: "Ahmed",
    canReply: true,
    replyUntil: Date.now() + 3600_000,
    more: false,
    messages: [
      { messageId: 103, direction: "in", kind: "text", body: "Msg 103", sentAt: 3000, delivery: null, events: [] },
      { messageId: 102, direction: "out", kind: "text", body: "Msg 102", sentAt: 2000, delivery: "read", events: [] },
      { messageId: 101, direction: "in", kind: "text", body: "Older 101", sentAt: 1000, delivery: null, events: [] },
    ],
  }

  const latestPollWithNewMessage = {
    ...previousDetail,
    more: true,
    messages: [
      { messageId: 104, direction: "in", kind: "text", body: "New live 104", sentAt: 4000, delivery: null, events: [] },
      { messageId: 103, direction: "in", kind: "text", body: "Msg 103", sentAt: 3000, delivery: null, events: [] },
    ],
  }

  const mergedOnce = mergeWhatsAppConversationPages(previousDetail, latestPollWithNewMessage)
  assert.deepEqual(
    mergedOnce.messages.map((m) => m.messageId),
    [104, 103, 102, 101],
  )
  assert.equal(mergedOnce.more, false, "Preserves previous.more when pages overlap cleanly")

  // Polling the exact same payload a second time must NOT duplicate message 104
  const mergedTwice = mergeWhatsAppConversationPages(mergedOnce, latestPollWithNewMessage)
  assert.deepEqual(
    mergedTwice.messages.map((m) => m.messageId),
    [104, 103, 102, 101],
  )

  // Live incoming helper rejects duplicate delivery of the same messageId
  const queue = createIsolatedWebPreviewWhatsAppQueue("authorized", "all", "", "ar")
  const detail = createIsolatedWebPreviewWhatsAppDetail("wa_conv_zanaty_01", "ar")
  const incoming = {
    messageId: 501,
    direction: "in",
    kind: "text",
    body: "Live update 501",
    sentAt: Date.now() + 1000,
    delivery: null,
    events: [],
  }
  const firstInsert = applyIncomingMessageWithoutDuplicate({
    queue,
    detail,
    conversationId: "wa_conv_zanaty_01",
    incoming,
    isConversationCurrentlyOpen: false,
  })
  assert.equal(firstInsert.inserted, true)
  assert.equal(firstInsert.queue.unreadTotal, queue.unreadTotal + 1)
  assert.equal(firstInsert.detail.messages.filter((m) => m.messageId === 501).length, 1)

  const duplicateInsert = applyIncomingMessageWithoutDuplicate({
    queue: firstInsert.queue,
    detail: firstInsert.detail,
    conversationId: "wa_conv_zanaty_01",
    incoming,
    isConversationCurrentlyOpen: false,
  })
  assert.equal(duplicateInsert.inserted, false)
  assert.equal(duplicateInsert.queue.unreadTotal, firstInsert.queue.unreadTotal)
  assert.equal(duplicateInsert.detail.messages.filter((m) => m.messageId === 501).length, 1)

  // Queue sync dedupes repeated conversation ids
  const dupQueue = mergeWhatsAppQueueSync({
    ...queue,
    rows: [queue.rows[0], queue.rows[0], queue.rows[1]],
  })
  assert.equal(dupQueue.rows.length, 2)
  assert.equal(dedupeWhatsAppMessages([incoming, incoming]).length, 1)
})

test("MOB-045 AC #2: Staff A reading a conversation NEVER zeroes Staff B's unread counter", () => {
  const tracker = new PerUserWhatsAppReadTracker()
  const sharedConversations = [
    {
      conversationId: "conv_ops_1",
      messages: [
        { messageId: 10, direction: "in" },
        { messageId: 11, direction: "out" },
        { messageId: 12, direction: "in" },
      ],
    },
    {
      conversationId: "conv_ops_2",
      messages: [{ messageId: 20, direction: "in" }],
    },
  ]

  // Initially BOTH Staff A and Staff B have 3 unread inbound messages
  assert.equal(tracker.countUnreadForUser("staff_a", sharedConversations), 3)
  assert.equal(tracker.countUnreadForUser("staff_b", sharedConversations), 3)
  assert.equal(tracker.needsMarkRead("staff_a", "conv_ops_1", 12), true)

  // Staff A opens conv_ops_1 and confirms read up to message 12
  tracker.confirmRead("staff_a", "conv_ops_1", 12)

  // Staff A's unread drops from 3 -> 1, while Staff B STILL has 3 unread!
  assert.equal(tracker.countUnreadForUser("staff_a", sharedConversations), 1)
  assert.equal(tracker.countUnreadForUser("staff_b", sharedConversations), 3)

  // Monotonicity: stale cursor (e.g. 10) cannot roll Staff A back, and already-read 12 won't re-POST
  assert.equal(tracker.confirmRead("staff_a", "conv_ops_1", 10), 12)
  assert.equal(tracker.needsMarkRead("staff_a", "conv_ops_1", 12), false)
  assert.equal(tracker.needsMarkRead("staff_a", "conv_ops_1", 15), true)

  // Applying confirmed read updates queue unread total cleanly for the active user
  const queue = createIsolatedWebPreviewWhatsAppQueue("authorized", "all", "", "en")
  const afterRead = applyConfirmedReadToQueue(queue, "wa_conv_zanaty_01")
  assert.equal(afterRead.rows.find((r) => r.id === "wa_conv_zanaty_01")?.unread, 0)
  assert.equal(afterRead.unreadTotal, queue.unreadTotal - 2)
})

test("MOB-045: markWhatsAppConversationRead sends x-nilelink-action: read + native Origin and Team entry/bar show badges", async () => {
  let capturedUrl = ""
  let capturedHeaders = {}
  let capturedMethod = ""

  const nativeClient = new NileLinkHttpClient({
    baseUrl: "https://nilelinklogistics.com",
    isNativeClient: true,
    fetchImpl: async (url, init) => {
      capturedUrl = String(url)
      capturedMethod = init?.method ?? ""
      capturedHeaders = init?.headers ?? {}
      return new Response(JSON.stringify({ ok: true }), { status: 200 })
    },
  })

  const res = await nativeClient.markWhatsAppConversationRead("conv_ops_1", 104)
  assert.equal(res.ok, true)
  assert.equal(capturedMethod, "POST")
  assert.equal(capturedUrl, "https://nilelinklogistics.com/api/admin/whatsapp/conversations/conv_ops_1?last=104")
  assert.equal(capturedHeaders["x-nilelink-action"], "read")
  assert.equal(capturedHeaders.origin, "https://nilelinklogistics.com")

  // Web client must NOT inject Origin header
  let webHeaders = {}
  const webClient = new NileLinkHttpClient({
    baseUrl: "https://nilelinklogistics.com",
    isNativeClient: false,
    fetchImpl: async (_url, init) => {
      webHeaders = init?.headers ?? {}
      return new Response(JSON.stringify({ ok: true }), { status: 200 })
    },
  })
  await webClient.markWhatsAppConversationRead("conv_ops_1", 104)
  assert.equal(webHeaders.origin, undefined)
  assert.equal(webHeaders["x-nilelink-action"], "read")

  // Team More entry shows live unread badge for authorized staff and hides completely for designer
  const opsCaps = resolveStaffCapabilities({ role: "staff", rawPermissions: { staffCategory: "operations" } })
  const designerCaps = resolveStaffCapabilities({ role: "staff", rawPermissions: { staffCategory: "designer", readOnly: true } })
  const opsMore = getVisibleTeamMoreDestinations(opsCaps, null, 7)
  assert.equal(opsMore.find((d) => d.key === "staff_whatsapp_inbox")?.badgeCount, 7)
  assert.equal(getVisibleTeamMoreDestinations(designerCaps, null, 7).some((d) => d.key === "staff_whatsapp_inbox"), false)

  // Contract catalog & screen wiring
  assert.ok(MOBILE_API_CONTRACT_CATALOG.some((op) => op.id === "admin.whatsapp.conversations.markRead"))
  const navSrc = await readFile(path.join(mobileRoot, "src/components/navigation/TeamBottomNav.tsx"), "utf8")
  assert.match(navSrc, /whatsAppUnreadBadge/)
})
