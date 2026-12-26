import assert from "node:assert/strict"
import { test } from "node:test"
import {
  buildIsolatedWebPreviewOnboardingSnapshot,
  buildOnboardingDocumentChecklist,
  computeOnboardingProgress,
  IndependentChannelVerificationGuard,
  PREVIEW_EMAIL_OTP_CODE,
  PREVIEW_WHATSAPP_OTP_CODE,
  resolveAccountOnboardingStage,
} from "../src/auth/accountOnboardingCore.ts"
import { resolvePostBootstrapRoute } from "../src/navigation/routingCore.ts"
import { NileLinkHttpClient } from "../src/services/apiClientCore.ts"

test("MOB-012: email verification NEVER updates WhatsApp status, and cross-channel codes are strictly rejected", () => {
  const guard = new IndependentChannelVerificationGuard({
    emailCode: PREVIEW_EMAIL_OTP_CODE,
    whatsappCode: PREVIEW_WHATSAPP_OTP_CODE,
  })

  // 1. Submitting Email OTP into WhatsApp channel is rejected & changes nothing
  const crossEmailToWa = guard.verify("whatsapp", PREVIEW_EMAIL_OTP_CODE)
  assert.equal(crossEmailToWa.ok, false)
  assert.equal(crossEmailToWa.reason, "cross_channel_code")
  assert.equal(crossEmailToWa.emailVerified, false)
  assert.equal(crossEmailToWa.whatsappVerified, false)

  // 2. Submitting WhatsApp code into Email channel is rejected & changes nothing
  const crossWaToEmail = guard.verify("email", PREVIEW_WHATSAPP_OTP_CODE)
  assert.equal(crossWaToEmail.ok, false)
  assert.equal(crossWaToEmail.reason, "cross_channel_code")
  assert.equal(crossWaToEmail.emailVerified, false)
  assert.equal(crossWaToEmail.whatsappVerified, false)

  // 3. Verifying Email ONLY sets emailVerified=true; whatsappVerified STAYS false!
  const emailOk = guard.verify("email", PREVIEW_EMAIL_OTP_CODE)
  assert.equal(emailOk.ok, true)
  assert.equal(emailOk.emailVerified, true)
  assert.equal(emailOk.whatsappVerified, false)

  // 4. Verifying WhatsApp independently sets whatsappVerified=true
  const waOk = guard.verify("whatsapp", PREVIEW_WHATSAPP_OTP_CODE)
  assert.equal(waOk.ok, true)
  assert.equal(waOk.emailVerified, true)
  assert.equal(waOk.whatsappVerified, true)
})

test("MOB-012: server-driven stage machine resumes exact stage after restart, surfaces rejections, and NEVER allows local review bypass", async () => {
  // Stage 1: unverified channels -> verify_contact
  const s1 = buildIsolatedWebPreviewOnboardingSnapshot("verify_contact")
  assert.equal(resolveAccountOnboardingStage(s1), "verify_contact")

  // Stage 2: channels verified + rejected mandatory tax_card -> setup_checklist with rejection reason
  const s2 = buildIsolatedWebPreviewOnboardingSnapshot("setup_checklist")
  assert.equal(resolveAccountOnboardingStage(s2), "setup_checklist")
  const rows2 = buildOnboardingDocumentChecklist(s2.documents)
  const taxRow = rows2.find((r) => r.spec.category === "tax_card")
  assert.equal(taxRow?.status, "rejected")
  assert.equal(taxRow?.actionNeeded, "reupload")
  assert.ok(taxRow?.rejectionReason && taxRow.rejectionReason.length > 5)

  // Stage 3: mandatory docs pending_review + server status under_review -> under_review (CANNOT be approved locally!)
  const s3 = buildIsolatedWebPreviewOnboardingSnapshot("under_review")
  assert.equal(resolveAccountOnboardingStage(s3), "under_review")
  assert.equal(computeOnboardingProgress(s3).percent, 100)

  // Stage 4: server flips accountStatus to "active" -> transitions immediately to approved!
  const s4 = buildIsolatedWebPreviewOnboardingSnapshot("approved")
  assert.equal(resolveAccountOnboardingStage(s4), "approved")

  // App cold-start resume: unverified or under_review customer ALWAYS resumes account_onboarding (never customer_home!)
  for (const pendingStatus of ["unverified", "under_review"]) {
    const resume = resolvePostBootstrapRoute({
      onboardingCompleted: true,
      session: {
        status: "authenticated",
        role: "customer_admin",
        accountStatus: pendingStatus,
      },
    })
    assert.equal(resume.route, "account_onboarding")
  }

  // HTTP client calls exact website verification endpoints
  const calls = []
  const client = new NileLinkHttpClient({
    baseUrl: "https://nilelinklogistics.com",
    fetchImpl: async (input, init) => {
      calls.push({ url: String(input), method: init?.method, body: init?.body })
      return new Response(
        JSON.stringify({
          success: true,
          email: "a@b.com",
          phone: "+201001234567",
          emailVerified: true,
          whatsappVerified: false,
          firstName: "A",
          lastName: "B",
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      )
    },
  })

  await client.getVerificationStatus()
  await client.sendVerificationOtp("email")
  await client.verifyChannelOtp({ channel: "email", code: "123456" })
  assert.deepEqual(
    calls.map((c) => `${c.method} ${c.url}`),
    [
      "GET https://nilelinklogistics.com/api/auth/verification-status",
      "POST https://nilelinklogistics.com/api/auth/send-otp",
      "POST https://nilelinklogistics.com/api/auth/verify-otp",
    ],
  )
})
