/**
 * MOB-021 — Quote Accept (Full & Partial) & Decline Unit Tests:
 * - Live partial-acceptance impact calculation (integer minor arithmetic, >= 1 service required).
 * - Payload building for full accept, partial accept, and decline with preset/custom message.
 * - Single-flight double-tap guard, 409 conflict/expired refresh handling, and ZERO auto-retry on network loss.
 */

import assert from "node:assert/strict"
import test from "node:test"
import { createIsolatedWebPreviewQuotes } from "../src/portal/quotesCore.ts"
import {
  buildQuoteAcceptPayload,
  buildQuoteDeclinePayload,
  computePartialAcceptanceImpact,
  QuoteDecisionCoordinator,
} from "../src/portal/quoteDecisionCore.ts"
import { NileLinkApiError } from "../src/services/apiContract.ts"

test("MOB-021: partial acceptance computes exact minor-unit total and blocks empty selection", () => {
  const quote = createIsolatedWebPreviewQuotes("ar")[0] // 3 items: 29000 + 11500 + 5500 = 46000 EGP
  assert.ok(quote)
  assert.equal(quote.items.length, 3)

  // Full acceptance
  const full = computePartialAcceptanceImpact(quote, [
    "sea_freight",
    "customs_clearance",
    "inland_transportation",
  ])
  assert.equal(full.isPartial, false)
  assert.equal(full.canSubmit, true)
  assert.equal(full.selectedTotal, 46000)
  assert.equal(full.unselectedServices.length, 0)

  // Partial acceptance (2 of 3)
  const partial = computePartialAcceptanceImpact(quote, ["sea_freight", "customs_clearance"])
  assert.equal(partial.isPartial, true)
  assert.equal(partial.canSubmit, true)
  assert.equal(partial.selectedTotal, 40500)
  assert.deepEqual(partial.unselectedServices, ["inland_transportation"])

  const payload = buildQuoteAcceptPayload({
    quote,
    selectedServiceKeys: ["sea_freight", "customs_clearance"],
    message: "نبدأ بالشحن والتخليص أولًا",
  })
  assert.equal(payload.action, "accept")
  assert.deepEqual(payload.acceptedServices, ["sea_freight", "customs_clearance"])
  assert.equal(payload.message, "نبدأ بالشحن والتخليص أولًا")

  // Empty selection blocked
  const empty = computePartialAcceptanceImpact(quote, [])
  assert.equal(empty.canSubmit, false)
})

test("MOB-021: decline payload combines preset reason and optional message cleanly", () => {
  const withBoth = buildQuoteDeclinePayload({
    reasonPresetKey: "price",
    customMessage: "السعر المستهدف 40,000 جنيه",
    locale: "ar",
  })
  assert.equal(withBoth.action, "reject")
  assert.ok(withBoth.message?.includes("الميزانية"))
  assert.ok(withBoth.message?.includes("40,000"))

  const customOnly = buildQuoteDeclinePayload({
    reasonPresetKey: "other",
    customMessage: "Please revise port handling fee",
    locale: "en",
  })
  assert.equal(customOnly.message, "Please revise port handling fee")
})

test("MOB-021: coordinator prevents double-tap duplicate submits, handles 409 conflicts, and NEVER auto-retries offline financial decisions", async () => {
  const quote = createIsolatedWebPreviewQuotes("en")[0]
  assert.ok(quote)

  // 1. Single-flight double-tap guard
  const coordinator = new QuoteDecisionCoordinator()
  let networkCalls = 0
  let releaseCall
  const blocker = new Promise((resolve) => {
    releaseCall = resolve
  })

  const sendDecision = async () => {
    networkCalls += 1
    await blocker
    return {
      success: true,
      requestStatus: "quote_accepted",
      quote: {
        status: "accepted",
        acceptedServices: ["sea_freight", "customs_clearance", "inland_transportation"],
        rejectedServices: [],
        acceptedAmount: 46000,
        requestId: quote.request?.id,
      },
    }
  }

  const p1 = coordinator.submitDecision({ quote, payload: { action: "accept" }, sendDecision })
  const p2 = coordinator.submitDecision({ quote, payload: { action: "accept" }, sendDecision })
  releaseCall()
  const [r1, r2] = await Promise.all([p1, p2])
  assert.equal(networkCalls, 1)
  assert.equal(r1.status, "success")
  assert.equal(r2.status, "success")

  // 2. 409 Conflict (already decided on web or expired while sheet was open) triggers immediate refresh
  const conflictRes = await coordinator.submitDecision({
    quote,
    payload: { action: "accept" },
    sendDecision: async () => {
      throw new NileLinkApiError({
        code: "conflict",
        message: "Quote is expired, superseded or no longer awaiting a decision",
        httpStatus: 409,
        retryable: false,
      })
    },
  })
  assert.equal(conflictRes.status, "conflict_or_expired")
  assert.equal(conflictRes.shouldRefreshQuote, true)

  // 3. Offline error NEVER auto-retries financial decision -> asks user to check authoritative state first
  let offlineAttempts = 0
  const offlineRes = await coordinator.submitDecision({
    quote,
    payload: { action: "reject", message: "Too expensive" },
    sendDecision: async () => {
      offlineAttempts += 1
      throw new NileLinkApiError({
        code: "network_offline",
        message: "Network offline",
        retryable: false,
      })
    },
  })
  assert.equal(offlineAttempts, 1)
  assert.equal(offlineRes.status, "uncertain_check_first")
  assert.equal(offlineRes.shouldRefreshQuote, true)
})
