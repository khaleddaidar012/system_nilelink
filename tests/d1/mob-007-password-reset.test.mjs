/**
 * MOB-007 Password Recovery D1 Integration Test (Real Cloudflare D1 / Miniflare).
 *
 * Verifies acceptance criteria directly against the real D1 handlers & routes:
 * 1. Both Email and WhatsApp channels succeed for a test account.
 * 2. Wrong OTP fails `verifyOnly: true` BEFORE password form AND fails final confirm.
 * 3. Unknown accounts do not disclose account existence on `request` or `confirm`.
 * 4. After final confirm succeeds, login works with the NEW password and FAILS with the OLD password,
 *    and reusing the consumed OTP fails.
 */

import assert from "node:assert/strict"
import { after, before, test } from "node:test"
import { Miniflare } from "miniflare"
import { readD1MigrationStatements } from "../../scripts/d1/migrations.mjs"
import { createD1AccountsHandler } from "../../lib/accounts/d1-handlers.ts"
import { hashPassword } from "../../lib/auth/password.ts"

const USER_ID = "0000000000000000000007a1"
const CUST_ID = "0000000000000000000007c1"
const USER_EMAIL = "mob007.reset@example.test"
const USER_PHONE = "+201012345678"
const INITIAL_PASSWORD = "OldPassword#2025"
const EMAIL_NEW_PASSWORD = "EmailNew#2026!"
const WA_NEW_PASSWORD = "WhatsAppNew#2026!"

const envKeys = ["DATABASE_PROVIDER", "D1_MIGRATION_PREVIEW", "JWT_SECRET"]
const originalEnv = Object.fromEntries(envKeys.map((k) => [k, process.env[k]]))

let simulator, db, handler
const sentCodes = []

before(async () => {
  process.env.DATABASE_PROVIDER = "d1"
  process.env.D1_MIGRATION_PREVIEW = "true"
  process.env.JWT_SECRET = "mob007-password-reset-secret-minimum-32-chars!"

  simulator = new Miniflare({
    modules: true,
    script: "export default { fetch() { return new Response('ok') } }",
    d1Databases: { DB: "mob007-reset-db" },
  })
  db = await simulator.getD1Database("DB")
  for (const statement of await readD1MigrationStatements()) {
    await db.prepare(statement).run()
  }

  const now = new Date().toISOString()
  await db
    .prepare("INSERT INTO customers (id, data) VALUES (?, ?)")
    .bind(
      CUST_ID,
      JSON.stringify({
        _id: CUST_ID,
        companyName: "MOB-007 Reset Test Co",
        contactEmail: USER_EMAIL,
        contactPhone: USER_PHONE,
        commercialRegisterNumber: "CR-007",
        taxCardNumber: "TAX-007",
        accountStatus: "active",
        maxAllowedDocuments: 20,
        createdAt: now,
        updatedAt: now,
      }),
    )
    .run()

  await db
    .prepare("INSERT INTO users (id, data) VALUES (?, ?)")
    .bind(
      USER_ID,
      JSON.stringify({
        _id: USER_ID,
        email: USER_EMAIL,
        phone: USER_PHONE,
        passwordHash: await hashPassword(INITIAL_PASSWORD),
        firstName: "Reset",
        lastName: "Tester",
        role: "customer_admin",
        status: "active",
        customerId: CUST_ID,
        emailVerified: true,
        whatsappVerified: true,
        createdAt: now,
        updatedAt: now,
      }),
    )
    .run()

  handler = createD1AccountsHandler(db, {
    sendOtp: async (opts) => {
      sentCodes.push({ channel: opts.channel, to: opts.to, code: opts.code })
      return { success: true, channel: opts.channel, recipient: opts.to, code: opts.code, dispatchedAt: new Date() }
    },
  })
})

after(async () => {
  for (const key of envKeys) {
    if (originalEnv[key] === undefined) delete process.env[key]
    else process.env[key] = originalEnv[key]
  }
  if (simulator) await simulator.dispose()
})

function req(ip = "10.0.7.1") {
  return new Request("https://nilelinklogistics.com/api/auth/password-reset", {
    method: "POST",
    headers: { "x-forwarded-for": ip },
  })
}

