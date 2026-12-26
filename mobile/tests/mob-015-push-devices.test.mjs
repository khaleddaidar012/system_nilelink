/**
 * MOB-015 — Notifications Permission Primer & Push Device Registration Unit Tests.
 */

import assert from "node:assert/strict"
import test from "node:test"
import {
  maskPushToken,
  PushDeviceRegistrationManager,
  shouldShowNotificationPrimer,
  EMPTY_PUSH_REGISTRATION_STATE,
} from "../src/notifications/pushRegistrationCore.ts"

function createMemoryStore() {
  const map = new Map()
  return {
    async getItem(key) {
      return map.has(key) ? map.get(key) : null
    },
    async setItem(key, value) {
      map.set(key, value)
    },
    async removeItem(key) {
      map.delete(key)
    },
  }
}

test("MOB-015: primer shows before OS prompt; Later and OS denial never block access and never nag", async () => {
  const store = createMemoryStore()
  const registered = []
  const revoked = []
  const events = []
  let osPermission = "undetermined"
  let osDialogCalls = 0

  const manager = new PushDeviceRegistrationManager({
    store,
    api: {
      async registerDevice(payload) {
        registered.push(payload)
        return { success: true }
      },
      async revokeDevice(payload) {
        revoked.push(payload)
        return { success: true }
      },
    },
    runtime: {
      async getOrCreateDeviceId() {
        return "nl-device-mob015-01"
      },
      async readPermission() {
        return osPermission
      },
      async requestPermission() {
        osDialogCalls += 1
        osPermission = "denied"
        return "denied"
      },
      async getNativePushToken() {
        return "fcm-token-secret-should-never-appear-1234"
      },
    },
    onEvent: (ev) => events.push(ev),
  })

  // 1. Before any choice -> primer should show (OS dialog NOT called yet!)
  const firstCheck = await manager.shouldPromptAfterAuth("user_a")
  assert.equal(firstCheck.shouldShowPrimer, true)
  assert.equal(osDialogCalls, 0)

  // 2. Tapping "Later / لاحقًا" defers cleanly without calling OS dialog or registering
  await manager.deferPrimer("user_a")
  assert.equal(osDialogCalls, 0)
  assert.equal(registered.length, 0)
  const afterDefer = await manager.shouldPromptAfterAuth("user_a")
  assert.equal(afterDefer.shouldShowPrimer, false)

  // 3. Another user on same device starts clean
  const userBCheck = await manager.shouldPromptAfterAuth("user_b")
  assert.equal(userBCheck.shouldShowPrimer, true)

  // 4. User B opens real OS dialog and taps Deny -> never blocks app, never registers
  const deniedOutcome = await manager.requestPermissionAndRegister({
    userId: "user_b",
    platform: "android",
    channelVersion: 1,
    soundEnabled: true,
    soundChoice: "nilelink_stamp",
    locale: "ar",
  })
  assert.equal(osDialogCalls, 1)
  assert.equal(deniedOutcome.permission, "denied")
  assert.equal(deniedOutcome.registered, false)
  assert.equal(deniedOutcome.canContinueInApp, true)
  assert.equal(registered.length, 0)
  assert.equal(
    shouldShowNotificationPrimer({
      userId: "user_b",
      osPermission: "denied",
      state: EMPTY_PUSH_REGISTRATION_STATE,
    }),
    false,
  )
})

test("MOB-015: approving registers device ONCE, rotates on OS token change, and masks tokens in logs", async () => {
  const store = createMemoryStore()
  const registered = []
  const events = []
  let osPermission = "undetermined"
  let currentToken = "fcm_token_v1_secret_value_9988"

  const manager = new PushDeviceRegistrationManager({
    store,
    api: {
      async registerDevice(payload) {
        registered.push(payload)
        return { success: true }
      },
      async revokeDevice() {
        return { success: true }
      },
    },
    runtime: {
      async getOrCreateDeviceId() {
        return "nl-device-mob015-02"
      },
      async readPermission() {
        return osPermission
      },
      async requestPermission() {
        osPermission = "granted"
        return "granted"
      },
      async getNativePushToken() {
        return currentToken
      },
    },
    onEvent: (ev) => events.push(ev),
  })

  const ctx = {
    userId: "user_a",
    platform: "android",
    appVersion: "1.0.0",
    channelVersion: 1,
    soundEnabled: true,
    soundChoice: "nilelink_stamp",
    locale: "ar",
  }

  // Approve -> registers ONCE
  const approve = await manager.requestPermissionAndRegister(ctx)
  assert.equal(approve.permission, "granted")
  assert.equal(approve.registered, true)
  assert.equal(registered.length, 1)
  assert.equal(registered[0].pushToken, currentToken)

  // Repeated syncs on app launch / render -> idempotent, still 1 POST!
  const repeat1 = await manager.ensureRegisteredOnce(ctx)
  const repeat2 = await manager.ensureRegisteredOnce(ctx)
  assert.equal(repeat1.skipped, true)
  assert.equal(repeat2.skipped, true)
  assert.equal(registered.length, 1)

  // OS rotates FCM token -> sends ONE rotation POST
  currentToken = "fcm_token_v2_rotated_value_7744"
  const rotated = await manager.handleTokenRotation(ctx, currentToken)
  assert.equal(rotated.registered, true)
  assert.equal(rotated.rotated, true)
  assert.equal(registered.length, 2)
  assert.equal(registered[1].pushToken, currentToken)

  // Ensure NO raw push token ever leaked into diagnostic events
  const serializedEvents = JSON.stringify(events)
  assert.equal(serializedEvents.includes("fcm_token_v1_secret_value_9988"), false)
  assert.equal(serializedEvents.includes("fcm_token_v2_rotated_value_7744"), false)
  assert.equal(maskPushToken(currentToken), "***7744")
})

test("MOB-015: logout revokes subscription and switching User A -> User B binds cleanly to B", async () => {
  const store = createMemoryStore()
  const registered = []
  const revoked = []

  const manager = new PushDeviceRegistrationManager({
    store,
    api: {
      async registerDevice(payload) {
        registered.push(payload)
        return { success: true }
      },
      async revokeDevice(payload) {
        revoked.push(payload)
        return { success: true }
      },
    },
    runtime: {
      async getOrCreateDeviceId() {
        return "nl-shared-device-03"
      },
      async readPermission() {
        return "granted"
      },
      async requestPermission() {
        return "granted"
      },
      async getNativePushToken() {
        return "apns_shared_device_token_5511"
      },
    },
  })

  // User A registers
  await manager.ensureRegisteredOnce({
    userId: "user_a",
    platform: "ios",
    channelVersion: 1,
    soundEnabled: true,
    soundChoice: "nilelink_stamp",
    locale: "en",
  })
  assert.equal(registered.length, 1)

  // User A signs out -> immediate DELETE /api/mobile/devices revocation
  const rev = await manager.revokeCurrentDevice("user_a")
  assert.equal(rev.revoked, true)
  assert.equal(revoked.length, 1)
  assert.equal(revoked[0].deviceId, "nl-shared-device-03")

  // User B signs in on same device -> registers fresh (NOT skipped as User A's fingerprint!)
  const bRes = await manager.ensureRegisteredOnce({
    userId: "user_b",
    platform: "ios",
    channelVersion: 1,
    soundEnabled: true,
    soundChoice: "nilelink_stamp",
    locale: "ar",
  })
  assert.equal(bRes.registered, true)
  assert.equal(bRes.skipped, false)
  assert.equal(registered.length, 2)
})
