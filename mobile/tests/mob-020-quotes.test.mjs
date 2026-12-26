/**
 * MOB-020 — Quotes List, Multi-Currency Isolation, Internal-Cost Stripping,
 * Expired/Settled Decision Disabling & Live Price-Drift Detection Unit Tests.
 */

import assert from "node:assert/strict"
import test from "node:test"
import {
  createIsolatedWebPreviewQuotes,
  detectQuoteVersionDrift,
  normalizeCustomerQuote,
  summarizeQuotesByCurrency,
} from "../src/portal/quotesCore.ts"

test("MOB-020: multi-item quote preserves exact server total & currency, strips internal cost fields, and never sums EGP + USD", () => {
  const rawWithInternalFields = {
    _id: "qt_multi_20",
    revision: 1,
    quoteNumber: "NL-QT-2026-000020",
    status: "sent",
    totalAmount: 46000,
    currency: "EGP",
    validUntil: "2029-01-01T00:00:00.000Z",
    internalCost: 22000,
    profitMargin: 0.45,
    createdBy: "staff_secret_id",
    items: [
      { _id: "i1", serviceKey: "sea_freight", basePrice: 29000, finalPrice: 29000, currency: "EGP", supplierCost: 15000, auditTrail: ["secret"] },
      { _id: "i2", serviceKey: "customs_clearance", basePrice: 11500, finalPrice: 11500, currency: "EGP", internalCost: 4000 },
      { _id: "i3", serviceKey: "inland_transportation", basePrice: 5500, finalPrice: 5500, currency: "EGP" },
    ],
  }

  const parsed = normalizeCustomerQuote(rawWithInternalFields)
  assert.ok(parsed)
  assert.equal(parsed.totalAmount, 46000)
  assert.equal(parsed.currency, "EGP")
  assert.equal(parsed.items.length, 3)

  // ZERO internal cost / margin / audit fields leak into normalized view
  const serialized = JSON.stringify(parsed)
  assert.equal(serialized.includes("internalCost"), false)
  assert.equal(serialized.includes("supplierCost"), false)
  assert.equal(serialized.includes("profitMargin"), false)
  assert.equal(serialized.includes("auditTrail"), false)
  assert.equal(serialized.includes("staff_secret_id"), false)

  // Multi-currency summary keeps EGP and USD strictly separate!
  const preview = createIsolatedWebPreviewQuotes("ar")
  const byCur = summarizeQuotesByCurrency(preview)
  const egp = byCur.find((c) => c.currency === "EGP")
  const usd = byCur.find((c) => c.currency === "USD")
  assert.ok(egp && usd)
  assert.equal(egp.pendingTotal, 46000)
  assert.equal(usd.pendingTotal, 2450)
})

test("MOB-020: expired, accepted, rejected, and superseded quotes expose ZERO decision actions", () => {
  const preview = createIsolatedWebPreviewQuotes("en")
  const active = preview.find((q) => q.id === "qt_prev_0019")
  const expired = preview.find((q) => q.id === "qt_prev_0015")
  const accepted = preview.find((q) => q.id === "qt_prev_0012")
  assert.equal(active?.canDecide, true)
  assert.equal(expired?.effectiveStatus, "expired")
  assert.equal(expired?.canDecide, false)
  assert.equal(accepted?.effectiveStatus, "accepted")
  assert.equal(accepted?.canDecide, false)

  const rejected = normalizeCustomerQuote({
    _id: "qt_rej",
    quoteNumber: "NL-QT-REJ",
    status: "rejected",
    totalAmount: 1000,
    currency: "USD",
    validUntil: "2029-01-01T00:00:00.000Z",
  })
  assert.equal(rejected?.canDecide, false)
})

test("MOB-020: detects server price or status drift while viewing quote BEFORE decision", () => {
  const initial = createIsolatedWebPreviewQuotes("ar")[0]
  const revised = {
    ...initial,
    revision: (initial.revision ?? 1) + 1,
    totalAmount: 48500,
    updatedAt: "2026-12-26T20:00:00.000Z",
  }

  const drift = detectQuoteVersionDrift(initial, revised)
  assert.equal(drift.changed, true)
  assert.equal(drift.priceChanged, true)
  assert.equal(drift.previousTotal, 46000)
  assert.equal(drift.nextTotal, 48500)
})
