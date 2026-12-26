import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import {
  createCleanGuestNavigationContext,
  filterPublishedServices,
  getPublishedServicesCatalog,
  getServiceByKey,
  PORTAL_REQUEST_SERVICE_KEYS,
  PUBLISHED_SERVICES_CATALOG,
  resolveQuoteServiceHandoff,
} from "../src/guest/servicesCatalogCore.ts"
import { canAccessRoute, parseDeepLinkDestination } from "../src/navigation/routingCore.ts"
import { TRANSLATIONS } from "../src/i18n/translations.ts"

test("MOB-008: every published service card maps to a canonical backend serviceKey with complete AR & EN copy", () => {
  const catalog = getPublishedServicesCatalog()
  assert.ok(catalog.length >= 6)

  // Mirror parity with website `lib/requests/portal-request-services.ts`
  const websiteSource = readFileSync(
    new URL("../../lib/requests/portal-request-services.ts", import.meta.url),
    "utf8",
  )
  for (const key of PORTAL_REQUEST_SERVICE_KEYS) {
    assert.ok(websiteSource.includes(`"${key}"`), `Missing website serviceKey parity for ${key}`)
  }

  for (const item of catalog) {
    assert.ok(PORTAL_REQUEST_SERVICE_KEYS.includes(item.serviceKey))
    assert.ok(item.ar.title.trim().length > 0)
    assert.ok(item.ar.detailedDescription.trim().length > 10)
    assert.equal(item.ar.features.length, 4)
    assert.ok(item.en.title.trim().length > 0)
    assert.ok(item.en.detailedDescription.trim().length > 10)
    assert.equal(item.en.features.length, 4)

    // Detail lookup + Quote handoff carry the exact serviceKey
    assert.equal(getServiceByKey(item.serviceKey)?.serviceKey, item.serviceKey)
    const handoff = resolveQuoteServiceHandoff(item.serviceKey)
    assert.equal(handoff.allowed, true)
    assert.equal(handoff.sanitizedServiceKey, item.serviceKey)
  }

  // Category & bilingual search filtering works cleanly
  const clearanceOnly = filterPublishedServices({ category: "clearance" })
  assert.equal(clearanceOnly.length, 1)
  assert.equal(clearanceOnly[0]?.serviceKey, "customs_clearance")

  const arabicSeaSearch = filterPublishedServices({ query: "البحري" })
  assert.ok(arabicSeaSearch.some((s) => s.serviceKey === "sea_freight"))
})

test("MOB-008: unavailable or legacy service IDs are NEVER forwarded, guest screens never call admin APIs, and logout clears context", () => {
  // 1. Unavailable service in catalog MUST NOT forward its ID to the quote form
  const withUnavailable = PUBLISHED_SERVICES_CATALOG.map((item) =>
    item.serviceKey === "warehousing" ? { ...item, available: false } : item,
  )
  const blockedUnavailable = resolveQuoteServiceHandoff("warehousing", withUnavailable)
  assert.equal(blockedUnavailable.allowed, false)
  assert.equal(blockedUnavailable.sanitizedServiceKey, null)
  assert.equal(blockedUnavailable.reason, "service_unavailable")

  // 2. Stale / legacy / forged service keys are strictly rejected
  for (const stale of ["", "legacy_freight_2022", "admin_secret_service", "../etc/passwd"]) {
    const res = resolveQuoteServiceHandoff(stale)
    assert.equal(res.allowed, false)
    assert.equal(res.sanitizedServiceKey, null)
  }

  // 3. Logout reset leaves zero leftover state
  const cleanGuest = createCleanGuestNavigationContext()
  assert.equal(cleanGuest.selectedServiceKey, null)
  assert.equal(cleanGuest.quoteHandoffServiceKey, null)
  assert.equal(cleanGuest.detailReturnRoute, "guest_home")

  // 4. Guest routes are public and deep links parse cleanly without admin exposure
  for (const route of ["guest_home", "guest_services", "guest_service_detail", "guest_quote", "guest_track"]) {
    assert.equal(canAccessRoute(route, null), true)
  }
  const detailLink = parseDeepLinkDestination("nilelink://services/sea_freight")
  assert.equal(detailLink?.targetRoute, "guest_service_detail")
  assert.equal(detailLink?.entityId, "sea_freight")
  assert.equal(detailLink?.requiredAudience, "public")

  // 5. Static check: ZERO admin or portal API calls in any Guest screen or catalog file
  for (const relPath of [
    "../src/guest/servicesCatalogCore.ts",
    "../src/screens/GuestHomeScreen.tsx",
    "../src/screens/GuestServicesScreen.tsx",
    "../src/screens/GuestServiceDetailScreen.tsx",
  ]) {
    const src = readFileSync(new URL(relPath, import.meta.url), "utf8")
    assert.equal(src.includes("/api/admin"), false, `${relPath} must never reference /api/admin`)
    assert.equal(src.includes("/api/portal"), false, `${relPath} must never reference /api/portal`)
  }

  assert.deepEqual(Object.keys(TRANSLATIONS.ar).sort(), Object.keys(TRANSLATIONS.en).sort())
})
