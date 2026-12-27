/**
 * MOB-026 — Chat Core Unit Tests:
 * - Customer isolation drops internal team & group conversations.
 * - Pagination merge (`before`) & incoming sync (`after`) maintain strict sequence order without duplicates.
 * - Mixed Arabic/English BiDi direction detection.
 * - Account-scoped encrypted draft persistence isolates Account A vs B and wipes on logout.
 * - Revoked membership (404/403) clears draft and returns ZERO previous message text.
 * - `ChatSendController` preserves exact UUID v4 `clientMessageId` across failure & retry.
 */

import assert from "node:assert/strict"
import test from "node:test"
import {
  ChatSendController,
  detectMessageTextDirection,
  isValidUuid,
  MAX_CHAT_MESSAGE_LENGTH,
  mergeIncomingChatMessages,
  mergeOlderChatMessages,
  openConversationWithMembershipCheck,
  parseChatConversationsResponse,
  ScopedChatDraftStore,
  validateChatMessageText,
} from "../src/portal/chatCore.ts"
import { InMemoryKeyValueStore } from "../src/offline/offlineEngineCore.ts"
import { NileLinkApiError } from "../src/services/apiContract.ts"

test("MOB-026: customer conversation parser drops internal/group chats and BiDi detector handles mixed AR/EN text", () => {
  const parsed = parseChatConversationsResponse(
    {
      user: { id: "usr_cust_a" },
      conversations: [
        {
          id: "conv_customer_ops",
          kind: "direct",
          audience: "customer",
          title: "Ops Support",
          unread: 3,
          lastMessage: "UCR ready",
          updatedAt: "2026-12-27T12:00:00.000Z",
          members: [
            { id: "usr_cust_a", name: "Cust A", role: "customer_admin", status: "active" },
            { id: "usr_staff_1", name: "Ahmed Ops", role: "staff", status: "active" },
          ],
        },
        {
          id: "conv_internal_group",
          kind: "group",
          audience: "internal",
          title: "Internal Accounting Team",
          unread: 9,
          lastMessage: "Confidential margin note",
          updatedAt: "2026-12-27T13:00:00.000Z",
          members: [
            { id: "usr_staff_1", name: "Ahmed Ops", role: "staff", status: "active" },
            { id: "usr_staff_2", name: "Boss", role: "super_admin", status: "active" },
          ],
        },
        {
          id: "conv_internal_direct",
          kind: "direct",
          audience: "internal",
          title: "Internal Direct",
          unread: 1,
          lastMessage: "Staff only",
          updatedAt: "2026-12-27T12:30:00.000Z",
        },
      ],
    },
    "customer_admin",
  )

  assert.equal(parsed.conversations.length, 1)
  assert.equal(parsed.conversations[0].id, "conv_customer_ops")
  assert.equal(parsed.totalUnread, 3)

  // BiDi mixed-direction detection
  const arMixed = detectMessageTextDirection("تم تأكيد B/L #MSCU8492014 بنجاح", "en")
  assert.equal(arMixed.direction, "rtl")
  assert.equal(arMixed.isMixedBidi, true)

  const enMixed = detectMessageTextDirection("Invoice #INV-41 تم اعتمادها", "ar")
  assert.equal(enMixed.direction, "ltr")
  assert.equal(enMixed.isMixedBidi, true)

  // Text validation (1..4000 chars)
  assert.deepEqual(validateChatMessageText("   "), { valid: false, reason: "empty" })
  assert.deepEqual(validateChatMessageText("x".repeat(MAX_CHAT_MESSAGE_LENGTH + 1)), {
    valid: false,
    reason: "too_long",
  })
  assert.deepEqual(validateChatMessageText("  Hello  "), { valid: true, trimmed: "Hello" })
})

