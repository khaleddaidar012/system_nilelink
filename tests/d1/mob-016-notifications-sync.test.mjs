/**
 * MOB-016 Notifications Inbox Sync, Mark-Read Web/Mobile Parity, Cross-Company Deep-Link
 * Isolation, Deleted Record Handling, Portal Live Snapshot & Lock-Screen Privacy —
 * Real Cloudflare D1 Test (Miniflare).
 */

import assert from "node:assert/strict"
import { after, before, test } from "node:test"
import { Miniflare } from "miniflare"
import { readD1MigrationStatements } from "../../scripts/d1/migrations.mjs"
import { createD1WorkflowHandler } from "../../lib/workflows/d1-handlers.ts"
import { WorkflowStore } from "../../lib/workflows/runtime.ts"
import { portalLiveSnapshot } from "../../lib/notifications/live-snapshot.ts"
import {
  buildFcmPayload,
  buildLockScreenSafePushContent,
  resolveDeliverySoundDecision,
} from "../../lib/notifications/sound-policy.ts"
import { ACCESS_COOKIE_NAME, createAccessToken } from "../../lib/auth/token-service.ts"
import {
  parseNotificationsInboxResponse,
  resolveAuthorizedNotificationTarget,
} from "../../mobile/src/notifications/notificationsInboxCore.ts"

const CUST_A = "000000000000000000000a16"
const CUST_B = "000000000000000000000b16"
const USER_A = "000000000000000000000c16"
const REQ_A = "000000000000000000000d16"
const REQ_B = "000000000000000000000d96"
const NOTIF_A1 = "000000000000000000001116"
const NOTIF_A2 = "000000000000000000001216"
const NOTIF_B1 = "000000000000000000001316"

const originalJwtSecret = process.env.JWT_SECRET
let simulator, db, cookieA