test("MOB-007 D1: Email & WhatsApp recovery enforce verifyOnly, block account enumeration, and rotate login password", async () => {
  // 1. Unknown account returns generic non-enumerating 200 on request & generic 400 on verifyOnly
  const unknownReq = await handler({
    action: "password-reset-request",
    request: req("10.0.7.2"),
    input: { identifier: "nobody@missing.test", channel: "email" },
  })
  assert.equal(unknownReq.status, 200)
  const unknownBody = await unknownReq.json()
  assert.equal(unknownBody.expiresInSeconds, 600)

  const unknownVerify = await handler({
    action: "password-reset-confirm",
    request: req("10.0.7.2"),
    input: { identifier: "nobody@missing.test", channel: "email", code: "123456", verifyOnly: true },
  })
  assert.equal(unknownVerify.status, 400)

  // 2. EMAIL channel: request OTP -> same generic message -> wrong code fails verifyOnly -> valid code passes verifyOnly -> confirm rotates password
  const emailReq = await handler({
    action: "password-reset-request",
    request: req("10.0.7.3"),
    input: { identifier: USER_EMAIL, channel: "email" },
  })
  assert.equal(emailReq.status, 200)
  const emailReqBody = await emailReq.json()
  assert.equal(emailReqBody.message, unknownBody.message)

  const emailCode = sentCodes.at(-1)?.code
  assert.ok(emailCode && /^\d{6}$/.test(emailCode))

  // Wrong code MUST fail verifyOnly BEFORE password form
  const wrongVerify = await handler({
    action: "password-reset-confirm",
    request: req("10.0.7.3"),
    input: { identifier: USER_EMAIL, channel: "email", code: "000000", verifyOnly: true },
  })
  assert.equal(wrongVerify.status, 400)

  // Valid code passes verifyOnly WITHOUT consuming OTP
  const okVerify = await handler({
    action: "password-reset-confirm",
    request: req("10.0.7.3"),
    input: { identifier: USER_EMAIL, channel: "email", code: emailCode, verifyOnly: true },
  })
  assert.equal(okVerify.status, 200)
  assert.equal((await okVerify.json()).verified, true)

  // Final confirm with wrong code MUST STILL be rejected by server
  const wrongFinal = await handler({
    action: "password-reset-confirm",
    request: req("10.0.7.3"),
    input: { identifier: USER_EMAIL, channel: "email", code: "999999", newPassword: EMAIL_NEW_PASSWORD },
  })
  assert.equal(wrongFinal.status, 400)

  // Final confirm with valid code succeeds
  const emailConfirm = await handler({
    action: "password-reset-confirm",
    request: req("10.0.7.3"),
    input: { identifier: USER_EMAIL, channel: "email", code: emailCode, newPassword: EMAIL_NEW_PASSWORD },
  })
  assert.equal(emailConfirm.status, 200)

  // Reusing consumed code fails
  const emailReplay = await handler({
    action: "password-reset-confirm",
    request: req("10.0.7.3"),
    input: { identifier: USER_EMAIL, channel: "email", code: emailCode, newPassword: "Another#2026!" },
  })
  assert.equal(emailReplay.status, 400)

  // Login fails with OLD password, succeeds with NEW password
  const loginOld = await handler({
    action: "login",
    request: req("10.0.7.4"),
    input: { identifier: USER_EMAIL, password: INITIAL_PASSWORD },
  })
  assert.equal(loginOld.status, 401)

  const loginNewEmail = await handler({
    action: "login",
    request: req("10.0.7.4"),
    input: { identifier: USER_EMAIL, password: EMAIL_NEW_PASSWORD },
  })
  assert.equal(loginNewEmail.status, 200)

  // 3. WHATSAPP channel: request with normalized E.164 -> verifyOnly -> confirm -> login with new password succeeds & old fails
  const waReq = await handler({
    action: "password-reset-request",
    request: req("10.0.7.5"),
    input: { identifier: USER_PHONE, channel: "whatsapp" },
  })
  assert.equal(waReq.status, 200)
  const waCode = sentCodes.at(-1)?.code
  assert.ok(waCode && /^\d{6}$/.test(waCode))

  // Switching channel during verifyOnly fails
  const wrongChanVerify = await handler({
    action: "password-reset-confirm",
    request: req("10.0.7.5"),
    input: { identifier: USER_PHONE, channel: "email", code: waCode, verifyOnly: true },
  })
  assert.equal(wrongChanVerify.status, 400)

  const waVerify = await handler({
    action: "password-reset-confirm",
    request: req("10.0.7.5"),
    input: { identifier: USER_PHONE, channel: "whatsapp", code: waCode, verifyOnly: true },
  })
  assert.equal(waVerify.status, 200)

  const waConfirm = await handler({
    action: "password-reset-confirm",
    request: req("10.0.7.5"),
    input: { identifier: USER_PHONE, channel: "whatsapp", code: waCode, newPassword: WA_NEW_PASSWORD },
  })
  assert.equal(waConfirm.status, 200)

  const loginOldAfterWa = await handler({
    action: "login",
    request: req("10.0.7.6"),
    input: { identifier: USER_EMAIL, password: EMAIL_NEW_PASSWORD },
  })
  assert.equal(loginOldAfterWa.status, 401)

  const loginNewWa = await handler({
    action: "login",
    request: req("10.0.7.6"),
    input: { identifier: USER_EMAIL, password: WA_NEW_PASSWORD },
  })
  assert.equal(loginNewWa.status, 200)
})
