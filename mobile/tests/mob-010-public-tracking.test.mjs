import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import {
  findForbiddenPrivateFields,
  getIsolatedWebPreviewTracking,
  normalizeTrackingReference,
  normalizeTrackingVerification,
  PREVIEW_TRACKING_SAMPLE,
  sanitizePublicTrackingPayload,
  validatePublicTrackingInput,
} from "../src/guest/publicTrackingCore.ts"
import { createCleanGuestNavigationContext } from "../src/guest/servicesCatalogCore.ts"
import { NileLinkHttpClient } from "../src/services/apiClientCore.ts"

test("MOB-010: validates exact reference + verification proof, normalizes Arabic digits, and blocks broad/wildcard search", () => {
  // Arabic-Indic digits normalize cleanly to Latin
  const valid = validatePublicTrackingInput({
    reference: "  nl-٢٠٢٦١١٠٧-٠٢٤٦ ",
    verification: " ٨٥٤٩ ",
  })
  assert.equal(valid.valid, true)
  assert.deepEqual(valid.payload, {
    reference: "NL-20261107-0246",
    verification: "8549",
  })
  assert.equal(normalizeTrackingReference("نل"), "نل")
  assert.equal(normalizeTrackingVerification("NL-2026 0001"), "NL20260001")

  // Broad / wildcard / short search queries are STRICTLY rejected
  for (const broadRef of ["*", "%", "NL*", "NL-20%", "NL123", "NL 2026 0001", "a?b?c?d"]) {
    const res = validatePublicTrackingInput({ reference: broadRef, verification: "8549" })
    assert.equal(res.valid, false, `Expected broad/wildcard ref "${broadRef}" to fail validation`)
    assert.equal(res.errors.reference, "reference_invalid")
  }

  // Missing or short verification proof is rejected
  const shortVer = validatePublicTrackingInput({ reference: "NL-20261107-0246", verification: "123" })
  assert.equal(shortVer.valid, false)
  assert.equal(shortVer.errors.verification, "verification_invalid")
})

test("MOB-010: public tracking sanitizer strips ALL private customer/financial/document/staff fields and never uses /api/portal/shipments", async () => {
  // Even if an upstream payload accidentally included forbidden fields, client sanitizer strips them
  const dirtyUpstream = {
    trackingNumber: "NL20260001-1",
    operationType: "export",
    requestStatus: "processing",
    origin: "Damietta Port",
    destination: "Jeddah Port",
    updatedAt: "2026-12-26T14:00:00.000Z",
    progressPercent: 50,
    companyName: "Secret Importer LLC",
    contactPhone: "+201001238549",
    totalAmount: 95000,
    documents: [{ id: "doc_1", name: "secret.pdf" }],
    publishedInvoice: { invoiceNumber: "INV-99" },
    services: [
      {
        serviceKey: "sea_freight",
        status: "active",
        executionOrder: 1,
        isCompleted: false,
        stages: [
          {
            stageKey: "received",
            labelAr: "استلام البضاعة في الميناء",
            labelEn: "Cargo received at origin port",
            status: "completed",
            completedAt: "2026-12-24T10:00:00.000Z",
            staffNote: "Internal private staff note",
            staffName: "Ahmed Officer",
            updatedBy: "usr_staff_1",
          },
        ],
      },
    ],
  }

  const sanitized = sanitizePublicTrackingPayload(dirtyUpstream)
  assert.ok(sanitized)
  assert.deepEqual(findForbiddenPrivateFields(sanitized), [])
  assert.equal("companyName" in sanitized, false)
  assert.equal("totalAmount" in sanitized, false)
  assert.equal("documents" in sanitized, false)
  assert.equal("staffNote" in sanitized.services[0].stages[0], false)

  // Preview sample also contains ZERO private fields and requires exact proof
  const previewHit = getIsolatedWebPreviewTracking(PREVIEW_TRACKING_SAMPLE)
  assert.ok(previewHit)
  assert.deepEqual(findForbiddenPrivateFields(previewHit), [])
  assert.equal(
    getIsolatedWebPreviewTracking({ reference: PREVIEW_TRACKING_SAMPLE.reference, verification: "0000" }),
    null,
  )

  // HTTP client calls POST /api/public/track with credentials:"omit" (NEVER /api/portal/shipments)
  const calls = []
  const client = new NileLinkHttpClient({
    baseUrl: "https://nilelinklogistics.com",
    fetchImpl: async (input, init) => {
      calls.push({ url: String(input), init })
      return new Response(JSON.stringify({ ok: true, tracking: previewHit }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })
    },
  })

  const res = await client.trackPublicShipment({
    reference: "NL-20261107-0246",
    verification: "8549",
  })
  assert.equal(res.ok, true)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, "https://nilelinklogistics.com/api/public/track")
  assert.equal(calls[0].init.method, "POST")
  assert.equal(calls[0].init.credentials, "omit")

  // Static audit: GuestTrackShipmentScreen NEVER calls /api/portal/shipments or /api/admin
  const screenSrc = readFileSync(
    new URL("../src/screens/GuestTrackShipmentScreen.tsx", import.meta.url),
    "utf8",
  )
  assert.equal(screenSrc.includes("/api/portal/shipments"), false)
  assert.equal(screenSrc.includes("/api/admin"), false)

  // Clean guest reset clears any leftover track query
  const cleanCtx = createCleanGuestNavigationContext()
  assert.equal(cleanCtx.trackQuery, "")
})