test("MOB-026: scoped drafts isolate accounts, revoked membership clears draft with ZERO text, and retry reuses exact UUID", async () => {
  const kv = new InMemoryKeyValueStore()
  const drafts = new ScopedChatDraftStore(kv)

  await drafts.saveDraft("user_a", "conv_1", "Confidential draft from Company A")
  assert.equal(await drafts.readDraft("user_a", "conv_1"), "Confidential draft from Company A")
  assert.equal(await drafts.readDraft("user_b", "conv_1"), "", "Account B MUST NOT read Account A draft")

  // Revoked membership deep-link check (404 from server) -> MUST clear draft and return ZERO messages!
  const revokedOutcome = await openConversationWithMembershipCheck({
    userId: "user_a",
    conversationId: "conv_1",
    draftStore: drafts,
    fetchMessages: async () => {
      throw new NileLinkApiError({
        code: "not_found",
        httpStatus: 404,
        serverMessage: "Conversation not found",
        retryable: false,
        allowAutoRetry: false,
      })
    },
  })
  assert.equal(revokedOutcome.status, "membership_revoked")
  assert.deepEqual(revokedOutcome.messages, [])
  assert.equal(revokedOutcome.clearedDraft, true)
  assert.equal(await drafts.readDraft("user_a", "conv_1"), "", "Draft wiped on revoked membership")

  // Logout purges remaining drafts for that account only
  await drafts.saveDraft("user_a", "conv_2", "Draft A2")
  await drafts.saveDraft("user_b", "conv_2", "Draft B2")
  await drafts.purgeAccount("user_a")
  assert.equal(await drafts.readDraft("user_a", "conv_2"), "")
  assert.equal(await drafts.readDraft("user_b", "conv_2"), "Draft B2")

  // Retry preserves exact UUID clientMessageId and deduplicates on merge
  const sentUuids = []
  let failOnce = true
  const controller = new ChatSendController(async ({ conversationId, text, clientMessageId }) => {
    sentUuids.push(clientMessageId)
    if (failOnce) {
      failOnce = false
      throw new Error("Network drop")
    }
    return {
      replayed: true,
      message: {
        _id: "srv_msg_55",
        conversationId,
        senderId: "user_a",
        sender: { id: "user_a", name: "User A", username: "a", role: "customer_admin", status: "active" },
        recipientIds: ["staff_1"],
        clientMessageId,
        text,
        sequence: 55,
        createdAt: "2026-12-27T14:00:00.000Z",
      },
    }
  })

  const optimistic = controller.createOptimisticMessage({
    conversationId: "conv_2",
    sender: { id: "user_a", name: "User A", username: "a", role: "customer_admin", status: "active" },
    text: "Confirm container pickup time",
  })
  assert.ok(isValidUuid(optimistic.clientMessageId))

  const attempt1 = await controller.transmit(optimistic)
  assert.equal(attempt1.ok, false)
  assert.equal(attempt1.failedMessage.localStatus, "failed")
  assert.equal(attempt1.failedMessage.clientMessageId, optimistic.clientMessageId)

  const attempt2 = await controller.transmit({
    ...attempt1.failedMessage,
    localStatus: "sending",
  })
  assert.equal(attempt2.ok, true)
  assert.equal(sentUuids.length, 2)
  assert.equal(sentUuids[0], sentUuids[1], "Retry MUST reuse the exact same UUID clientMessageId")

  // Merging confirmed message replaces optimistic bubble (no duplicate) & older pagination prepends cleanly
  const timelineAfterSend = mergeIncomingChatMessages([attempt1.failedMessage], [attempt2.message])
  assert.equal(timelineAfterSend.length, 1)
  assert.equal(timelineAfterSend[0].id, "srv_msg_55")

  const olderPage = [
    {
      ...attempt2.message,
      id: "srv_msg_53",
      clientMessageId: "22222222-2222-4222-8222-222222222253",
      sequence: 53,
      text: "Older message 53",
    },
    {
      ...attempt2.message,
      id: "srv_msg_54",
      clientMessageId: "22222222-2222-4222-8222-222222222254",
      sequence: 54,
      text: "Older message 54",
    },
  ]
  const prepended = mergeOlderChatMessages(timelineAfterSend, olderPage)
  assert.equal(prepended.addedCount, 2)
  assert.deepEqual(
    prepended.messages.map((m) => m.sequence),
    [53, 54, 55],
  )
})
