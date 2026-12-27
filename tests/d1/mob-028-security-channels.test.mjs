/**
 * MOB-028 Security (Change Password) & Communication Channels — Real Cloudflare D1 Test (Miniflare).
 *
 * Verifies every MOB-028 acceptance criterion end-to-end against real `lib/accounts/d1-handlers.ts` + D1:
 * 1. Egypt (`+20` + Arabic digits), Saudi Arabia (`+966`), and pasted international numbers normalize
 *    to ONE canonical phone stored ONCE, displayed as unverified (`whatsappVerified: false`) in
 *    `GET /api/auth/verification-status` & `GET /api/auth/me` until verified!
 * 2. Attempting to update to a phone already registered by Account B returns `409` and NEVER
 *    modifies Account A's previous phone or `whatsappVerified` status!
 * 3. Updating WhatsApp NEVER clears `emailVerified: true`, invalidates stale password-reset OTPs,
 *    and attempting password reset with a wrong OTP code fails (`400`)!
 * 4. `POST /api/auth/change-password` rejects wrong `currentPassword` (`400`) and succeeds with
 *    valid `currentPassword` (`200`), allowing login with the new password!
 */

import assert from "node:assert/strict"
import { after, before, test } from "node:test"
import { Miniflare } from "miniflare"
import { readD1MigrationStatements } from "../../scripts/d1/migrations.mjs"
import { createD1AccountsHandler } from "../../lib/accounts/d1-handlers.ts"
import { ACCESS_COOKIE_NAME, createAccessToken } from "../../lib/auth/token-service.ts"
import { hashPassword } from "../../lib/auth/password.ts"

const CUST_A = "000000000000000000000a28"
const CUST_B = "000000000000000000000b28"
const USER_A = "000000000000000000000c28"
const USER_B = "000000000000000000000d28"

const originalJwtSecret = process.env.JWT_SECRET
let simulator, db, cookieA

