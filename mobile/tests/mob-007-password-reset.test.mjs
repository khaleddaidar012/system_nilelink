import assert from "node:assert/strict"
import { test } from "node:test"
import {
  COUNTRY_DIAL_OPTIONS,
  evaluateResetPasswordStrength,
  normalizeResetPhoneInput,
  PasswordResetFlowGuard,
  validateResetIdentifier,
} from "../src/auth/passwordResetCore.ts"
import { redactAuthLogPayload } from "../src/auth/authSessionCore.ts"
import { NileLinkHttpClient } from "../src/services/apiClientCore.ts"
import { TRANSLATIONS } from "../src/i18n/translations.ts"

test("MOB-007: phone normalization handles Arabic digits, international paste, and strips duplicate dial prefixes", () => {
  assert.ok(COUNTRY_DIAL_OPTIONS.some((c) => c.code === "EG" && c.dial === "+20"))
  assert.ok(COUNTRY_DIAL_OPTIONS.some((c) => c.code === "SA" && c.dial === "+966"))

  // Arabic-Indic local Egyptian mobile
  const egLocal = normalizeResetPhoneInput({ dialCode: "+20", rawPhone: "٠١٠ ١٢٣٤ ٥٦٧٨" })
  assert.equal(egLocal.dialCode, "+20")
  assert.equal(egLocal.localNumber, "1012345678")
  assert.equal(egLocal.e164, "+201012345678")
  assert.equal(egLocal.isValid, true)

  // Pasted international with +20 while +20 is already selected -> NO +2020 duplicate!
  const egPasted = normalizeResetPhoneInput({ dialCode: "+20", rawPhone: "+20 010-1234-5678" })
  assert.equal(egPasted.dialCode, "+20")
  assert.equal(egPasted.localNumber, "1012345678")
  assert.equal(egPasted.e164, "+201012345678")
  assert.equal(egPasted.isValid, true)

  // Double-prefixed accidental paste `+20201012345678` -> deduplicated cleanly
  const egDouble = normalizeResetPhoneInput({ dialCode: "+20", rawPhone: "+20201012345678" })
  assert.equal(egDouble.e164, "+201012345678")
  assert.equal(egDouble.localNumber, "1012345678")

  // Pasted Saudi number with `00966` while `+20` was selected -> auto-switches to `+966`
  const saPasted = normalizeResetPhoneInput({ dialCode: "+20", rawPhone: "00966 ٥٠ ١٢٣ ٤٥٦٧" })
  assert.equal(saPasted.dialCode, "+966")
  assert.equal(saPasted.localNumber, "501234567")
  assert.equal(saPasted.e164, "+966501234567")
  assert.equal(saPasted.isValid, true)

  // Local paste containing country digits without `+` (`201012345678` while `+20` selected)
  const egNoPlus = normalizeResetPhoneInput({ dialCode: "+20", rawPhone: "201012345678" })
  assert.equal(egNoPlus.e164, "+201012345678")

  // Short invalid phone rejected
  const invalidPhone = validateResetIdentifier({
    channel: "whatsapp",
    email: "",
    dialCode: "+20",
    rawPhone: "123",
  })
  assert.equal(invalidPhone.valid, false)
  assert.equal(invalidPhone.error, "phone_invalid")
})

test("MOB-007: verifyOnly rejects wrong/expired/wrong-channel OTP before password form and final confirm consumes single-use code", () => {
  const now = 1_750_000_000_000
  const guard = new PasswordResetFlowGuard({
    expectedCode: "739154",
    validChannel: "whatsapp",
    validIdentifier: "+201012345678",
    expiresAtMs: now + 600_000,
  })

  // Wrong code MUST fail before password step
  assert.equal(
    guard.verifyCode({ channel: "whatsapp", identifier: "+201012345678", code: "111111", nowMs: now }).ok,
    false,
  )
  // Wrong channel MUST fail (channel lock preserved)
  assert.equal(
    guard.verifyCode({ channel: "email", identifier: "+201012345678", code: "739154", nowMs: now }).ok,
    false,
  )
  // Expired code MUST fail
  assert.equal(
    guard.verifyCode({
      channel: "whatsapp",
      identifier: "+201012345678",
      code: "739154",
      nowMs: now + 600_001,
    }).ok,
    false,
  )

  // Valid Arabic-Indic OTP passes verifyOnly WITHOUT consuming the code
  assert.equal(
    guard.verifyCode({ channel: "whatsapp", identifier: "+201012345678", code: "٧٣٩١٥٤", nowMs: now }).ok,
    true,
  )

  // Weak password rejected on confirm
  assert.equal(evaluateResetPasswordStrength("weak").isValid, false)
  const weakConfirm = guard.confirmReset({
    channel: "whatsapp",
    identifier: "+201012345678",
    code: "739154",
    newPassword: "weak",
    nowMs: now,
  })
  assert.equal(weakConfirm.ok, false)

  // Strong password with valid code succeeds ONCE
  assert.equal(evaluateResetPasswordStrength("NileLink#2026").isValid, true)
  const okConfirm = guard.confirmReset({
    channel: "whatsapp",
    identifier: "+201012345678",
    code: "739154",
    newPassword: "NileLink#2026",
    nowMs: now,
  })
  assert.equal(okConfirm.ok, true)

  // Reusing the same code after reset fails
  const replay = guard.confirmReset({
    channel: "whatsapp",
    identifier: "+201012345678",
    code: "739154",
    newPassword: "Another#2026",
    nowMs: now,
  })
  assert.equal(replay.ok, false)

  // Log redaction strips reset codes & newPassword
  const redacted = redactAuthLogPayload({
    identifier: "+201012345678",
    channel: "whatsapp",
    code: "739154",
    newPassword: "NileLink#2026",
  })
  assert.equal(redacted.code, "[REDACTED]")
  assert.equal(redacted.newPassword, "[REDACTED]")
})

test("MOB-007: HTTP client sends request, verifyOnly confirm, and final confirm with exact website endpoints and AR/EN key parity", async () => {
  const calls = []
  const client = new NileLinkHttpClient({
    baseUrl: "https://nilelinklogistics.com",
    fetchImpl: async (input, init) => {
      calls.push({ url: String(input), method: init?.method, body: JSON.parse(String(init?.body)) })
      return new Response(JSON.stringify({ success: true, verified: true, expiresInSeconds: 600 }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })
    },
  })

  await client.requestPasswordReset({ identifier: "client@nilelink.test", channel: "email" })
  await client.verifyPasswordResetCode({
    identifier: "client@nilelink.test",
    channel: "email",
    code: "739154",
  })
  await client.confirmPasswordReset({
    identifier: "client@nilelink.test",
    channel: "email",
    code: "739154",
    newPassword: "NileLink#2026",
  })

  assert.equal(calls.length, 3)
  assert.equal(calls[0].url, "https://nilelinklogistics.com/api/auth/password-reset/request")
  assert.deepEqual(calls[0].body, { identifier: "client@nilelink.test", channel: "email" })

  assert.equal(calls[1].url, "https://nilelinklogistics.com/api/auth/password-reset/confirm")
  assert.deepEqual(calls[1].body, {
    identifier: "client@nilelink.test",
    channel: "email",
    code: "739154",
    verifyOnly: true,
  })

  assert.equal(calls[2].url, "https://nilelinklogistics.com/api/auth/password-reset/confirm")
  assert.equal(calls[2].body.verifyOnly, undefined)
  assert.equal(calls[2].body.newPassword, "NileLink#2026")

  assert.deepEqual(Object.keys(TRANSLATIONS.ar).sort(), Object.keys(TRANSLATIONS.en).sort())
})
