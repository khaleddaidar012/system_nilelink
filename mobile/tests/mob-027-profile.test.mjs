/**
 * MOB-027 — Account Profile, Company Info, Legal Read-Only Guard,
 * Minimal Allowed Diff & Avatar Error Preservation Unit Tests.
 */

import assert from "node:assert/strict"
import test from "node:test"
import {
  applyAvatarUploadOutcome,
  buildAllowedCompanyProfilePatch,
  buildAllowedPersonalProfilePatch,
  createCompanyDraftFromProfile,
  createUserDraftFromProfile,
  getProfileEditPermissions,
  MAX_AVATAR_BYTES,
  parsePortalProfileResponse,
  validateAvatarFile,
  validatePersonalProfilePatch,
} from "../src/portal/profileCore.ts"

test("MOB-027: empty user.phone NEVER falls back to customer.contactPhone and editing name emits ONLY firstName/lastName", () => {
  const bundle = parsePortalProfileResponse({
    user: {
      id: "usr_a",
      username: "moaz",
      email: "moaz@co.eg",
      firstName: "Moaz",
      lastName: "Old",
      phone: "",
      role: "customer_admin",
      emailVerified: true,
      whatsappVerified: true,
    },
    customer: {
      id: "cust_a",
      companyName: "Alpha Co",
      commercialRegisterNumber: "CR-100",
      taxCardNumber: "TX-200",
      accountStatus: "active",
      contactPhone: "+201229998877",
      contactEmail: "info@co.eg",
      city: "Alexandria",
      country: "Egypt",
      address: "Zone 1",
    },
  })

  assert.ok(bundle)
  assert.equal(bundle.user.phone, "", "Empty user phone MUST stay empty, never customer.contactPhone")
  assert.equal(bundle.customer.contactPhone, "+201229998877")

  const draft = createUserDraftFromProfile(bundle.user)
  assert.equal(draft.phone, "")

  // Edit ONLY firstName & lastName -> patch MUST NOT include `phone` (protects whatsappVerified!)
  const patch = buildAllowedPersonalProfilePatch(bundle.user, {
    ...draft,
    firstName: "Moaz",
    lastName: "Updated",
  })
  assert.deepEqual(patch, { lastName: "Updated" })
  assert.equal(Object.hasOwn(patch, "phone"), false)
  assert.equal(Object.keys(validatePersonalProfilePatch(patch, "en")).length, 0)
})

test("MOB-027: role permissions block sub-account company edits, validate avatar format/size, and avatar failure preserves form edits", () => {
  const subBundle = parsePortalProfileResponse({
    user: {
      id: "usr_sub",
      username: "sara",
      email: "sara@co.eg",
      firstName: "Sara",
      lastName: "Staff",
      phone: "+201001112233",
      role: "customer",
      isSubAccount: true,
      emailVerified: true,
      whatsappVerified: true,
    },
    customer: {
      id: "cust_a",
      companyName: "Alpha Co",
      commercialRegisterNumber: "CR-100",
      taxCardNumber: "TX-200",
      accountStatus: "active",
      contactPhone: "+201229998877",
      contactEmail: "info@co.eg",
      industry: "Trading",
      city: "Alexandria",
      country: "Egypt",
      address: "Zone 1",
    },
  })

  assert.ok(subBundle)
  const subPerms = getProfileEditPermissions(subBundle.user)
  assert.equal(subPerms.canEditCompanyFields, false)

  // Sub-account attempting to modify companyName -> patch stays empty
  const subCompanyPatch = buildAllowedCompanyProfilePatch(
    subBundle.user,
    subBundle.customer,
    { ...createCompanyDraftFromProfile(subBundle.customer), companyName: "Hacked Name" },
  )
  assert.deepEqual(subCompanyPatch, {})

  // Avatar validation
  assert.deepEqual(validateAvatarFile({ mimeType: "image/jpeg", sizeBytes: 120_000 }), { valid: true })
  assert.deepEqual(validateAvatarFile({ mimeType: "application/pdf", sizeBytes: 120_000 }), {
    valid: false,
    reason: "unsupported_type",
  })
  assert.deepEqual(validateAvatarFile({ mimeType: "image/png", sizeBytes: MAX_AVATAR_BYTES + 1 }), {
    valid: false,
    reason: "too_large",
  })

  // Avatar upload failure MUST NOT clear unsaved form edits!
  const beforeError = {
    userDraft: { firstName: "Unsaved First", lastName: "Unsaved Last", username: "sara", phone: "+201001112233" },
    companyDraft: { companyName: "Unsaved Co", industry: "Logistics", country: "Egypt", city: "Cairo", address: "St 9" },
    avatarUrl: null,
    avatarError: null,
  }
  const afterError = applyAvatarUploadOutcome(beforeError, {
    ok: false,
    errorMessage: "Maximum avatar size is 2MB",
  })
  assert.equal(afterError.avatarError, "Maximum avatar size is 2MB")
  assert.deepEqual(afterError.userDraft, beforeError.userDraft, "Avatar error MUST preserve unsaved userDraft")
  assert.deepEqual(afterError.companyDraft, beforeError.companyDraft, "Avatar error MUST preserve unsaved companyDraft")
})