before(async () => {
  process.env.JWT_SECRET = "mob016-test-secret-key-min-32-chars-0001"
  simulator = new Miniflare({
    modules: true,
    script: "export default { fetch() { return new Response('ok') } }",
    d1Databases: { DB: "mob016-notifications-db" },
  })
  db = await simulator.getD1Database("DB")
  for (const statement of await readD1MigrationStatements()) {
    await db.prepare(statement).run()
  }

  const now = new Date().toISOString()
  await db.batch([
    db.prepare("INSERT INTO customers (id, data) VALUES (?, ?)").bind(
      CUST_A,
      JSON.stringify({ _id: CUST_A, companyName: "Alpha Logistics", accountStatus: "active", createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO customers (id, data) VALUES (?, ?)").bind(
      CUST_B,
      JSON.stringify({ _id: CUST_B, companyName: "Beta Private Co", accountStatus: "active", createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      USER_A,
      JSON.stringify({
        _id: USER_A,
        email: "alpha@mob016.test",
        firstName: "Alpha",
        lastName: "Admin",
        role: "customer_admin",
        customerId: CUST_A,
        status: "active",
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO customer_requests (id, data) VALUES (?, ?)").bind(
      REQ_A,
      JSON.stringify({
        _id: REQ_A,
        customerId: CUST_A,
        requestedBy: USER_A,
        trackingNumber: "NL20260016-1",
        subject: "Alpha Sea Freight",
        status: "processing",
        services: [],
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO customer_requests (id, data) VALUES (?, ?)").bind(
      REQ_B,
      JSON.stringify({
        _id: REQ_B,
        customerId: CUST_B,
        trackingNumber: "NL20260096-1",
        subject: "Beta Confidential Cargo",
        status: "processing",
        services: [],
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO notifications (id, data) VALUES (?, ?)").bind(
      NOTIF_A1,
      JSON.stringify({
        _id: NOTIF_A1,
        recipientCustomerId: CUST_A,
        recipientUserId: USER_A,
        targetAudience: "customer",
        type: "milestone_completed",
        title: "Alpha Customs Cleared",
        message: "Shipment NL20260016-1 cleared",
        relatedRequestId: REQ_A,
        isRead: false,
        readBy: [],
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO notifications (id, data) VALUES (?, ?)").bind(
      NOTIF_A2,
      JSON.stringify({
        _id: NOTIF_A2,
        recipientCustomerId: CUST_A,
        targetAudience: "customer",
        type: "invoice_issued",
        title: "Alpha Invoice Ready",
        message: "Invoice INV-016 ready",
        isRead: false,
        readBy: [],
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO notifications (id, data) VALUES (?, ?)").bind(
      NOTIF_B1,
      JSON.stringify({
        _id: NOTIF_B1,
        recipientCustomerId: CUST_B,
        targetAudience: "customer",
        type: "milestone_completed",
        title: "Beta Secret Notification",
        message: "Must never appear to Alpha",
        relatedRequestId: REQ_B,
        isRead: false,
        readBy: [],
        createdAt: now,
        updatedAt: now,
      }),
    ),
  ])

  const token = await createAccessToken({
    userId: USER_A,
    email: "alpha@mob016.test",
    role: "customer_admin",
    customerId: CUST_A,
    firstName: "Alpha",
    lastName: "Admin",
  })
  cookieA = `${ACCESS_COOKIE_NAME}=${token}`
})

after(async () => {
  process.env.JWT_SECRET = originalJwtSecret
  if (simulator) await simulator.dispose()
})

test("MOB-016 D1: mark-read syncs exact unreadCount between mobile & web, blocks cross-company deep links, and enforces PRIVATE lock-screen payloads", async () => {
  const workflow = createD1WorkflowHandler(db)
  const store = new WorkflowStore(db)

  const listNotifs = async () => {
    const res = await workflow({
      action: "notifications-list",
      request: new Request("https://nilelinklogistics.com/api/portal/notifications", {
        method: "GET",
        headers: { cookie: cookieA },
      }),
    })
    assert.equal(res.status, 200)
    return parseNotificationsInboxResponse(await res.json())
  }

  // 1. Initial read: ONLY Company A notifications (`unreadCount: 2`), ZERO Company B alerts!
  const beforeSnap = await portalLiveSnapshot(
    store,
    new Request("https://nilelinklogistics.com/api/portal/events", { headers: { cookie: cookieA } }),
  )
  const initial = await listNotifs()
  assert.equal(initial.total, 2)
  assert.equal(initial.unreadCount, 2)
  assert.equal(initial.notifications.some((n) => n.id === NOTIF_B1), false)

  // 2. Mark 1 notification read from mobile -> web portal immediately sees unreadCount === 1
  const markOneRes = await workflow({
    action: "notifications-read",
    request: new Request("https://nilelinklogistics.com/api/portal/notifications/mark-read", {
      method: "POST",
      headers: { cookie: cookieA, "content-type": "application/json" },
      body: JSON.stringify({ notificationId: NOTIF_A1 }),
    }),
  })
  assert.equal(markOneRes.status, 200)

  const afterOne = await listNotifs()
  assert.equal(afterOne.unreadCount, 1)
  assert.equal(afterOne.notifications.find((n) => n.id === NOTIF_A1)?.isRead, true)
  assert.equal(afterOne.notifications.find((n) => n.id === NOTIF_A2)?.isRead, false)

  // Live snapshot changed for Company A after read state mutation
  const afterSnap = await portalLiveSnapshot(
    store,
    new Request("https://nilelinklogistics.com/api/portal/events", { headers: { cookie: cookieA } }),
  )
  assert.notEqual(afterSnap.notification, beforeSnap.notification)

  // 3. Cross-company mark-read attempt on Company B's notification MUST fail with 404
  const foreignMarkRes = await workflow({
    action: "notifications-read",
    request: new Request("https://nilelinklogistics.com/api/portal/notifications/mark-read", {
      method: "POST",
      headers: { cookie: cookieA, "content-type": "application/json" },
      body: JSON.stringify({ notificationId: NOTIF_B1 }),
    }),
  })
  assert.equal(foreignMarkRes.status, 404)

  // 4. Deep-link ownership verification backed by real D1 `request-tracking` workflow:
  const d1Verifier = {
    async verifyRequest(id) {
      const res = await workflow({
        action: "request-tracking",
        id,
        request: new Request(`https://nilelinklogistics.com/api/portal/requests/${id}/tracking`, {
          method: "GET",
          headers: { cookie: cookieA },
        }),
      })
      if (res.status === 403) throw Object.assign(new Error("Forbidden"), { httpStatus: 403 })
      if (res.status === 404) return null
      return (await res.json()).request ?? {}
    },
    async verifyQuote() { return null },
    async verifyInvoice() { return null },
    async verifyDocument() { return null },
    async verifyMessageThread() { return null },
  }

  // Own company request -> authorized
  const ownOutcome = await resolveAuthorizedNotificationTarget({
    rawUrl: `nilelink://requests/${REQ_A}`,
    authenticated: true,
    role: "customer_admin",
    verifier: d1Verifier,
  })
  assert.equal(ownOutcome.status, "authorized")

  // Company B's request -> strictly blocked (403/404, NEVER authorized!)
  const foreignOutcome = await resolveAuthorizedNotificationTarget({
    rawUrl: `nilelink://requests/${REQ_B}`,
    authenticated: true,
    role: "customer_admin",
    verifier: d1Verifier,
  })
  assert.ok(foreignOutcome.status === "forbidden_company" || foreignOutcome.status === "deleted_or_missing")

  // Deleted / nonexistent request -> deleted_or_missing
  const deletedOutcome = await resolveAuthorizedNotificationTarget({
    rawUrl: "nilelink://requests/00000000000000000000dead",
    authenticated: true,
    role: "customer_admin",
    verifier: d1Verifier,
  })
  assert.equal(deletedOutcome.status, "deleted_or_missing")

  // 5. Lock-screen privacy: Android FCM payload uses visibility=PRIVATE & lock-screen summary hides amounts
  const safeCopy = buildLockScreenSafePushContent({ eventType: "invoice_issued", locale: "ar" })
  assert.equal(/\d{3,}/.test(safeCopy.body), false)
  const fcm = buildFcmPayload(
    {
      eventId: "evt_lock_016",
      userId: USER_A,
      deviceId: "dev_1",
      platform: "android",
      pushToken: "tok_1234567890abcdef",
      groupId: "grp_1",
      sequenceIndex: 0,
      isFinalInGroup: true,
      title: safeCopy.title,
      body: safeCopy.body,
    },
    resolveDeliverySoundDecision({ notificationsEnabled: true, soundEnabled: true, soundPreference: "nilelink_stamp" }, true),
  )
  assert.equal(fcm.message.android.notification.visibility, "PRIVATE")
})
