/**
 * MOB-040 — Shared Privacy & Account Deletion (iOS, Android & Public Web), Sub-Account
 * Isolation, Sole-Admin Handoff/Closure, Idempotent Replay, Cross-Company Isolation,
 * Non-Sensitive Status Lookup & Backup-Restore Tombstone Guard — Real Cloudflare D1 Test (Miniflare).
 */

import assert from "node:assert/strict"
import { after, before, test } from "node:test"
import { Miniflare } from "miniflare"
import { readD1MigrationStatements } from "../../scripts/d1/migrations.mjs"
import { createD1AccountsHandler } from "../../lib/accounts/d1-handlers.ts"
import { createAccessToken } from "../../lib/auth/token-service.ts"
import { hashPassword } from "../../lib/auth/password.ts"
import {
  applyDeletionTombstones,
  handleAccountDeletionPreflight,
  handleAuthenticatedAccountDeletion,
  handlePublicDeletionStatus,
  handlePublicWebAccountDeletion,
} from "../../lib/workflows/account-deletion.ts"

const CUST_A = "000000000000000000001a40"
const CUST_B = "000000000000000000002b40"
const CUST_SOLE = "000000000000000000003c40"

const USER_ADMIN_A = "000000000000000000011a40"
const USER_SUB_A = "000000000000000000012a40"
const USER_PEER_A = "000000000000000000013a40"
const USER_ADMIN_B = "000000000000000000021b40"
const USER_SOLE = "000000000000000000031c40"

const PASS_PLAIN = "NileLink#2026!"
const originalJwtSecret = process.env.JWT_SECRET

let simulator, db, accountsHandler
let tokenAdminA, tokenSubA, tokenSole
let passHash

function makeReq(path, token, init = {}) {
  return new Request(`https://nilelinklogistics.com${path}`, {
    method: init.method ?? "GET",
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init.idempotencyKey ? { "Idempotency-Key": init.idempotencyKey } : {}),
      ...(init.body ? { "Content-Type": "application/json" } : {}),
    },
    ...(init.body ? { body: JSON.stringify(init.body) } : {}),
  })
}

