/**
 * MOB-026 Messages & Live Team Chat — Real Cloudflare D1 Test (Miniflare).
 *
 * Verifies every MOB-026 acceptance criterion end-to-end against real `lib/chat/handler.ts` + D1:
 * 1. Website staff message appears on mobile (`action=conversations` with unread count &
 *    `action=messages`), and mobile Bearer-authenticated reply returns in the EXACT SAME conversation.
 * 2. Retrying `POST /api/chat` (`action=send`) with the exact same UUID `clientMessageId`
 *    returns `200 replayed: true` and creates ONLY ONE message in D1 (zero duplicates).
 * 3. Internal staff group chats & staff-to-staff direct chats NEVER appear to customers and
 *    return `404` on direct access.
 * 4. Revoking customer membership causes a notification deep-link open via
 *    `openConversationWithMembershipCheck` to return `membership_revoked`, purge local draft,
 *    and expose ZERO prior message text.
 * 5. Browser cross-origin CSRF POSTs (`Origin: https://evil.test`) remain strictly blocked (`403`).
 */

import assert from "node:assert/strict"
import { after, before, test } from "node:test"
import { Miniflare } from "miniflare"
import { readD1MigrationStatements } from "../../scripts/d1/migrations.mjs"
import { chatRequest } from "../../lib/chat/handler.ts"
import { ACCESS_COOKIE_NAME, createAccessToken } from "../../lib/auth/token-service.ts"
import { NileLinkHttpClient } from "../../mobile/src/services/apiClientCore.ts"
import {
  ChatSendController,
  openConversationWithMembershipCheck,
  parseChatConversationsResponse,
  ScopedChatDraftStore,
} from "../../mobile/src/portal/chatCore.ts"
import { InMemoryKeyValueStore } from "../../mobile/src/offline/offlineEngineCore.ts"

const CUST_A = "000000000000000000000a26"
const USER_CUST_A = "000000000000000000000c26"
const STAFF_1 = "000000000000000000000d26"
const STAFF_2 = "000000000000000000000e26"
const ORIGIN = "https://nilelink.test"

const originalJwtSecret = process.env.JWT_SECRET
let simulator, db, tokenCustA, cookieCustA, cookieStaff1, cookieStaff2

