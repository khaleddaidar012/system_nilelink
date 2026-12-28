/**
 * MOB-035 — Staff Create Quote, Separate Draft vs Publish, Multi-Line Minor-Unit Validation,
 * Cross-Customer Guard & Disconnect Check-Before-Retry Unit Tests.
 */

import assert from "node:assert/strict"
import test from "node:test"
import {
  buildQuoteIdempotencyKey,
  createInitialQuoteDraftFromRequest,
  parseAmountToMinorUnits,
  TeamQuoteSaveCoordinator,
  validateTeamQuoteDraft,
} from "../src/staff/teamQuoteBuilderCore.ts"
import { createIsolatedWebPreviewManageRequest } from "../src/staff/teamRequestsCore.ts"
import { createIsolatedWebPreviewStaffOverview } from "../src/staff/teamOverviewCore.ts"
import { canAccessRoute } from "../src/navigation/routingCore.ts"

test("MOB-035 AC #1 & #2: validates non-negative 2-decimal prices, rejects wrong company/service & future validity, and enforces read-only guard", () => {
  const adminCaps = createIsolatedWebPreviewStaffOverview("super_admin", "ar").capabilities
  const designerCaps = createIsolatedWebPreviewStaffOverview("designer", "ar").capabilities
  const bundle = createIsolatedWebPreviewManageRequest("req_team_0051", "ar")
  const allowedIds = bundle.orderedTrackingServices.map((s) => s.id)

  // Price parsing accepts Latin & Arabic digits with <= 2 decimals; rejects negatives & 3 decimals
  assert.equal(parseAmountToMinorUnits("12500.50"), 1250050)
  assert.equal(parseAmountToMinorUnits("١٥٠٠.٢٥"), 150025)
  assert.equal(parseAmountToMinorUnits("-100"), null)
  assert.equal(parseAmountToMinorUnits("100.123"), null)

  const baseDraft = createInitialQuoteDraftFromRequest(bundle, 7)
  const validDraft = {
    ...baseDraft,
    items: baseDraft.items.map((it, i) => ({
      ...it,
      basePriceText: i === 0 ? "18500.50" : "42000",
      additionalChargesText: i === 0 ? "1500" : "0",
      discountText: i === 0 ? "500.50" : "0",
    })),
  }

  // Valid multi-line quote passes and computes exact preview total (19500 + 42000 = 61500)
  const ok = validateTeamQuoteDraft({
    draft: validDraft,
    expectedRequestCustomerId: bundle.request.customer.id,
    allowedRequestServiceIds: allowedIds,
    capabilities: adminCaps,
  })
  assert.equal(ok.valid, true)
  assert.equal(ok.payloadItems.length, 2)
  assert.equal(ok.previewTotalAmount, 61500)

  // Rejects mismatched company!
  const wrongCompany = validateTeamQuoteDraft({
    draft: { ...validDraft, customerId: "cust_other_company" },
    expectedRequestCustomerId: bundle.request.customer.id,
    allowedRequestServiceIds: allowedIds,
    capabilities: adminCaps,
  })
  assert.equal(wrongCompany.valid, false)
  assert.equal(wrongCompany.code, "customer_mismatch")

  // Rejects price with > 2 decimal places!
  const badDecimals = validateTeamQuoteDraft({
    draft: {
      ...validDraft,
      items: [{ ...validDraft.items[0], basePriceText: "100.999" }],
    },
    expectedRequestCustomerId: bundle.request.customer.id,
    allowedRequestServiceIds: allowedIds,
    capabilities: adminCaps,
  })
  assert.equal(badDecimals.valid, false)
  assert.equal(badDecimals.code, "invalid_price_format")

  // Rejects discount exceeding base + extra (negative final price)!
  const negativeNet = validateTeamQuoteDraft({
    draft: {
      ...validDraft,
      items: [{ ...validDraft.items[0], basePriceText: "1000", additionalChargesText: "0", discountText: "1500" }],
    },
    expectedRequestCustomerId: bundle.request.customer.id,
    allowedRequestServiceIds: allowedIds,
    capabilities: adminCaps,
  })
  assert.equal(negativeNet.valid, false)
  assert.equal(negativeNet.code, "negative_final_price")

  // Rejects past validity date!
  const pastDate = validateTeamQuoteDraft({
    draft: { ...validDraft, validUntilDate: "2020-01-01" },
    expectedRequestCustomerId: bundle.request.customer.id,
    allowedRequestServiceIds: allowedIds,
    capabilities: adminCaps,
  })
  assert.equal(pastDate.valid, false)
  assert.equal(pastDate.code, "valid_until_not_future")

  // Rejects Read-Only Designer & blocks customer routes
  assert.equal(
    validateTeamQuoteDraft({
      draft: validDraft,
      expectedRequestCustomerId: bundle.request.customer.id,
      allowedRequestServiceIds: allowedIds,
      capabilities: designerCaps,
    }).valid,
    false,
  )
  assert.equal(canAccessRoute("staff_create_quote", "customer_admin"), false)
  assert.equal(canAccessRoute("staff_create_quote", "staff"), true)
})

test("MOB-035 AC #2: on network drop, coordinator checks existing server record BEFORE retry and recovers saved quote without duplicating", async () => {
  const adminCaps = createIsolatedWebPreviewStaffOverview("super_admin", "en").capabilities
  const bundle = createIsolatedWebPreviewManageRequest("req_team_0051", "en")
  const allowedIds = bundle.orderedTrackingServices.map((s) => s.id)
  const baseDraft = createInitialQuoteDraftFromRequest(bundle, 7)
  const draft = {
    ...baseDraft,
    items: baseDraft.items.map((it) => ({ ...it, basePriceText: "20000" })),
  }

  const idemKey = buildQuoteIdempotencyKey({
    userId: "staff_me",
    requestId: draft.requestId,
    customerId: draft.customerId,
    mode: "sent",
    totalMinor: 4000000,
    currency: "EGP",
    intentNonce: "drop1",
  })

  const coord = new TeamQuoteSaveCoordinator()
  let checkCalls = 0

  // Case A: Connection dropped AFTER server actually saved -> checkExistingQuoteForRequest finds it & recovers cleanly!
  const recovered = await coord.submit({
    mode: "sent",
    draft,
    expectedRequestCustomerId: bundle.request.customer.id,
    allowedRequestServiceIds: allowedIds,
    capabilities: adminCaps,
    idempotencyKey: idemKey,
    saveToServer: async () => {
      throw new Error("Socket hang up after write")
    },
    checkExistingQuoteForRequest: async () => {
      checkCalls += 1
      return {
        id: "qt_already_saved",
        quoteNumber: "QT-2026-0051",
        status: "sent",
        totalAmount: 40000,
        currency: "EGP",
        validUntil: "2027-01-10T23:59:59.000Z",
        lastIdempotencyKey: idemKey,
      }
    },
  })

  assert.equal(checkCalls, 1, "MUST check existing record on server after disconnect")
  assert.equal(recovered.status, "recovered_after_disconnect")
  assert.equal(recovered.quote.id, "qt_already_saved")

  // Case B: Connection dropped BEFORE server saved -> checkExistingQuoteForRequest returns null -> safe to retry
  const retrySafe = await coord.submit({
    mode: "sent",
    draft,
    expectedRequestCustomerId: bundle.request.customer.id,
    allowedRequestServiceIds: allowedIds,
    capabilities: adminCaps,
    idempotencyKey: idemKey,
    saveToServer: async () => {
      throw new Error("Offline before write")
    },
    checkExistingQuoteForRequest: async () => null,
  })
  assert.equal(retrySafe.status, "uncertain_safe_to_retry")
})
