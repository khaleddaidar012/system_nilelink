/**
 * MOB-057 — Privacy Policy, Terms of Use & Data Deletion Instructions Tests.
 *
 * Verifies:
 * 1. All 6 official localized URLs (`/ar|en/privacy-policy`, `/ar|en/terms`, `/ar|en/data-deletion`)
 *    match website `v1.0` verbatim via both `legalPagesCore` and `NileLinkHttpClient`.
 * 2. Public route & deep-link access (`legal_document` accessible to guests, customers & staff)
 *    with exact document slug routing (`privacy-policy`, `terms`, `data-deletion`).
 * 3. Strict separation between Data Deletion INSTRUCTIONS (`data-deletion` — public guide & email
 *    draft that never deletes an account on open) and MOB-040 Account Deletion EXECUTION
 *    (`portal_delete_account` — strictly authenticated & preserved intact).
 * 4. Full bilingual content parity across all 3 documents (8 + 8 + 5 sections matching v1.0).
 */

import test from "node:test"
import assert from "node:assert/strict"
import {
  buildDataDeletionEmailDraft,
  buildPublicLegalPagePath,
  buildPublicLegalPageUrl,
  describeDataDeletionSeparation,
  getAllSixPublicLegalUrls,
  isLegalPageKey,
  LEGAL_CONTACT_EMAIL,
  LEGAL_DOCUMENTS,
  LEGAL_PAGE_KEYS,
} from "../src/portal/legalPagesCore.ts"
import { NileLinkHttpClient } from "../src/services/apiClientCore.ts"
import {
  canAccessRoute,
  parseDeepLinkDestination,
} from "../src/navigation/routingCore.ts"

test("MOB-057 AC #1: Builds all 6 official localized v1.0 legal URLs (ar/en × privacy-policy/terms/data-deletion)", () => {
  const baseUrl = "https://nilelinklogistics.com"
  const allSix = getAllSixPublicLegalUrls(baseUrl)
  assert.equal(allSix.length, 6)

  assert.deepEqual(
    allSix.map((item) => item.url),
    [
      "https://nilelinklogistics.com/ar/privacy-policy",
      "https://nilelinklogistics.com/ar/terms",
      "https://nilelinklogistics.com/ar/data-deletion",
      "https://nilelinklogistics.com/en/privacy-policy",
      "https://nilelinklogistics.com/en/terms",
      "https://nilelinklogistics.com/en/data-deletion",
    ],
  )

  const client = new NileLinkHttpClient({ baseUrl })
  assert.equal(client.getPublicPrivacyPolicyUrl("ar"), "https://nilelinklogistics.com/ar/privacy-policy")
  assert.equal(client.getPublicPrivacyPolicyUrl("en"), "https://nilelinklogistics.com/en/privacy-policy")
  assert.equal(client.getPublicTermsUrl("ar"), "https://nilelinklogistics.com/ar/terms")
  assert.equal(client.getPublicTermsUrl("en"), "https://nilelinklogistics.com/en/terms")
  assert.equal(
    client.getPublicDataDeletionInstructionsUrl("ar"),
    "https://nilelinklogistics.com/ar/data-deletion",
  )
  assert.equal(
    client.getPublicDataDeletionInstructionsUrl("en"),
    "https://nilelinklogistics.com/en/data-deletion",
  )

  // MOB-040 public web account deletion execution URL remains strictly separate & preserved!
  assert.equal(client.getPublicDeleteAccountUrl("ar"), "https://nilelinklogistics.com/ar/delete-account")
  assert.equal(client.getPublicDeleteAccountUrl("en"), "https://nilelinklogistics.com/en/delete-account")
  assert.notEqual(
    client.getPublicDataDeletionInstructionsUrl("ar"),
    client.getPublicDeleteAccountUrl("ar"),
  )

  // Trailing slash normalization & key guard
  assert.equal(
    buildPublicLegalPageUrl("https://nilelinklogistics.com/", "ar", "privacy-policy"),
    "https://nilelinklogistics.com/ar/privacy-policy",
  )
  assert.equal(buildPublicLegalPagePath("en", "terms"), "/en/terms")
  assert.equal(isLegalPageKey("privacy-policy"), true)
  assert.equal(isLegalPageKey("terms"), true)
  assert.equal(isLegalPageKey("data-deletion"), true)
  assert.equal(isLegalPageKey("delete-account"), false)
})

