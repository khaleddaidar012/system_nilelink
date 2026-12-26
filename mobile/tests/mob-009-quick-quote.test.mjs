import assert from "node:assert/strict"
import { test } from "node:test"
import {
  buildSafeRegistrationPrefill,
  generateQuickQuoteUuidV4,
  QuickQuoteAttemptTracker,
  UUID_V4_REGEX,
  validateGuestQuickQuoteForm,
} from "../src/guest/quickQuoteCore.ts"
import { PUBLISHED_SERVICES_CATALOG } from "../src/guest/servicesCatalogCore.ts"
import { NileLinkHttpClient } from "../src/services/apiClientCore.ts"
import { TRANSLATIONS } from "../src/i18n/translations.ts"

test("MOB-009: validates strict quick-quote payload, normalizes Arabic phone, and preserves UUID v4 across retries", () => {
  const valid = validateGuestQuickQuoteForm({
    serviceKey: "sea_freight",
    from: "Damietta Port",
    to: "Jeddah Islamic Port",
    dialCode: "+20",
    rawPhone: "٠١٠ ١٢٣٤ ٥٦٧٨",
    fullName: "Mohamed Hassan",
    email: "Mohamed@ExportCo.test",
    cargo: "2x40ft HC textiles",
  })

  assert.equal(valid.valid, true)
  assert.ok(valid.payload)
  assert.equal(valid.payload.phone, "+201012345678")
  assert.equal(valid.payload.email, "mohamed@exportco.test")
  assert.equal(valid.payload.shipmentType, "Sea freight (sea_freight)")

  // Strictly ONLY quickQuoteSchema.strict() fields are present
  const allowedKeys = new Set(["from", "to", "shipmentType", "phone", "fullName", "email", "cargo"])
  for (const key of Object.keys(valid.payload)) {
    assert.ok(allowedKeys.has(key), `Unexpected extra field in strict quick-quote payload: ${key}`)
  }

  // Unavailable service is strictly rejected
  const catalogWithUnavailable = PUBLISHED_SERVICES_CATALOG.map((s) =>
    s.serviceKey === "air_freight" ? { ...s, available: false } : s,
  )
  const blocked = validateGuestQuickQuoteForm(
    {
      serviceKey: "air_freight",
      from: "Cairo",
      to: "Dubai",
      dialCode: "+20",
      rawPhone: "01012345678",
      fullName: "",
      email: "",
      cargo: "",
    },
    catalogWithUnavailable,
  )
  assert.equal(blocked.valid, false)
  assert.equal(blocked.errors.serviceKey, "service_unavailable")

  // QuickQuoteAttemptTracker reuses the EXACT SAME UUID v4 on retry after network drop,
  // and mints a new valid UUID v4 ONLY when payload fields change
  const tracker = new QuickQuoteAttemptTracker()
  const key1 = tracker.getIdempotencyKeyForPayload(valid.payload)
  const keyRetry = tracker.getIdempotencyKeyForPayload({ ...valid.payload })
  assert.ok(UUID_V4_REGEX.test(key1))
  assert.equal(keyRetry, key1)

  const keyEdited = tracker.getIdempotencyKeyForPayload({
    ...valid.payload,
    to: "Riyadh Dry Port",
  })
  assert.ok(UUID_V4_REGEX.test(keyEdited))
  assert.notEqual(keyEdited, key1)
})

test("MOB-009: registration prefill carries ONLY permitted fields (zero quote IDs/tokens) and HTTP client sends UUID v4 Idempotency-Key", async () => {
  const prefill = buildSafeRegistrationPrefill({
    serviceKey: "customs_clearance",
    from: "Alexandria",
    to: "Cairo",
    dialCode: "+20",
    rawPhone: "+20 010-9876-5432",
    fullName: "Khaled El-Sayed",
    email: "khaled@trade.test",
    cargo: "Machinery",
  })

  assert.equal(prefill.firstName, "Khaled")
  assert.equal(prefill.lastName, "El-Sayed")
  assert.equal(prefill.email, "khaled@trade.test")
  assert.equal(prefill.e164Phone, "+201098765432")
  assert.equal(prefill.selectedServiceKey, "customs_clearance")
  // Strictly zero quote IDs, attempt UUIDs, or invitation tokens leaked into prefill
  assert.equal("quotationId" in prefill, false)
  assert.equal("externalQuotationId" in prefill, false)
  assert.equal("invitationToken" in prefill, false)
  assert.equal("idempotencyKey" in prefill, false)

  // HTTP client sends exact endpoint, omit credentials, and UUID v4 Idempotency-Key
  const uuid = generateQuickQuoteUuidV4()
  assert.ok(UUID_V4_REGEX.test(uuid))

  const calls = []
  const client = new NileLinkHttpClient({
    baseUrl: "https://nilelinklogistics.com",
    fetchImpl: async (input, init) => {
      calls.push({ url: String(input), init })
      return new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })
    },
  })

  const res = await client.submitGuestQuickQuote(
    {
      from: "Damietta",
      to: "Jeddah",
      shipmentType: "Sea Freight (sea_freight)",
      phone: "+201012345678",
    },
    uuid,
  )
  assert.equal(res.success, true)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, "https://nilelinklogistics.com/api/quick-quote")
  assert.equal(calls[0].init.credentials, "omit")
  assert.equal(calls[0].init.headers["Idempotency-Key"], uuid)

  assert.deepEqual(Object.keys(TRANSLATIONS.ar).sort(), Object.keys(TRANSLATIONS.en).sort())
})
