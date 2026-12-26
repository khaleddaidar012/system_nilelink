/**
 * MOB-012 Channel Verification & Compliance Approval — Real Cloudflare D1 Integration Test.
 *
 * Verifies every MOB-012 acceptance criterion against real D1 + `createD1AccountsHandler`:
 * 1. Registering a company starts with `emailVerified: false`, `whatsappVerified: false`, `accountStatus: "unverified"`.
 * 2. Sending & verifying Email OTP sets `emailVerified: true` while `whatsappVerified` REMAINS `false`.
 * 3. Cross-channel codes FAIL (`400`): Email OTP cannot verify WhatsApp, and WhatsApp manual code cannot verify Email.
 * 4. Verifying WhatsApp independently sets `whatsappVerified: true`.
 * 5. A customer CANNOT self-approve via `customer-status` (`403`) — never bypasses compliance review!
 * 6. When a staff admin approves the company (`customer-status { accountStatus: "active" }`),
 *    the very next `GET /api/auth/me` returns `accountStatus: "active"`, transitioning the mobile
 *    stage machine (`resolveAccountOnboardingStage`) immediately to `"approved"`.
 */

import assert from "node:assert/strict"
import { after, before, test } from "node:test"
import { Miniflare } from "miniflare"
import { readD1MigrationStatements } from "../../scripts/d1/migrations.mjs"
import { createD1AccountsHandler } from "../../lib/accounts/d1-handlers.ts"
import { manualWhatsappCode } from "../../lib/auth/manual-whatsapp-code.ts"
import { ACCESS_COOKIE_NAME, createAccessToken } from "../../lib/auth/token-service.ts"
import { resolveAccountOnboardingStage } from "../../mobile/src/auth/accountOnboardingCore.ts"

const STAFF_ID = "000000000000000000000a12"
const originalJwtSecret = process.env.JWT_SECRET

let simulator, db, staffCookie

before(async () => {
  process.env.JWT_SECRET = "mob012-test-secret-key-min-32-chars-0001"
  simulator = new Miniflare({
    modules: true,
    script: "export default { fetch() { return new Response('ok') } }",
    d1Databases: { DB: "mob012-onboarding-db" },
  })
  db = await simulator.getD1Database("DB")
  for (const statement of await readD1MigrationStatements()) {
    await db.prepare(statement).run()
  }

  const now = new Date().toISOString()
  await db
    .prepare("INSERT INTO users (id, data) VALUES (?, ?)")
    .bind(
      STAFF_ID,
      JSON.stringify({
        _id: STAFF_ID,
        email: "compliance.admin@nilelink.test",
        firstName: "Salma",
        lastName: "Compliance",
        role: "super_admin",
        status: "active",
        staffPermissions: { canManageCustomers: true, canReviewDocuments: true },
        createdAt: now,
        updatedAt: now,
      }),
    )
    .run()

  const staffToken = await createAccessToken({
    userId: STAFF_ID,
    email: "compliance.admin@nilelink.test",
    role: "super_admin",
    firstName: "Salma",
    lastName: "Compliance",
  })
  staffCookie = `${ACCESS_COOKIE_NAME}=${staffToken}`
})

after(async () => {
  process.env.JWT_SECRET = originalJwtSecret
  if (simulator) await simulator.dispose()
})

