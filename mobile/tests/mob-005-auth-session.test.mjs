import assert from "node:assert/strict"
import { test } from "node:test"
import {
  extractSessionFromAuthMe,
  isAccountSuspendedOrBlocked,
  LOGIN_OTP_PURPOSE,
  LoginOtpChallengeGuard,
  normalizeOtpCodeInput,
  redactAuthLogPayload,
  validateSignInCredentials,
} from "../src/auth/authSessionCore.ts"
import { NileLinkHttpClient } from "../src/services/apiClientCore.ts"
import { TRANSLATIONS } from "../src/i18n/translations.ts"

test("MOB-005: credential validation and Latin OTP normalization", () => {
  assert.equal(validateSignInCredentials("", "secret123").identifierError, "identifier_required")
  assert.equal(validateSignInCredentials("user@co.test", "").passwordError, "password_required")
  assert.equal(validateSignInCredentials("user@co.test", "123").passwordError, "password_too_short")
  assert.equal(validateSignInCredentials("user@co.test", "SecurePass123!").valid, true)

  assert.equal(normalizeOtpCodeInput("٤٨٢٩١٠"), "482910")
  assert.equal(normalizeOtpCodeInput("48-29 10999"), "482910")
})

test("MOB-005: LoginOtpChallengeGuard rejects wrong, expired, password_reset, and reused codes; succeeds ONCE", () => {
  const guard = new LoginOtpChallengeGuard(3)
  const now = 1_750_000_000_000
  const challenge = {
    challengeId: "chl_01",
    purpose: LOGIN_OTP_PURPOSE,
    channel: "email",
    maskedDestination: "m***@alexexport.test",
    expiresAtMs: now + 300_000,
    resendAvailableAtMs: now + 45_000,
    attemptsRemaining: 3,
  }

  // 1. Password-reset purpose code is strictly rejected for login
  const wrongPurpose = guard.verify({
    challenge: { ...challenge, purpose: "password_reset" },
    providedCode: "482910",
    expectedCode: "482910",
    nowMs: now,
  })
  assert.equal(wrongPurpose.ok, false)
  if (!wrongPurpose.ok) assert.equal(wrongPurpose.reason, "otp_wrong_purpose")

  // 2. Wrong code rejected
  const wrong = guard.verify({
    challenge,
    providedCode: "000000",
    expectedCode: "482910",
    nowMs: now,
  })
  assert.equal(wrong.ok, false)
  if (!wrong.ok) {
    assert.equal(wrong.reason, "otp_invalid")
    assert.equal(wrong.attemptsRemaining, 2)
  }

  // 3. Expired challenge rejected
  const expired = guard.verify({
    challenge,
    providedCode: "482910",
    expectedCode: "482910",
    nowMs: challenge.expiresAtMs + 1,
  })
  assert.equal(expired.ok, false)
  if (!expired.ok) assert.equal(expired.reason, "otp_expired")

  // 4. Valid code succeeds ONCE
  const ok = guard.verify({
    challenge,
    providedCode: "٤٨٢٩١٠",
    expectedCode: "482910",
    nowMs: now + 1000,
  })
  assert.equal(ok.ok, true)

  // 5. Replaying the exact same valid code is rejected as reused
  const replay = guard.verify({
    challenge,
    providedCode: "482910",
    expectedCode: "482910",
    nowMs: now + 2000,
  })
  assert.equal(replay.ok, false)
  if (!replay.ok) assert.equal(replay.reason, "otp_reused")
})

test("MOB-005: suspended accounts receive zero protected data, logs redact secrets, and 3 concurrent expired requests perform 1 refresh", async () => {
  assert.equal(isAccountSuspendedOrBlocked("suspended", "active"), true)
  assert.equal(isAccountSuspendedOrBlocked("active", "suspended"), true)
  assert.equal(isAccountSuspendedOrBlocked("inactive", "active"), true)
  assert.equal(isAccountSuspendedOrBlocked("active", "active"), false)

  const suspendedMe = extractSessionFromAuthMe({
    authenticated: true,
    user: {
      id: "u_susp",
      email: "susp@example.test",
      role: "customer_admin",
      firstName: "Blocked",
      lastName: "User",
      status: "suspended",
    },
    customer: { id: "c_susp", companyName: "Blocked Co", accountStatus: "active" },
  })
  assert.equal(suspendedMe, null)

  // Log redaction never exposes password, OTP, cookies, or tokens
  const sanitized = redactAuthLogPayload({
    email: "user@example.test",
    password: "SuperSecretPassword!",
    otpCode: "482910",
    authorization: "Bearer eyJhbGciOiJIUzI1NiJ9.secret",
    nested: { refreshToken: "tok_999", note: "OTP 482910 sent with Bearer abc.def" },
  })
  const serialized = JSON.stringify(sanitized)
  assert.doesNotMatch(serialized, /SuperSecretPassword|482910|eyJhbGci|tok_999|abc\.def/)
  assert.equal(sanitized.email, "user@example.test")

  // 3 concurrent calls on expired session => 1 refresh; logout wipes scope & cache
  let refreshCalls = 0
  let refreshed = false
  const client = new NileLinkHttpClient({
    baseUrl: "https://nilelinklogistics.com",
    fetchImpl: async (input) => {
      const url = String(input)
      if (url.endsWith("/api/auth/refresh")) {
        refreshCalls += 1
        await new Promise((r) => setTimeout(r, 10))
        refreshed = true
        return new Response(JSON.stringify({ success: true }), { status: 200 })
      }
      if (url.endsWith("/api/auth/logout")) {
        return new Response(JSON.stringify({ success: true }), { status: 200 })
      }
      if (!refreshed) {
        return new Response(JSON.stringify({ error: "Expired" }), { status: 401 })
      }
      return new Response(JSON.stringify({ requests: [], quotes: [], invoices: [] }), { status: 200 })
    },
  })
  client.scopeGuard.setScope({ userId: "u_1", customerId: "c_1", role: "customer_admin" })
  client.scopeGuard.setCached("requests", [{ id: "r1" }])

  await Promise.all([
    client.listPortalRequests(),
    client.listPortalQuotes(),
    client.listPortalFinancials(),
  ])
  assert.equal(refreshCalls, 1)

  await client.logout()
  assert.equal(client.scopeGuard.getScope(), null)
  assert.equal(client.scopeGuard.getCacheSize(), 0)
  assert.deepEqual(Object.keys(TRANSLATIONS.ar).sort(), Object.keys(TRANSLATIONS.en).sort())
})
