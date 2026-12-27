/**
 * MOB-028 — Security & Communication Channels Core Unit Tests:
 * - Egypt (+20), Saudi Arabia (+966), Arabic-Indic digits, and international paste normalization.
 * - Change-password complexity & required `currentPassword` validation.
 * - Independent Email vs WhatsApp state transitions & unchanged state on 409 conflict.
 */

import assert from "node:assert/strict"
import test from "node:test"
import {
  applyContactChannelUpdateResult,
  normalizeChannelPhoneInput,
  splitPhoneIntoDialAndLocal,
  validateChangePasswordDraft,
  validateEmailChannelUpdate,
  validateWhatsappChannelUpdate,
} from "../src/portal/securityChannelsCore.ts"

test("MOB-028: normalizes Egypt, Saudi Arabia, Arabic digits & international paste to ONE canonical E.164 without duplicate prefix", () => {
  // Egypt local with Arabic-Indic digits & leading trunk 0
  const eg = normalizeChannelPhoneInput({ dialCode: "+20", rawLocalOrPasted: "٠١٠١٢٣٤٥٦٧٨" })
  assert.equal(eg.isValid, true)
  assert.equal(eg.dialCode, "+20")
  assert.equal(eg.e164, "+201012345678")

  // Saudi local with leading 0
  const sa = normalizeChannelPhoneInput({ dialCode: "+966", rawLocalOrPasted: "055 123 4567" })
  assert.equal(sa.isValid, true)
  assert.equal(sa.dialCode, "+966")
  assert.equal(sa.e164, "+966551234567")

  // International paste (+966...) while dial selector was on +20 -> switches cleanly to +966 without duplicating +20
  const pastedSa = normalizeChannelPhoneInput({ dialCode: "+20", rawLocalOrPasted: "+966 055 987 6543" })
  assert.equal(pastedSa.isValid, true)
  assert.equal(pastedSa.dialCode, "+966")
  assert.equal(pastedSa.e164, "+966559876543")

  // International paste with 00 prefix & duplicate dial code
  const pasted00 = normalizeChannelPhoneInput({ dialCode: "+20", rawLocalOrPasted: "0020 012 345 6789" })
  assert.equal(pasted00.isValid, true)
  assert.equal(pasted00.e164, "+20123456789")

  // Splitting stored E.164 back into dial + local
  assert.deepEqual(splitPhoneIntoDialAndLocal("+966551234567"), {
    dialCode: "+966",
    localNumber: "551234567",
  })
})

test("MOB-028: password validation requires currentPassword + complexity, and channel reducer keeps Email & WhatsApp strictly independent", () => {
  const missingCurrent = validateChangePasswordDraft(
    { currentPassword: "", newPassword: "NewPass2026!", confirmPassword: "NewPass2026!" },
    "en",
  )
  assert.equal(missingCurrent.valid, false)
  assert.ok(missingCurrent.fieldErrors.currentPassword)

  const weakPass = validateChangePasswordDraft(
    { currentPassword: "OldPass2026!", newPassword: "weak", confirmPassword: "weak" },
    "en",
  )
  assert.equal(weakPass.valid, false)
  assert.ok(weakPass.fieldErrors.newPassword)

  const okPass = validateChangePasswordDraft(
    { currentPassword: "OldPass2026!", newPassword: "NewStrong2026!", confirmPassword: "NewStrong2026!" },
    "en",
  )
  assert.equal(okPass.valid, true)

  const baseline = {
    email: "alpha@co.eg",
    phone: "+201001234567",
    emailVerified: true,
    whatsappVerified: true,
    firstName: "Moaz",
    lastName: "Client",
  }

  // Rejected duplicate phone MUST leave previous phone and verification untouched!
  const afterRejected = applyContactChannelUpdateResult(baseline, {
    ok: false,
    error: "409 duplicate",
  })
  assert.deepEqual(afterRejected, baseline)

  // Updating WhatsApp MUST invalidate ONLY whatsappVerified (emailVerified stays TRUE!)
  const afterWaChange = applyContactChannelUpdateResult(baseline, {
    ok: true,
    channel: "whatsapp",
    newValue: "+966551234567",
  })
  assert.equal(afterWaChange.phone, "+966551234567")
  assert.equal(afterWaChange.whatsappVerified, false)
  assert.equal(afterWaChange.emailVerified, true, "Updating WhatsApp MUST NOT clear emailVerified")

  // Validate unchanged checks
  assert.equal(
    validateEmailChannelUpdate("ALPHA@CO.EG", baseline.email, "en").valid,
    false,
  )
  assert.equal(
    validateWhatsappChannelUpdate({
      dialCode: "+20",
      rawInput: "01001234567",
      currentPhone: baseline.phone,
      locale: "en",
    }).valid,
    false,
  )
})