before(async () => {
  process.env.JWT_SECRET = "mob040-privacy-deletion-secret-min-32-chars!"
  simulator = new Miniflare({
    modules: true,
    script: "export default { fetch() { return new Response('ok') } }",
    d1Databases: { DB: "mob040-deletion-db" },
  })
  db = await simulator.getD1Database("DB")
  for (const statement of await readD1MigrationStatements()) {
    await db.prepare(statement).run()
  }

  accountsHandler = createD1AccountsHandler(db)
  passHash = await hashPassword(PASS_PLAIN)
  const now = new Date().toISOString()

  await db.batch([
    db.prepare("INSERT INTO customers (id, data) VALUES (?, ?)").bind(
      CUST_A,
      JSON.stringify({ _id: CUST_A, companyName: "Delta Trade Exports", accountStatus: "active", createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO customers (id, data) VALUES (?, ?)").bind(
      CUST_B,
      JSON.stringify({ _id: CUST_B, companyName: "Red Sea Maritime", accountStatus: "active", createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO customers (id, data) VALUES (?, ?)").bind(
      CUST_SOLE,
      JSON.stringify({ _id: CUST_SOLE, companyName: "Solo Importers Ltd", accountStatus: "active", createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      USER_ADMIN_A,
      JSON.stringify({ _id: USER_ADMIN_A, email: "adminA@mob040.test", firstName: "Nadia", lastName: "Admin", role: "customer_admin", customerId: CUST_A, isSubAccount: false, passwordHash: passHash, status: "active", createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      USER_SUB_A,
      JSON.stringify({ _id: USER_SUB_A, email: "subA@mob040.test", firstName: "Omar", lastName: "Sub", role: "customer", customerId: CUST_A, isSubAccount: true, passwordHash: passHash, status: "active", createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      USER_PEER_A,
      JSON.stringify({ _id: USER_PEER_A, email: "peerA@mob040.test", firstName: "Sara", lastName: "Peer", role: "customer", customerId: CUST_A, isSubAccount: true, passwordHash: passHash, status: "active", createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      USER_ADMIN_B,
      JSON.stringify({ _id: USER_ADMIN_B, email: "adminB@mob040.test", firstName: "Karim", lastName: "B", role: "customer_admin", customerId: CUST_B, isSubAccount: false, passwordHash: passHash, status: "active", createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      USER_SOLE,
      JSON.stringify({ _id: USER_SOLE, email: "sole@mob040.test", firstName: "Tarek", lastName: "Sole", role: "customer_admin", customerId: CUST_SOLE, isSubAccount: false, passwordHash: passHash, status: "active", createdAt: now, updatedAt: now }),
    ),
    // Seed push devices for subA and adminB (company B must stay active!)
    db.prepare(
      `INSERT INTO mobile_push_devices (id, userId, deviceId, platform, pushToken, channelVersion, notificationsEnabled, soundEnabled, soundPreference, locale, createdAt, updatedAt)
       VALUES (?, ?, ?, 'ios', ?, 1, 1, 1, 'nilelink_stamp', 'ar', ?, ?)`,
    ).bind("dev_sub_a", USER_SUB_A, "ios-dev-subA", "apns-token-subA-001", now, now),
    db.prepare(
      `INSERT INTO mobile_push_devices (id, userId, deviceId, platform, pushToken, channelVersion, notificationsEnabled, soundEnabled, soundPreference, locale, createdAt, updatedAt)
       VALUES (?, ?, ?, 'android', ?, 1, 1, 1, 'nilelink_stamp', 'en', ?, ?)`,
    ).bind("dev_admin_b", USER_ADMIN_B, "and-dev-adminB", "fcm-token-adminB-001", now, now),
  ])

  tokenAdminA = await createAccessToken({ userId: USER_ADMIN_A, email: "adminA@mob040.test", role: "customer_admin", customerId: CUST_A })
  tokenSubA = await createAccessToken({ userId: USER_SUB_A, email: "subA@mob040.test", role: "customer", customerId: CUST_A })
  tokenSole = await createAccessToken({ userId: USER_SOLE, email: "sole@mob040.test", role: "customer_admin", customerId: CUST_SOLE })
})

after(async () => {
  await simulator?.dispose()
  if (originalJwtSecret === undefined) delete process.env.JWT_SECRET
  else process.env.JWT_SECRET = originalJwtSecret
})

test("MOB-040 D1 AC #1 & #2: sub-account deletion isolates parent company & Company B, revokes push & login, and is idempotent", async () => {
  // Preflight identifies sub-account cleanly
  const preRes = await handleAccountDeletionPreflight(db, makeReq("/api/auth/account-deletion", tokenSubA))
  assert.equal(preRes.status, 200)
  const pre = await preRes.json()
  assert.equal(pre.account.isSubAccount, true)
  assert.equal(pre.impact.companyRecordsPreserved, true)

  // Wrong password rejected (401)
  const badPass = await handleAuthenticatedAccountDeletion(
    db,
    makeReq("/api/auth/account-deletion", tokenSubA, {
      method: "POST",
      idempotencyKey: "mob040_subA_wrongpass",
      body: { currentPassword: "WrongPassword!", sourceChannel: "ios" },
    }),
  )
  assert.equal(badPass.status, 401)

  // Valid sub-account deletion succeeds (201)
  const delRes = await handleAuthenticatedAccountDeletion(
    db,
    makeReq("/api/auth/account-deletion", tokenSubA, {
      method: "POST",
      idempotencyKey: "mob040_subA_delete_001",
      body: { currentPassword: PASS_PLAIN, sourceChannel: "ios" },
    }),
  )
  assert.equal(delRes.status, 201)
  const receipt1 = await delRes.json()
  assert.equal(receipt1.replayed, false)
  assert.match(receipt1.trackingReference, /^NL-DEL-\d{8}-[A-F0-9]{6}$/)

  // Idempotent replay with SAME key returns 200 replayed: true & IDENTICAL tracking ref!
  const replayRes = await handleAuthenticatedAccountDeletion(
    db,
    makeReq("/api/auth/account-deletion", tokenSubA, {
      method: "POST",
      idempotencyKey: "mob040_subA_delete_001",
      body: { currentPassword: PASS_PLAIN, sourceChannel: "ios" },
    }),
  )
  assert.equal(replayRes.status, 200)
  const receipt2 = await replayRes.json()
  assert.equal(receipt2.replayed, true)
  assert.equal(receipt2.trackingReference, receipt1.trackingReference)

  // Deleted sub-account CANNOT log in or access /api/auth/me on Web or Mobile!
  const loginAfter = await accountsHandler({
    action: "login",
    request: makeReq("/api/auth/login", null, { method: "POST" }),
    input: { identifier: "subA@mob040.test", password: PASS_PLAIN },
  })
  assert.equal(loginAfter.status, 401)

  const meAfter = await accountsHandler({
    action: "me",
    request: makeReq("/api/auth/me", tokenSubA),
  })
  assert.equal(meAfter.status, 401)

  // Sub-account push device revoked, while Company B push device & user remain 100% untouched!
  const subDev = await db.prepare("SELECT revokedAt, notificationsEnabled FROM mobile_push_devices WHERE id = 'dev_sub_a'").first()
  assert.ok(subDev.revokedAt)
  assert.equal(subDev.notificationsEnabled, 0)

  const bDev = await db.prepare("SELECT revokedAt, notificationsEnabled FROM mobile_push_devices WHERE id = 'dev_admin_b'").first()
  assert.equal(bDev.revokedAt, null)
  assert.equal(bDev.notificationsEnabled, 1)

  // Parent company CUST_A remains active & Admin A still intact!
  const custA = JSON.parse((await db.prepare("SELECT data FROM customers WHERE id = ?").bind(CUST_A).first()).data)
  assert.equal(custA.accountStatus, "active")
})

test("MOB-040 D1 AC #2: company admin handoff blocks cross-company transfer and promotes same-company peer", async () => {
  // Rejects missing transfer when peer exists (409)
  const needTransfer = await handleAuthenticatedAccountDeletion(
    db,
    makeReq("/api/auth/account-deletion", tokenAdminA, {
      method: "POST",
      idempotencyKey: "mob040_adminA_missing_peer",
      body: { currentPassword: PASS_PLAIN, sourceChannel: "android" },
    }),
  )
  assert.equal(needTransfer.status, 409)
  const needJson = await needTransfer.json()
  assert.equal(needJson.code, "ADMIN_TRANSFER_REQUIRED")
  assert.equal(needJson.eligibleSuccessors.length, 1)
  assert.equal(needJson.eligibleSuccessors[0].id, USER_PEER_A)

  // Rejects cross-company successor from CUST_B (403)
  const crossTransfer = await handleAuthenticatedAccountDeletion(
    db,
    makeReq("/api/auth/account-deletion", tokenAdminA, {
      method: "POST",
      idempotencyKey: "mob040_adminA_cross_co",
      body: { currentPassword: PASS_PLAIN, sourceChannel: "android", transferAdminToUserId: USER_ADMIN_B },
    }),
  )
  assert.equal(crossTransfer.status, 403)

  // Valid same-company transfer promotes USER_PEER_A -> customer_admin and erases USER_ADMIN_A!
  const okTransfer = await handleAuthenticatedAccountDeletion(
    db,
    makeReq("/api/auth/account-deletion", tokenAdminA, {
      method: "POST",
      idempotencyKey: "mob040_adminA_transfer_ok",
      body: { currentPassword: PASS_PLAIN, sourceChannel: "android", transferAdminToUserId: USER_PEER_A },
    }),
  )
  assert.equal(okTransfer.status, 201)
  const transferJson = await okTransfer.json()
  assert.equal(transferJson.transferredAdmin, true)

  const promotedPeer = JSON.parse((await db.prepare("SELECT data FROM users WHERE id = ?").bind(USER_PEER_A).first()).data)
  assert.equal(promotedPeer.role, "customer_admin")
  assert.equal(promotedPeer.isSubAccount, false)
})

test("MOB-040 D1 AC #1, #2 & #3: public web sole-admin deletion, unauthenticated status lookup (zero PII) & backup-restore tombstone guard", async () => {
  // Public web deletion (after uninstalling mobile app) for sole company admin
  const pubDel = await handlePublicWebAccountDeletion(
    db,
    makeReq("/api/public/account-deletion", null, {
      method: "POST",
      idempotencyKey: "mob040_web_sole_001",
      body: { email: "sole@mob040.test", password: PASS_PLAIN, soleAdminClosureConfirmed: true },
    }),
  )
  assert.equal(pubDel.status, 201)
  const pubJson = await pubDel.json()
  assert.equal(pubJson.sourceChannel, "web")
  assert.equal(pubJson.accountKind, "sole_admin")

  // Public unauthenticated status lookup works WITHOUT login and contains ZERO PII!
  const statusRes = await handlePublicDeletionStatus(
    db,
    makeReq(`/api/public/account-deletion/status?ref=${pubJson.trackingReference}`, null),
  )
  assert.equal(statusRes.status, 200)
  const statusText = await statusRes.text()
  assert.equal(statusText.includes("sole@mob040.test"), false)
  assert.equal(statusText.includes(USER_SOLE), false)
  const statusObj = JSON.parse(statusText)
  assert.equal(statusObj.status, "completed")
  assert.equal(statusObj.trackingReference, pubJson.trackingReference)

  // Backup-restore resurrection guard: simulate an old backup restoring USER_SUB_A back to active!
  const now = new Date().toISOString()
  await db.batch([
    db.prepare("UPDATE users SET data = ? WHERE id = ?").bind(
      JSON.stringify({ _id: USER_SUB_A, email: "subA@mob040.test", firstName: "Omar", lastName: "Sub", role: "customer", customerId: CUST_A, passwordHash: passHash, status: "active", createdAt: now, updatedAt: now }),
      USER_SUB_A,
    ),
    db.prepare("UPDATE mobile_push_devices SET revokedAt = NULL, notificationsEnabled = 1 WHERE id = 'dev_sub_a'"),
  ])

  const guardReport = await applyDeletionTombstones(db)
  assert.ok(guardReport.reScrubbedUsers >= 1)
  assert.ok(guardReport.revokedDevices >= 1)

  const reScrubbed = JSON.parse((await db.prepare("SELECT data FROM users WHERE id = ?").bind(USER_SUB_A).first()).data)
  assert.equal(reScrubbed.status, "deleted")
  assert.equal(reScrubbed.passwordHash, "ERASED_ACCOUNT_TOMBSTONE")
  assert.equal(reScrubbed.email.includes("subA@mob040.test"), false)
})
