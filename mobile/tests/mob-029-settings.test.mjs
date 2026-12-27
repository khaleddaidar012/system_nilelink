/**
 * MOB-029 — Settings, Per-User Scoped Preferences, Theme Resolution,
 * Context-Preserving Locale Switch & OS Permission Resume Re-check Tests.
 */

import assert from "node:assert/strict"
import test from "node:test"
import {
  DEFAULT_SCOPED_PREFERENCES,
  resolveEffectiveTheme,
  ScopedPreferencesManager,
  shouldRecheckNotificationPermissionOnResume,
  switchLocalePreservingEntityContext,
} from "../src/portal/settingsCore.ts"
import { InMemoryKeyValueStore } from "../src/offline/offlineEngineCore.ts"

test("MOB-029 AC #1: switching language on an open invoice preserves ID, amount & currency with Latin digits, and persists per-user across restart", async () => {
  const invoice = {
    id: "inv_2026_0041",
    amount: 48500,
    currency: "EGP",
    status: "partially_paid",
  }

  // Switch AR -> EN while viewing invoice detail
  const enView = switchLocalePreservingEntityContext({
    currentRoute: "portal_invoice_detail",
    entity: invoice,
    nextLocale: "en",
  })
  assert.equal(enView.route, "portal_invoice_detail")
  assert.equal(enView.locale, "en")
  assert.equal(enView.isRtl, false)
  assert.equal(enView.entity.id, "inv_2026_0041")
  assert.equal(enView.entity.amount, 48500)
  assert.equal(enView.entity.currency, "EGP")
  assert.match(enView.formattedAmount, /48,500/)

  // Switch EN -> AR while staying on exact same invoice
  const arView = switchLocalePreservingEntityContext({
    currentRoute: enView.route,
    entity: enView.entity,
    nextLocale: "ar",
  })
  assert.equal(arView.route, "portal_invoice_detail")
  assert.equal(arView.isRtl, true)
  assert.equal(arView.entity.id, "inv_2026_0041")
  assert.equal(arView.entity.amount, 48500)
  assert.equal(arView.entity.currency, "EGP")
  assert.match(arView.formattedAmount, /48,500/, "Arabic mode MUST still use Latin digits 0-9")
  assert.equal(/[\u0660-\u0669]/.test(arView.formattedAmount), false)

  // Scoped per-user persistence survives simulated restart without leaking across users
  const kv = new InMemoryKeyValueStore()
  const storeA = new ScopedPreferencesManager(kv)
  await storeA.save(
    { ...DEFAULT_SCOPED_PREFERENCES, locale: "en", themeMode: "dark" },
    "user_company_a",
  )

  // Fresh manager instance simulates app restart
  const storeAfterRestart = new ScopedPreferencesManager(kv)
  const restoredA = await storeAfterRestart.load("user_company_a")
  assert.equal(restoredA.locale, "en")
  assert.equal(restoredA.themeMode, "dark")

  // Different user & guest keep their own independent defaults (`ar`, `system`)
  const restoredB = await storeAfterRestart.load("user_company_b")
  assert.equal(restoredB.locale, "ar")
  assert.equal(restoredB.themeMode, "system")
})

test("MOB-029 AC #2: OS system theme changes affect ONLY 'system' mode, and returning from Device Settings triggers notification permission re-check", () => {
  // Auto / System mode tracks OS theme changes
  assert.equal(resolveEffectiveTheme("system", "light"), "light")
  assert.equal(resolveEffectiveTheme("system", "dark"), "dark")

  // Explicit Light/Dark mode MUST ignore OS system theme changes
  assert.equal(resolveEffectiveTheme("light", "dark"), "light")
  assert.equal(resolveEffectiveTheme("dark", "light"), "dark")

  // Returning from Device Settings (`background` or `inactive` -> `active`) triggers permission re-check
  assert.equal(shouldRecheckNotificationPermissionOnResume("background", "active"), true)
  assert.equal(shouldRecheckNotificationPermissionOnResume("inactive", "active"), true)
  assert.equal(shouldRecheckNotificationPermissionOnResume("active", "active"), false)
  assert.equal(shouldRecheckNotificationPermissionOnResume("active", "background"), false)
})