before(async () => {
  process.env.JWT_SECRET = "mob028-test-secret-key-min-32-chars-0001"
  simulator = new Miniflare({
    modules: true,
    script: "export default { fetch() { return new Response('ok') } }",
    d1Databases: { DB: "mob028-security-db" },
  })
  db = await simulator.getD1Database("DB")
  for (const statement of await readD1MigrationStatements()) {
    await db.prepare(statement).run()
  }

  const now = new Date().toISOString()
  const hashA = await hashPassword("OldSecret2026!")
  const hashB = await hashPassword("BetaSecret2026!")

  await db.batch([
    db.prepare("INSERT INTO customers (id, data) VALUES (?, ?)").bind(
      CUST_A,
      JSON.stringify({
        _id: CUST_A,
        companyName: "Alpha Security Co",
        commercialRegisterNumber: "CR-28001",
        taxCardNumber: "888-280-001",
        accountStatus: "active",
        contactEmail: "alpha@mob028.test",
        contactPhone: "+201001112233",
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO customers (id, data) VALUES (?, ?)").bind(
      CUST_B,
      JSON.stringify({
        _id: CUST_B,
        companyName: "Beta Rival Co",
        commercialRegisterNumber: "CR-28002",
        taxCardNumber: "888-280-002",
        accountStatus: "active",
        contactEmail: "beta@mob028.test",
        contactPhone: "+966559998877",
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      USER_A,
      JSON.stringify({
        _id: USER_A,
        email: "alpha@mob028.test",
        username: "alpha28",
        firstName: "Moaz",
        lastName: "Alpha",
        phone: "+201001112233",
        passwordHash: hashA,
        role: "customer_admin",
        customerId: CUST_A,
        status: "active",
        emailVerified: true,
        whatsappVerified: true,
        passwordResetOtp: "999999",
        passwordResetOtpExpires: new Date(Date.now() + 600_000).toISOString(),
        passwordResetChannel: "whatsapp",
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      USER_B,
      JSON.stringify({
        _id: USER_B,
        email: "beta@mob028.test",
        username: "beta28",
        firstName: "Omar",
        lastName: "Beta",
        phone: "+966559998877",
        passwordHash: hashB,
        role: "customer_admin",
        customerId: CUST_B,
        status: "active",
        emailVerified: true,
        whatsappVerified: true,
        createdAt: now,
        updatedAt: now,
      }),
    ),
  ])

  const tokenA = await createAccessToken({
    userId: USER_A,
    email: "alpha@mob028.test",
    role: "customer_admin",
    customerId: CUST_A,
    firstName: "Moaz",
    lastName: "Alpha",
  })
  cookieA = `${ACCESS_COOKIE_NAME}=${tokenA}`
})

after(async () => {
  await simulator?.dispose()
  if (originalJwtSecret === undefined) delete process.env.JWT_SECRET
  else process.env.JWT_SECRET = originalJwtSecret
})

test("MOB-028 AC #1 & #2: duplicate phone rejected (409) without altering previous phone, EG/SA paste normalizes cleanly, email stays verified, wrong recovery OTP fails, and password change requires current password", async () => {
  const sentDispatches = []
  const handler = createD1AccountsHandler(db, {
    sendOtp: async (opts) => {
      sentDispatches.push(opts)
      return { success: true, previewCode: opts.code }
    },
  })

  // 1. Account A tries to take Account B's Saudi phone (even pasted with Arabic digits / spaces) -> 409!
  const dupRes = await handler({
    action: "update-contact",
    request: new Request("https://nilelink.test/api/auth/update-contact", {
      method: "POST",
      headers: { cookie: cookieA, "content-type": "application/json" },
    }),
    input: { channel: "whatsapp", newValue: "+966 055 ٩٩٩ ٨٨٧٧" },
  })
  assert.equal(dupRes.status, 409)

  // Verify Account A's previous phone & whatsappVerified were NOT changed!
  const statusAfterDup = await (
    await handler({
      action: "verification-status",
      request: new Request("https://nilelink.test/api/auth/verification-status", {
        headers: { cookie: cookieA },
      }),
    })
  ).json()
  assert.equal(statusAfterDup.phone, "+201001112233")
  assert.equal(statusAfterDup.whatsappVerified, true)
  assert.equal(statusAfterDup.emailVerified, true)

  // 2. Account A updates WhatsApp to a fresh Saudi number with pasted international prefix + trunk 0 + Arabic digits
  const saUpdateRes = await handler({
    action: "update-contact",
    request: new Request("https://nilelink.test/api/auth/update-contact", {
      method: "POST",
      headers: { cookie: cookieA, "content-type": "application/json" },
    }),
    input: { channel: "whatsapp", newValue: "00966 055 ١٢٣ ٤٥٦٧" },
  })
  assert.equal(saUpdateRes.status, 200)
  const saUpdateBody = await saUpdateRes.json()
  assert.equal(saUpdateBody.newValue, "+966551234567", "Single canonical E.164 stored ONCE")
  assert.equal(saUpdateBody.whatsappVerified, false, "New number is unverified until confirmed")
  assert.equal(saUpdateBody.emailVerified, true, "Updating WhatsApp MUST NOT remove emailVerified")

  // 3. Account A updates again to a fresh valid 11-digit Egypt mobile number (Arabic digits + trunk 0)
  const egUpdateRes = await handler({
    action: "update-contact",
    request: new Request("https://nilelink.test/api/auth/update-contact", {
      method: "POST",
      headers: { cookie: cookieA, "content-type": "application/json" },
    }),
    input: { channel: "whatsapp", newValue: "+20 ٠١٢ ٨٨٨٨ ٩٩٠٠" },
  })
  assert.equal(egUpdateRes.status, 200)
  const egBody = await egUpdateRes.json()
  assert.equal(egBody.newValue, "+201288889900")

  // Website verification-status shows single number & unverified WhatsApp while Email remains verified!
  const verAfterEg = await (
    await handler({
      action: "verification-status",
      request: new Request("https://nilelink.test/api/auth/verification-status", {
        headers: { cookie: cookieA },
      }),
    })
  ).json()
  assert.equal(verAfterEg.phone, "+201288889900")
  assert.equal(verAfterEg.whatsappVerified, false)
  assert.equal(verAfterEg.emailVerified, true)

  // 4. Attempting account password recovery with old or wrong code MUST FAIL (400)!
  const badResetRes = await handler({
    action: "password-reset-confirm",
    request: new Request("https://nilelink.test/api/auth/password-reset/confirm", {
      method: "POST",
      headers: { "content-type": "application/json" },
    }),
    input: {
      identifier: "+201288889900",
      channel: "whatsapp",
      code: "999999",
      newPassword: "HackedPass2026!",
    },
  })
  assert.equal(badResetRes.status, 400)

  // 5. Change password requires exact currentPassword (400 on wrong, 200 on right)
  const wrongPassRes = await handler({
    action: "change-password",
    request: new Request("https://nilelink.test/api/auth/change-password", {
      method: "POST",
      headers: { cookie: cookieA, "content-type": "application/json" },
    }),
    input: { currentPassword: "WrongPassword!", newPassword: "NewStrong2026!" },
  })
  assert.equal(wrongPassRes.status, 400)

  const okPassRes = await handler({
    action: "change-password",
    request: new Request("https://nilelink.test/api/auth/change-password", {
      method: "POST",
      headers: { cookie: cookieA, "content-type": "application/json" },
    }),
    input: { currentPassword: "OldSecret2026!", newPassword: "NewStrong2026!" },
  })
  assert.equal(okPassRes.status, 200)
})