test("MOB-012 D1: independent email & WhatsApp OTP verification, cross-channel rejection, anti-bypass, and immediate staff approval visibility", async () => {
  const dispatchedOtps = []
  const accounts = createD1AccountsHandler(db, {
    sendOtp: async (opts) => {
      dispatchedOtps.push(opts)
      return { success: true, channel: opts.channel, recipient: opts.to, code: opts.code, previewCode: opts.code, dispatchedAt: new Date() }
    },
  })

  const req = (path, cookie) =>
    new Request(`https://nilelinklogistics.com${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(cookie ? { cookie } : {}),
      },
    })

  // 1. Register new company
  const regRes = await accounts({
    action: "register",
    request: req("/api/auth/register"),
    input: {
      companyName: "Red Sea Freight Co.",
      commercialRegisterNumber: "CR-012-001",
      taxCardNumber: "777-888-999",
      industry: "Logistics & Trade",
      country: "Egypt",
      city: "Alexandria",
      firstName: "Hossam",
      lastName: "Gamal",
      email: "hossam@redsea-freight.test",
      phone: "+201001234567",
      password: "StrongPassword!123",
    },
  })
  assert.equal(regRes.status, 201)
  const regBody = await regRes.json()
  const customerId = regBody.user.customerId
  const userCookie = `${ACCESS_COOKIE_NAME}=${regRes.cookies.get(ACCESS_COOKIE_NAME).value}`

  // Initial verification status: BOTH false
  const status0 = await (await accounts({ action: "verification-status", request: req("/api/auth/verification-status", userCookie) })).json()
  assert.equal(status0.emailVerified, false)
  assert.equal(status0.whatsappVerified, false)

  // 2. Dispatch Email OTP & compute WhatsApp code
  const sendEmailRes = await accounts({
    action: "send-otp",
    request: req("/api/auth/send-otp", userCookie),
    input: { channel: "email" },
  })
  assert.equal(sendEmailRes.status, 200)
  const emailOtp = dispatchedOtps[0]?.code
  assert.match(emailOtp, /^\d{6}$/)

  const waCode = manualWhatsappCode("+201001234567")
  assert.ok(waCode && /^\d{6}$/.test(waCode))

  // 3. Cross-channel rejections (Acceptance criterion #1)
  if (emailOtp !== waCode) {
    const emailCodeInWhatsapp = await accounts({
      action: "verify-otp",
      request: req("/api/auth/verify-otp", userCookie),
      input: { channel: "whatsapp", code: emailOtp },
    })
    assert.equal(emailCodeInWhatsapp.status, 400)

    const waCodeInEmail = await accounts({
      action: "verify-otp",
      request: req("/api/auth/verify-otp", userCookie),
      input: { channel: "email", code: waCode },
    })
    assert.equal(waCodeInEmail.status, 400)
  }

  // 4. Verify Email ONLY -> whatsappVerified MUST remain false!
  const verifyEmailRes = await accounts({
    action: "verify-otp",
    request: req("/api/auth/verify-otp", userCookie),
    input: { channel: "email", code: emailOtp },
  })
  assert.equal(verifyEmailRes.status, 200)
  const verifyEmailBody = await verifyEmailRes.json()
  assert.equal(verifyEmailBody.emailVerified, true)
  assert.equal(verifyEmailBody.whatsappVerified, false)

  // 5. Verify WhatsApp independently -> both channels now true
  const verifyWaRes = await accounts({
    action: "verify-otp",
    request: req("/api/auth/verify-otp", userCookie),
    input: { channel: "whatsapp", code: waCode },
  })
  assert.equal(verifyWaRes.status, 200)
  const verifyWaBody = await verifyWaRes.json()
  assert.equal(verifyWaBody.emailVerified, true)
  assert.equal(verifyWaBody.whatsappVerified, true)

  // 6. Acceptance criterion #2: Customer CANNOT bypass compliance review by calling customer-status
  const bypassAttempt = await accounts({
    action: "customer-status",
    id: customerId,
    request: req(`/api/admin/customers/${customerId}/status`, userCookie),
    input: { accountStatus: "active", statusReason: "Self-approved bypass attempt" },
  })
  assert.equal(bypassAttempt.status, 403)

  // Before staff approval, mobile stage resolver stays at setup_checklist / under_review (NEVER approved)
  const meBefore = await (await accounts({ action: "me", request: req("/api/auth/me", userCookie) })).json()
  assert.equal(meBefore.customer.accountStatus, "unverified")
  assert.notEqual(
    resolveAccountOnboardingStage({
      companyName: meBefore.customer.companyName,
      accountStatus: meBefore.customer.accountStatus,
      verification: {
        email: meBefore.user.email,
        phone: meBefore.user.phone,
        emailVerified: meBefore.user.emailVerified,
        whatsappVerified: meBefore.user.whatsappVerified,
        firstName: meBefore.user.firstName,
        lastName: meBefore.user.lastName,
      },
      documents: [],
    }),
    "approved",
  )

  // 7. Staff approves the company on the website -> immediately reflected on mobile refresh!
  const staffApproveRes = await accounts({
    action: "customer-status",
    id: customerId,
    request: req(`/api/admin/customers/${customerId}/status`, staffCookie),
    input: { accountStatus: "active", statusReason: "All corporate compliance documents verified." },
  })
  assert.equal(staffApproveRes.status, 200)

  const meAfter = await (await accounts({ action: "me", request: req("/api/auth/me", userCookie) })).json()
  assert.equal(meAfter.customer.accountStatus, "active")
  const stageAfterApproval = resolveAccountOnboardingStage({
    companyName: meAfter.customer.companyName,
    accountStatus: meAfter.customer.accountStatus,
    verification: {
      email: meAfter.user.email,
      phone: meAfter.user.phone,
      emailVerified: meAfter.user.emailVerified,
      whatsappVerified: meAfter.user.whatsappVerified,
      firstName: meAfter.user.firstName,
      lastName: meAfter.user.lastName,
    },
    documents: [],
  })
  assert.equal(stageAfterApproval, "approved")
})