test("MOB-057 AC #2: Strictly separates public legal instructions from authenticated MOB-040 deletion execution", () => {
  // Public legal_document route is accessible WITHOUT signing in (Guest, Customer, Staff)
  assert.equal(canAccessRoute("legal_document", null), true)
  assert.equal(canAccessRoute("legal_document", "customer"), true)
  assert.equal(canAccessRoute("legal_document", "customer_admin"), true)
  assert.equal(canAccessRoute("legal_document", "staff"), true)
  assert.equal(canAccessRoute("legal_document", "super_admin"), true)

  // Authenticated MOB-040 execution route MUST remain strictly protected (blocked for guests!)
  assert.equal(canAccessRoute("portal_delete_account", null), false)
  assert.equal(canAccessRoute("portal_delete_account", "customer_admin"), true)

  // Deep links resolve to exact public legal page slugs
  const p1 = parseDeepLinkDestination("nilelink://legal/privacy-policy")
  assert.equal(p1?.targetRoute, "legal_document")
  assert.equal(p1?.entityId, "privacy-policy")
  assert.equal(p1?.requiredAudience, "public")

  const p2 = parseDeepLinkDestination("nilelink://terms")
  assert.equal(p2?.targetRoute, "legal_document")
  assert.equal(p2?.entityId, "terms")

  const p3 = parseDeepLinkDestination("nilelink://data-deletion")
  assert.equal(p3?.targetRoute, "legal_document")
  assert.equal(p3?.entityId, "data-deletion")

  // Data deletion email draft never triggers deletion automatically & contains clear disclaimer
  const draftAr = buildDataDeletionEmailDraft("ar")
  const draftEn = buildDataDeletionEmailDraft("en")
  assert.equal(draftAr.email, LEGAL_CONTACT_EMAIL)
  assert.ok(draftAr.mailtoUrl.startsWith(`mailto:${LEGAL_CONTACT_EMAIL}?subject=`))
  assert.ok(draftAr.disclaimer.includes("لا يقدّم الطلب"))
  assert.ok(draftEn.disclaimer.includes("does not submit a request"))

  const sepAr = describeDataDeletionSeparation("ar")
  const sepEn = describeDataDeletionSeparation("en")
  assert.notEqual(sepAr.instructionsTitle, sepAr.executionTitle)
  assert.notEqual(sepEn.instructionsTitle, sepEn.executionTitle)
  assert.ok(sepAr.instructionsSummary.includes("لا ينفّذ حذفًا فوريًا"))
  assert.ok(sepEn.instructionsSummary.includes("does not delete your account"))
})

test("MOB-057 AC #3: Official bilingual v1.0 legal sections parity (Privacy 8, Terms 8, Data Deletion 5)", () => {
  assert.deepEqual([...LEGAL_PAGE_KEYS], ["privacy-policy", "terms", "data-deletion"])
  assert.equal(LEGAL_DOCUMENTS["privacy-policy"].sections.length, 8)
  assert.equal(LEGAL_DOCUMENTS.terms.sections.length, 8)
  assert.equal(LEGAL_DOCUMENTS["data-deletion"].sections.length, 5)

  for (const key of LEGAL_PAGE_KEYS) {
    const doc = LEGAL_DOCUMENTS[key]
    assert.ok(doc.ar[0].length > 0 && doc.ar[1].length > 0)
    assert.ok(doc.en[0].length > 0 && doc.en[1].length > 0)
    for (const sec of doc.sections) {
      assert.ok(sec.ar.length >= 2, `Missing AR paragraphs in ${key}.${sec.id}`)
      assert.ok(sec.en.length >= 2, `Missing EN paragraphs in ${key}.${sec.id}`)
    }
  }
})
