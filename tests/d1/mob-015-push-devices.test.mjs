/**
 * MOB-015 Push Device Registration, Rotation, User A -> User B Isolation,
 * Expired Token Auto-Revocation, Logout Revocation & Redacted Delivery Logs —
 * Real Cloudflare D1 Test (Miniflare).
 */

import assert from "node:assert/strict"
import { after, before, test } from "node:test"
import { Miniflare } from "miniflare"
import { readD1MigrationStatements } from "../../scripts/d1/migrations.mjs"
import {
  D1MobileDeviceStore,
  D1NotificationDeliveryCoordinator,
} from "../../lib/notifications/mobile-device-store.ts"

const CUST_A = "000000000000000000000a15"
const CUST_B = "000000000000000000000b15"
const USER_A = "000000000000000000000c15"
const USER_B = "000000000000000000000d15"

let simulator, db

before(async () => {
  simulator = new Miniflare({
    modules: true,
    script: "export default { fetch() { return new Response('ok') } }",
    d1Databases: { DB: "mob015-push-devices-db" },
  })
  db = await simulator.getD1Database("DB")
  for (const statement of await readD1MigrationStatements()) {
    await db.prepare(statement).run()
  }

  const now = new Date().toISOString()
  await db.batch([
    db.prepare("INSERT INTO customers (id, data) VALUES (?, ?)").bind(
      CUST_A,
      JSON.stringify({ _id: CUST_A, companyName: "Alpha Co", accountStatus: "active", createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO customers (id, data) VALUES (?, ?)").bind(
      CUST_B,
      JSON.stringify({ _id: CUST_B, companyName: "Beta Co", accountStatus: "active", createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      USER_A,
      JSON.stringify({
        _id: USER_A,
        email: "user-a@mob015.test",
        firstName: "User",
        lastName: "Alpha",
        role: "customer_admin",
        customerId: CUST_A,
        status: "active",
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      USER_B,
      JSON.stringify({
        _id: USER_B,
        email: "user-b@mob015.test",
        firstName: "User",
        lastName: "Beta",
        role: "customer_admin",
        customerId: CUST_B,
        status: "active",
        createdAt: now,
        updatedAt: now,
      }),
    ),
  ])
})

after(async () => {
  if (simulator) await simulator.dispose()
})

test("MOB-015 D1: single registration, token rotation, A -> B handover blocks A alerts, expired token auto-revokes, and logs redact sensitive content", async () => {
  const store = new D1MobileDeviceStore(db)
  const sentEnvelopes = []
  const deliveryLogs = []
  let nowClockMs = Date.parse("2026-12-26T12:00:00.000Z")

  const coordinator = new D1NotificationDeliveryCoordinator(db, {
    debounceWindowMs: 1000,
    nowMs: () => nowClockMs,
    onDeliveryLogged: (entry) => deliveryLogs.push(entry),
    dispatcher: async (envelope) => {
      sentEnvelopes.push(envelope)
      if (envelope.pushToken === "fcm_expired_token_dead_0000") {
        return {
          delivered: false,
          provider: "fcm",
          status: "invalid_token",
          errorCode: "UNREGISTERED",
        }
      }
      return {
        delivered: true,
        provider: envelope.platform === "ios" ? "apns" : "fcm",
        status: "sent",
        providerMessageId: `msg_${envelope.eventId}`,
      }
    },
  })

  // 1. User A registers device -> repeat call stays 1 active record (idempotent)
  const reg1 = await store.registerDevice({
    userId: USER_A,
    deviceId: "device-shared-015",
    platform: "android",
    pushToken: "fcm_token_user_a_v1_secret",
    channelVersion: 1,
    notificationsEnabled: true,
    soundEnabled: true,
    soundPreference: "nilelink_stamp",
    locale: "ar",
  })
  const reg2 = await store.registerDevice({
    userId: USER_A,
    deviceId: "device-shared-015",
    platform: "android",
    pushToken: "fcm_token_user_a_v1_secret",
    channelVersion: 1,
    notificationsEnabled: true,
    soundEnabled: true,
    soundPreference: "nilelink_stamp",
    locale: "ar",
  })
  assert.equal(reg2.id, reg1.id)
  assert.equal((await store.listActiveDevices(USER_A)).length, 1)

  // 2. Token rotation in place for User A
  const rotated = await store.registerDevice({
    userId: USER_A,
    deviceId: "device-shared-015",
    platform: "android",
    pushToken: "fcm_token_user_a_v2_secret",
    channelVersion: 1,
    notificationsEnabled: true,
    soundEnabled: true,
    soundPreference: "nilelink_stamp",
    locale: "ar",
  })
  assert.equal(rotated.id, reg1.id)
  assert.equal(rotated.pushToken, "fcm_token_user_a_v2_secret")
  assert.equal((await store.listActiveDevices(USER_A)).length, 1)

  // 3. Device moves from User A to User B -> User A's active subscription is IMMEDIATELY revoked!
  await store.registerDevice({
    userId: USER_B,
    deviceId: "device-shared-015",
    platform: "android",
    pushToken: "fcm_token_user_b_v1_secret",
    channelVersion: 1,
    notificationsEnabled: true,
    soundEnabled: true,
    soundPreference: "nilelink_stamp",
    locale: "ar",
  })
  assert.equal((await store.listActiveDevices(USER_A)).length, 0)
  assert.equal((await store.listActiveDevices(USER_B)).length, 1)

  // Dispatch sensitive notification to User A -> MUST send ZERO pushes to the handed-over device!
  await coordinator.dispatchKnownBatch(USER_A, [
    {
      eventId: "evt_a_confidential_1",
      userId: USER_A,
      title: "Secret Alpha Invoice #9988",
      body: "Confidential amount 420,000 USD",
      deepLink: "nilelink://invoices/inv_secret_a",
    },
  ])
  assert.equal(sentEnvelopes.length, 0)

  // Dispatch notification to User B -> MUST arrive for User B only, AND log outcome WITHOUT sensitive body/title/token!
  await coordinator.dispatchKnownBatch(USER_B, [
    {
      eventId: "evt_b_quote_1",
      userId: USER_B,
      title: "Sensitive Beta Quote #7711",
      body: "Private cargo manifest details 95,000 EGP",
      deepLink: "nilelink://quotes/qt_secret_b",
    },
  ])
  assert.equal(sentEnvelopes.length, 1)
  assert.equal(sentEnvelopes[0].userId, USER_B)
  assert.equal(deliveryLogs.length, 1)
  const serializedLog = JSON.stringify(deliveryLogs[0])
  assert.equal(serializedLog.includes("Sensitive Beta Quote"), false)
  assert.equal(serializedLog.includes("Private cargo manifest"), false)
  assert.equal(serializedLog.includes("fcm_token_user_b_v1_secret"), false)
  assert.equal(serializedLog.includes("nilelink://quotes/qt_secret_b"), false)
  assert.equal(deliveryLogs[0].delivered, true)
  assert.equal(deliveryLogs[0].provider, "fcm")

  // 4. Expired / invalid subscription -> auto-revoked on first UNREGISTERED response, NEVER used again!
  await store.registerDevice({
    userId: USER_B,
    deviceId: "device-expired-015",
    platform: "android",
    pushToken: "fcm_expired_token_dead_0000",
    channelVersion: 1,
    notificationsEnabled: true,
    soundEnabled: true,
    soundPreference: "nilelink_stamp",
    locale: "en",
  })
  // Revoke the healthy device first so only the expired token is tested
  await store.revokeDevice(USER_B, "device-shared-015")
  assert.equal((await store.listActiveDevices(USER_B)).length, 1)

  const beforeExpiredCount = sentEnvelopes.length
  await coordinator.dispatchKnownBatch(USER_B, [
    {
      eventId: "evt_b_hits_expired_1",
      userId: USER_B,
      title: "Update 1",
      body: "Body 1",
    },
  ])
  assert.equal(sentEnvelopes.length, beforeExpiredCount + 1)
  assert.equal(deliveryLogs.at(-1)?.tokenRevoked, true)
  assert.equal((await store.listActiveDevices(USER_B)).length, 0)

  // Subsequent dispatch MUST NOT reuse the expired token!
  await coordinator.dispatchKnownBatch(USER_B, [
    {
      eventId: "evt_b_after_expired_2",
      userId: USER_B,
      title: "Update 2",
      body: "Body 2",
    },
  ])
  assert.equal(sentEnvelopes.length, beforeExpiredCount + 1)
})
