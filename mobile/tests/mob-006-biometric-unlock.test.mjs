import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { InMemoryKeyValueStore } from "../src/offline/offlineEngineCore.ts"
import {
  BiometricSessionManager,
  hasForbiddenBiometricSecrets,
} from "../src/auth/biometricUnlockCore.ts"
import { TRANSLATIONS } from "../src/i18n/translations.ts"

const USER_A_SESSION = {
  userId: "usr_company_a",
  email: "owner@company-a.test",
  role: "customer_admin",
  firstName: "Ahmed",
  lastName: "A",
  status: "active",
  customerId: "cust_a",
  companyName: "Company A Logistics",
  accountStatus: "active",
}

const CAPABILITY_FACE_ID = {
  available: true,
  enrolled: true,
  hardwareType: "face_id",
}

test("MOB-006: skipping persists per account without repeated prompting, and failed biometric never opens home", async () => {
  const store = new InMemoryKeyValueStore()
  const manager = new BiometricSessionManager(store, () => "2026-12-26T14:00:00.000Z")

  // First verified sign-in -> prompt shown
  assert.equal(await manager.shouldShowEnrollmentPrompt("usr_company_a", CAPABILITY_FACE_ID), true)

  // User skips -> future checks NEVER re-prompt this user
  await manager.skipForUser("usr_company_a")
  assert.equal(await manager.shouldShowEnrollmentPrompt("usr_company_a", CAPABILITY_FACE_ID), false)

  // Another user on the same device still gets the one-time prompt choice
  assert.equal(await manager.shouldShowEnrollmentPrompt("usr_company_b", CAPABILITY_FACE_ID), true)

  // Failed OS biometric during enrollment stores NO binding
  const failedEnroll = await manager.enrollForUser({
    session: USER_A_SESSION,
    hardwareType: "face_id",
    authenticate: async () => ({ success: false, reason: "failed" }),
  })
  assert.equal(failedEnroll.ok, false)
  assert.equal((await manager.loadState()).binding, null)

  // Successful enrollment stores ONLY non-sensitive metadata (ZERO password / token / biometric template)
  const okEnroll = await manager.enrollForUser({
    session: USER_A_SESSION,
    hardwareType: "face_id",
    authenticate: async () => ({ success: true }),
  })
  assert.equal(okEnroll.ok, true)
  const rawStored = store.peekRaw("nilelink.mob006.biometric_state.v1")
  assert.ok(rawStored)
  assert.equal(hasForbiddenBiometricSecrets(rawStored), false)

  // Failed or cancelled biometric on unlock NEVER grants a session
  const failedUnlock = await manager.unlockSession({
    authenticate: async () => ({ success: false, reason: "failed" }),
    refreshSession: async () => true,
    fetchAuthMe: async () => ({ authenticated: true }),
  })
  assert.equal(failedUnlock.ok, false)
  assert.equal(failedUnlock.reason, "biometric_failed")

  const cancelledUnlock = await manager.unlockSession({
    authenticate: async () => ({ success: false, reason: "cancelled" }),
    refreshSession: async () => true,
    fetchAuthMe: async () => ({ authenticated: true }),
  })
  assert.equal(cancelledUnlock.ok, false)
  assert.equal(cancelledUnlock.reason, "biometric_cancelled")
})

test("MOB-006: biometric success NEVER revives a server-revoked session, blocks account switching, and unlinks on logout", async () => {
  const store = new InMemoryKeyValueStore()
  const manager = new BiometricSessionManager(store, () => "2026-12-26T14:05:00.000Z")

  await manager.enrollForUser({
    session: USER_A_SESSION,
    hardwareType: "biometric_prompt",
    authenticate: async () => ({ success: true }),
  })

  // 1. OS biometric succeeds, BUT server revoked session -> MUST fail and wipe local binding!
  const revokedOutcome = await manager.unlockSession({
    authenticate: async () => ({ success: true }),
    refreshSession: async () => false,
    fetchAuthMe: async () => ({ authenticated: false }),
  })
  assert.equal(revokedOutcome.ok, false)
  assert.equal(revokedOutcome.reason, "server_session_revoked")
  assert.equal((await manager.loadState()).binding, null)

  // Re-enroll Account A
  await manager.enrollForUser({
    session: USER_A_SESSION,
    hardwareType: "face_id",
    authenticate: async () => ({ success: true }),
  })

  // 2. OS biometric succeeds, server refresh returns a DIFFERENT user (Account B) -> MUST reject & wipe binding!
  const mismatchOutcome = await manager.unlockSession({
    authenticate: async () => ({ success: true }),
    refreshSession: async () => true,
    fetchAuthMe: async () => ({
      authenticated: true,
      user: {
        id: "usr_company_b",
        email: "other@company-b.test",
        firstName: "Other",
        lastName: "B",
        role: "customer_admin",
        status: "active",
      },
      customer: { id: "cust_b", companyName: "Company B", accountStatus: "active" },
    }),
  })
  assert.equal(mismatchOutcome.ok, false)
  assert.equal(mismatchOutcome.reason, "account_mismatch")
  assert.equal((await manager.loadState()).binding, null)

  // 3. Re-enroll Account A -> valid biometric + valid server refresh for Account A -> succeeds!
  await manager.enrollForUser({
    session: USER_A_SESSION,
    hardwareType: "face_id",
    authenticate: async () => ({ success: true }),
  })
  const okUnlock = await manager.unlockSession({
    authenticate: async () => ({ success: true }),
    refreshSession: async () => true,
    fetchAuthMe: async () => ({
      authenticated: true,
      user: {
        id: USER_A_SESSION.userId,
        email: USER_A_SESSION.email,
        firstName: USER_A_SESSION.firstName,
        lastName: USER_A_SESSION.lastName,
        role: USER_A_SESSION.role,
        status: "active",
      },
      customer: { id: "cust_a", companyName: "Company A Logistics", accountStatus: "active" },
    }),
  })
  assert.equal(okUnlock.ok, true)
  assert.equal(okUnlock.session.userId, USER_A_SESSION.userId)

  // 4. Account switch isolation wipes Account A binding when Account B signs in
  const wiped = await manager.enforceAccountSwitchIsolation("usr_company_b")
  assert.equal(wiped, true)
  assert.equal((await manager.loadState()).binding, null)

  // 5. Logout revokes binding cleanly
  await manager.enrollForUser({
    session: USER_A_SESSION,
    hardwareType: "touch_id",
    authenticate: async () => ({ success: true }),
  })
  await manager.revokeBinding()
  assert.equal((await manager.loadState()).binding, null)

  // 6. Native Face ID & Android Biometric permissions configured + AR/EN key parity
  const appConfig = readFileSync(new URL("../app.config.ts", import.meta.url), "utf8")
  assert.ok(appConfig.includes("NSFaceIDUsageDescription"))
  assert.ok(appConfig.includes("android.permission.USE_BIOMETRIC"))
  assert.deepEqual(Object.keys(TRANSLATIONS.ar).sort(), Object.keys(TRANSLATIONS.en).sort())
})
