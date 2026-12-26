import assert from "node:assert/strict"
import { test } from "node:test"
import {
  applyGuestQuotePrefillToState,
  buildRegisterApiPayload,
  createInitialRegistrationState,
  deserializeSafeRegistrationDraft,
  mapRegistrationServerError,
  serializeSafeRegistrationDraft,
  validateRegistrationStep,
} from "../src/auth/registrationCore.ts"
import { NileLinkHttpClient } from "../src/services/apiClientCore.ts"
import { NileLinkApiError } from "../src/services/apiContract.ts"

test("MOB-011: validates 3 registration steps, normalizes phone to single E.164, and NEVER stores passwords in drafts", () => {
  let state = createInitialRegistrationState({
    firstName: "Mohamed",
    lastName: "Hassan",
    email: "Mohamed@DeltaExport.test",
    e164Phone: "+201012345678",
    selectedServiceKey: "sea_freight",
  })

  // Step 1 fails when company fields are empty
  const step1Fail = validateRegistrationStep(1, state)
  assert.equal(step1Fail.valid, false)
  assert.equal(step1Fail.errors.companyName, "company_name_min")
  assert.equal(step1Fail.errors.commercialRegisterNumber, "cr_number_min")
  assert.equal(step1Fail.errors.taxCardNumber, "tax_number_min")

  // Fill Step 1 with Arabic digits and Step 2/3 completely
  state = {
    ...state,
    companyName: "Delta Export Co.",
    commercialRegisterNumber: "١٢٣٤٥٦",
    taxCardNumber: "١٢٣-٤٥٦-٧٨٩",
    industry: "Food & Agriculture",
    country: "Egypt",
    city: "Damietta",
    localPhone: "٠١٠ ١٢٣٤ ٥٦٧٨",
    dialCode: "+20",
    password: "StrongPassword!123",
    confirmPassword: "StrongPassword!123",
    acceptedTerms: true,
  }

  // SECURITY RULE: Safe draft serializer preserves regular fields when going back,
  // and STRICTLY NEVER writes `password` or `confirmPassword`!
  const serialized = serializeSafeRegistrationDraft(state)
  assert.equal(serialized.includes("StrongPassword!123"), false)
  assert.equal(serialized.includes("password"), false)
  const restored = deserializeSafeRegistrationDraft(serialized)
  assert.equal(restored.companyName, "Delta Export Co.")
  assert.equal(restored.commercialRegisterNumber, "١٢٣٤٥٦")
  assert.equal(restored.email, "Mohamed@DeltaExport.test")
  assert.equal(restored.password, "")
  assert.equal(restored.confirmPassword, "")

  // Full payload builder normalizes CR/Tax digits, lowercases email, and outputs single E.164 phone
  const built = buildRegisterApiPayload(state)
  assert.equal(built.valid, true)
  assert.ok(built.payload)
  assert.equal(built.payload.commercialRegisterNumber, "123456")
  assert.equal(built.payload.taxCardNumber, "123-456-789")
  assert.equal(built.payload.email, "mohamed@deltaexport.test")
  assert.equal(built.payload.phone, "+201012345678")

  // Weak password rejected on Step 3
  const weakCheck = validateRegistrationStep(3, { ...state, password: "weak", confirmPassword: "weak" })
  assert.equal(weakCheck.valid, false)
  assert.equal(weakCheck.errors.password, "password_weak")

  // Prefill helper never overwrites already-typed user fields
  const merged = applyGuestQuotePrefillToState(state, {
    firstName: "Other",
    lastName: "Person",
    email: "other@test.com",
    e164Phone: "+966501234567",
    selectedServiceKey: "air_freight",
  })
  assert.equal(merged.firstName, "Mohamed")
  assert.equal(merged.email, "Mohamed@DeltaExport.test")
})

test("MOB-011: maps server 409 duplicate email/phone/tax/CR errors to the exact step & field via HTTP client", async () => {
  assert.deepEqual(
    mapRegistrationServerError({ serverField: "phone", serverMessage: "Duplicate phone" }),
    { step: 2, field: "phone", code: "duplicate_phone" },
  )
  assert.deepEqual(
    mapRegistrationServerError({ serverField: "email", serverMessage: "Duplicate email" }),
    { step: 2, field: "email", code: "duplicate_email" },
  )
  assert.deepEqual(
    mapRegistrationServerError({ serverField: "taxCardNumber", serverMessage: "Tax already exists" }),
    { step: 1, field: "taxCardNumber", code: "duplicate_tax" },
  )
  assert.deepEqual(
    mapRegistrationServerError({
      serverField: "commercialRegisterNumber",
      serverMessage: "CR exists",
    }),
    { step: 1, field: "commercialRegisterNumber", code: "duplicate_cr" },
  )

  const client = new NileLinkHttpClient({
    baseUrl: "https://nilelinklogistics.com",
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          error: "An account with this phone number already exists",
          field: "phone",
        }),
        { status: 409, headers: { "content-type": "application/json" } },
      ),
  })

  await assert.rejects(
    () =>
      client.registerCompanyAccount({
        companyName: "Delta Co.",
        commercialRegisterNumber: "998877",
        taxCardNumber: "111-222-333",
        industry: "Logistics & Trade",
        country: "Egypt",
        city: "Cairo",
        firstName: "Ali",
        lastName: "Omar",
        email: "ali@delta.test",
        phone: "+201012345678",
        password: "StrongPassword!123",
        confirmPassword: "StrongPassword!123",
      }),
    (err) => {
      assert.ok(err instanceof NileLinkApiError)
      assert.equal(err.code, "conflict")
      assert.equal(err.fieldErrors?.phone, "An account with this phone number already exists")
      return true
    },
  )
})
