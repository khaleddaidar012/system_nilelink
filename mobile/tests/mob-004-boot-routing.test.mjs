import assert from "node:assert/strict"
import { existsSync } from "node:fs"
import { readFile } from "node:fs/promises"
import path from "node:path"
import { test } from "node:test"
import {
  canAccessRoute,
  ONBOARDING_SLIDE_COUNT,
  parseDeepLinkDestination,
  resolvePostBootstrapRoute,
  SPLASH_DURATION_MS,
} from "../src/navigation/routingCore.ts"
import { TRANSLATIONS } from "../src/i18n/translations.ts"

test("MOB-004: startup displays Splash while checking session and never leaks protected routes", () => {
  assert.equal(SPLASH_DURATION_MS, 1500)
  assert.equal(ONBOARDING_SLIDE_COUNT, 3)

  const booting = resolvePostBootstrapRoute({
    onboardingCompleted: true,
    session: { status: "booting", role: null },
    pendingDestination: parseDeepLinkDestination("nilelink://quotes/qt_1"),
  })
  assert.equal(booting.route, "splash")
  assert.equal(booting.restoredDestination, null)
  assert.equal(booting.deniedReason, null)
})

test("MOB-004: first launch opens Onboarding; subsequent restart skips Onboarding directly to Guest", () => {
  const firstRun = resolvePostBootstrapRoute({
    onboardingCompleted: false,
    session: { status: "unauthenticated", role: null },
  })
  assert.equal(firstRun.route, "onboarding")

  const secondRun = resolvePostBootstrapRoute({
    onboardingCompleted: true,
    session: { status: "unauthenticated", role: null },
  })
  assert.equal(secondRun.route, "guest_home")
})

test("MOB-004: authenticated sessions route strictly by role (Customer vs Staff) and restore authorized deferred links", () => {
  const customerHome = resolvePostBootstrapRoute({
    onboardingCompleted: false,
    session: { status: "authenticated", role: "customer_admin", companyName: "Alpha Co" },
  })
  assert.equal(customerHome.route, "customer_home")

  const staffHome = resolvePostBootstrapRoute({
    onboardingCompleted: false,
    session: { status: "authenticated", role: "staff" },
  })
  assert.equal(staffHome.route, "staff_home")

  const quoteLink = parseDeepLinkDestination("nilelink://quotes/qt_55")
  assert.ok(quoteLink)

  // Unauthenticated user clicking protected quote link => retains pending destination & goes to Sign In
  const deferredBeforeSignIn = resolvePostBootstrapRoute({
    onboardingCompleted: true,
    session: { status: "unauthenticated", role: null },
    pendingDestination: quoteLink,
  })
  assert.equal(deferredBeforeSignIn.route, "auth_signin")
  assert.equal(deferredBeforeSignIn.retainedPendingDestination?.rawUrl, "nilelink://quotes/qt_55")

  // After Customer signs in => restores deferred quote destination cleanly
  const restoredForCustomer = resolvePostBootstrapRoute({
    onboardingCompleted: true,
    session: { status: "authenticated", role: "customer" },
    pendingDestination: quoteLink,
  })
  assert.equal(restoredForCustomer.route, "customer_home")
  assert.equal(restoredForCustomer.restoredDestination?.entityId, "qt_55")
  assert.equal(restoredForCustomer.deniedReason, null)
})

test("MOB-004: admin and accounting links are STRICTLY BLOCKED for customer accounts", async () => {
  const adminLink = parseDeepLinkDestination("nilelink://admin/requests/req_99")
  const accountingLink = parseDeepLinkDestination("nilelink://accounting/dashboard")
  assert.equal(adminLink?.requiredAudience, "staff")
  assert.equal(accountingLink?.requiredAudience, "staff")

  const blockedAdmin = resolvePostBootstrapRoute({
    onboardingCompleted: true,
    session: { status: "authenticated", role: "customer_admin" },
    pendingDestination: adminLink,
  })
  assert.equal(blockedAdmin.route, "customer_home")
  assert.equal(blockedAdmin.restoredDestination, null)
  assert.equal(blockedAdmin.deniedReason, "unauthorized_role_link")

  const blockedAccounting = resolvePostBootstrapRoute({
    onboardingCompleted: true,
    session: { status: "authenticated", role: "customer" },
    pendingDestination: accountingLink,
  })
  assert.equal(blockedAccounting.route, "customer_home")
  assert.equal(blockedAccounting.deniedReason, "unauthorized_role_link")

  assert.equal(canAccessRoute("staff_home", "customer_admin"), false)
  assert.equal(canAccessRoute("staff_home", "staff"), true)
  assert.equal(canAccessRoute("customer_home", "staff"), false)
  assert.equal(canAccessRoute("customer_home", "customer"), true)
  assert.equal(canAccessRoute("guest_home", null), true)
  assert.deepEqual(Object.keys(TRANSLATIONS.ar).sort(), Object.keys(TRANSLATIONS.en).sort())

  const mobileRoot = path.resolve(import.meta.dirname, "..")
  for (const file of ["mark-primary.png", "lockup-en-on-light.png", "lockup-en-on-dark.png"]) {
    assert.equal(existsSync(path.join(mobileRoot, "assets/brand", file)), true, `Missing official brand asset ${file}`)
  }
  const splashSrc = await readFile(path.join(mobileRoot, "src/screens/SplashScreen.tsx"), "utf8")
  assert.match(splashSrc, /NileLinkBrandLockup/)
  assert.match(splashSrc, /dotsRow/)
  assert.match(splashSrc, /حلقة وصل تجارتك بالعالم\./)
  assert.doesNotMatch(splashSrc, /#02181E/i, "Splash must use NileLink Steel/Paper/Corten identity, never off-brand dark teal")
  assert.equal(TRANSLATIONS.ar.splashTagline, "خدمات لوجستية متكاملة")
  assert.equal(TRANSLATIONS.en.splashTagline, "Integrated Logistics Services")
})