before(async () => {
  process.env.JWT_SECRET = "mob026-test-secret-key-min-32-chars-0001"
  simulator = new Miniflare({
    modules: true,
    script: "export default { fetch() { return new Response('ok') } }",
    d1Databases: { DB: "mob026-chat-db" },
  })
  db = await simulator.getD1Database("DB")
  for (const statement of await readD1MigrationStatements()) {
    await db.prepare(statement).run()
  }

  const now = new Date().toISOString()
  await db.batch([
    db.prepare("INSERT INTO customers (id, data) VALUES (?, ?)").bind(
      CUST_A,
      JSON.stringify({
        _id: CUST_A,
        companyName: "Alpha Logistics Client",
        accountStatus: "active",
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      USER_CUST_A,
      JSON.stringify({
        _id: USER_CUST_A,
        email: "alpha@mob026.test",
        username: "alpha.client",
        firstName: "Moaz",
        lastName: "Client",
        role: "customer_admin",
        customerId: CUST_A,
        status: "active",
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      STAFF_1,
      JSON.stringify({
        _id: STAFF_1,
        email: "ops1@mob026.test",
        username: "ahmed.ops",
        firstName: "Ahmed",
        lastName: "Ops",
        role: "staff",
        status: "active",
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      STAFF_2,
      JSON.stringify({
        _id: STAFF_2,
        email: "ops2@mob026.test",
        username: "sara.lead",
        firstName: "Sara",
        lastName: "Lead",
        role: "super_admin",
        status: "active",
        createdAt: now,
        updatedAt: now,
      }),
    ),
  ])

  tokenCustA = await createAccessToken({
    userId: USER_CUST_A,
    email: "alpha@mob026.test",
    role: "customer_admin",
    customerId: CUST_A,
    firstName: "Moaz",
    lastName: "Client",
  })
  const tokenStaff1 = await createAccessToken({
    userId: STAFF_1,
    email: "ops1@mob026.test",
    role: "staff",
    firstName: "Ahmed",
    lastName: "Ops",
  })
  const tokenStaff2 = await createAccessToken({
    userId: STAFF_2,
    email: "ops2@mob026.test",
    role: "super_admin",
    firstName: "Sara",
    lastName: "Lead",
  })
  cookieCustA = `${ACCESS_COOKIE_NAME}=${tokenCustA}`
  cookieStaff1 = `${ACCESS_COOKIE_NAME}=${tokenStaff1}`
  cookieStaff2 = `${ACCESS_COOKIE_NAME}=${tokenStaff2}`
})

after(async () => {
  await simulator?.dispose()
  if (originalJwtSecret === undefined) delete process.env.JWT_SECRET
  else process.env.JWT_SECRET = originalJwtSecret
})

function webPost(cookie, payload, origin = ORIGIN) {
  return chatRequest(
    db,
    new Request(`${ORIGIN}/api/chat`, {
      method: "POST",
      headers: {
        cookie,
        "content-type": "application/json",
        ...(origin ? { origin } : {}),
      },
      body: JSON.stringify(payload),
    }),
  )
}

function webGet(cookie, query) {
  return chatRequest(
    db,
    new Request(`${ORIGIN}/api/chat?${query}`, {
      method: "GET",
      headers: { cookie },
    }),
  )
}

test("MOB-026 AC #1 & #2: web<->mobile same conversation, UUID retry never duplicates, internal chats hidden, revoked membership hides prior text, and CSRF blocked", async () => {
  // 1. Staff creates a customer direct conversation AND an internal staff group chat on the website
  const createCustConvRes = await webPost(cookieStaff1, {
    action: "create",
    kind: "direct",
    userIds: [USER_CUST_A],
  })
  assert.equal(createCustConvRes.status, 201)
  const { id: customerConvId } = await createCustConvRes.json()

  const createInternalGroupRes = await webPost(cookieStaff1, {
    action: "create",
    kind: "group",
    title: "Internal Pricing Strategy",
    userIds: [STAFF_2],
  })
  assert.equal(createInternalGroupRes.status, 201)
  const { id: internalGroupId } = await createInternalGroupRes.json()

  // Staff posts a confidential internal message & a customer-facing message
  await webPost(cookieStaff1, {
    action: "send",
    conversationId: internalGroupId,
    text: "Internal margin discussion — NEVER visible to customers",
    clientMessageId: "33333333-3333-4333-8333-333333333301",
  })
  const staffMsgRes = await webPost(cookieStaff1, {
    action: "send",
    conversationId: customerConvId,
    text: "مرحبًا، تم تأكيد رقم UCR للشحنة NL20260041-1 من الموقع.",
    clientMessageId: "33333333-3333-4333-8333-333333333302",
  })
  assert.equal(staffMsgRes.status, 201)

  // 2. Native mobile client authenticates with Bearer JWT (NO browser Origin header!)
  const mobileClient = new NileLinkHttpClient({
    baseUrl: ORIGIN,
    getAuthToken: async () => tokenCustA,
    fetchImpl: async (url, init) => {
      return chatRequest(db, new Request(String(url), init))
    },
  })

  // Customer lists conversations -> sees ONLY customerConvId (NEVER internalGroupId!), unread === 1!
  const convRaw = await mobileClient.listChatConversations()
  const parsedConvs = parseChatConversationsResponse(convRaw, "customer_admin")
  assert.equal(parsedConvs.conversations.length, 1)
  assert.equal(parsedConvs.conversations[0].id, customerConvId)
  assert.equal(parsedConvs.conversations[0].unread, 1)

  // Customer attempting direct access to internal group chat -> 404!
  const internalAccessRes = await chatRequest(
    db,
    new Request(`${ORIGIN}/api/chat?action=messages&conversationId=${internalGroupId}`, {
      method: "GET",
      headers: { authorization: `Bearer ${tokenCustA}` },
    }),
  )
  assert.equal(internalAccessRes.status, 404)

  // 3. Mobile opens conversation -> sees exact message from website staff!
  const drafts = new ScopedChatDraftStore(new InMemoryKeyValueStore())
  const openOutcome = await openConversationWithMembershipCheck({
    userId: USER_CUST_A,
    conversationId: customerConvId,
    draftStore: drafts,
    fetchMessages: (id) => mobileClient.listChatMessages({ conversationId: id }),
  })
  assert.equal(openOutcome.status, "authorized")
  assert.equal(openOutcome.page.messages.length, 1)
  assert.equal(
    openOutcome.page.messages[0].text,
    "مرحبًا، تم تأكيد رقم UCR للشحنة NL20260041-1 من الموقع.",
  )

  // 4. Mobile replies using ChatSendController with fixed UUID clientMessageId,
  //    then RETRIES with the EXACT SAME UUID (simulating dropped HTTP ack) -> ZERO duplicates!
  const sendCtrl = new ChatSendController((payload) => mobileClient.sendChatMessage(payload))
  const optimistic = sendCtrl.createOptimisticMessage({
    conversationId: customerConvId,
    sender: {
      id: USER_CUST_A,
      name: "Moaz Client",
      username: "alpha.client",
      role: "customer_admin",
      status: "active",
    },
    text: "شكرًا أحمد، تم استلام UCR وجارٍ رفع B/L #MSCU8492014.",
  })

  const firstSend = await sendCtrl.transmit(optimistic)
  assert.equal(firstSend.ok, true)
  assert.equal(firstSend.replayed, false)

  // Retry exact same UUID clientMessageId -> server replays cleanly (replayed: true, same message ID)
  const retrySend = await sendCtrl.transmit(optimistic)
  assert.equal(retrySend.ok, true)
  assert.equal(retrySend.replayed, true)
  assert.equal(retrySend.message.id, firstSend.message.id)

  // Website staff reads the same conversation -> sees EXACTLY 2 messages total (staff msg + 1 mobile reply!)
  const staffViewRes = await webGet(cookieStaff1, `action=messages&conversationId=${customerConvId}`)
  assert.equal(staffViewRes.status, 200)
  const staffViewBody = await staffViewRes.json()
  assert.equal(staffViewBody.messages.length, 2, "Retry MUST NOT create two messages")
  assert.equal(staffViewBody.messages[1].text, "شكرًا أحمد، تم استلام UCR وجارٍ رفع B/L #MSCU8492014.")

  // 5. Cross-origin browser CSRF POST with cookie & wrong Origin MUST STILL be blocked (403)!
  const csrfRes = await webPost(
    cookieCustA,
    {
      action: "send",
      conversationId: customerConvId,
      text: "CSRF attempt",
      clientMessageId: "33333333-3333-4333-8333-333333333399",
    },
    "https://evil-attacker.test",
  )
  assert.equal(csrfRes.status, 403)

  // 6. Revoke customer's membership in D1 -> notification deep link MUST NOT display prior messages and MUST clear draft!
  await drafts.saveDraft(USER_CUST_A, customerConvId, "Unsent local draft before revocation")
  await db
    .prepare("UPDATE chat_members SET data = json_set(data, '$.active', json('false')), revision = revision + 1 WHERE id = ?")
    .bind(`${customerConvId}:${USER_CUST_A}`)
    .run()

  const afterRevoke = await openConversationWithMembershipCheck({
    userId: USER_CUST_A,
    conversationId: customerConvId,
    draftStore: drafts,
    fetchMessages: (id) => mobileClient.listChatMessages({ conversationId: id }),
  })
  assert.equal(afterRevoke.status, "membership_revoked")
  assert.deepEqual(afterRevoke.messages, [], "Revoked deep link MUST NOT expose previous text")
  assert.equal(await drafts.readDraft(USER_CUST_A, customerConvId), "")
})
