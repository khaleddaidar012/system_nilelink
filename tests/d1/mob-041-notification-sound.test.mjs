import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { readFile } from "node:fs/promises"
import path from "node:path"
import { after, before, test } from "node:test"
import { Miniflare } from "miniflare"
import { readD1MigrationStatements } from "../../scripts/d1/migrations.mjs"
import {
  ANDROID_NOTIFICATION_CHANNELS,
  APPROVED_NOTIFICATION_SOUND,
  buildApnsPayload,
  buildFcmPayload,
  resolveDeliverySoundDecision,
} from "../../lib/notifications/sound-policy.ts"
import { SmartNotificationGrouper } from "../../lib/notifications/smart-grouper.ts"
import {
  D1MobileDeviceStore,
  D1NotificationDeliveryCoordinator,
} from "../../lib/notifications/mobile-device-store.ts"
import {
  dispatchWorkflowNotificationsToMobile,
  resolveMobileDeepLink,
} from "../../lib/notifications/mobile-dispatch.ts"
import { verifyBearerSecret } from "../../lib/notifications/cron-auth.ts"
import { createMobilePushFlushWorker, resolveFlushMode } from "../../workers/mobile-push-flush/index.ts"
import { WorkflowStore, notification as buildWorkflowNote } from "../../lib/workflows/runtime.ts"
import { createAccessToken, ACCESS_COOKIE_NAME } from "../../lib/auth/token-service.ts"
import { GET as listDevicesRoute, POST as registerDeviceRoute, DELETE as deleteDeviceRoute } from "../../app/api/mobile/devices/route.ts"
import { GET as getPrefsRoute, PUT as updatePrefsRoute } from "../../app/api/mobile/notification-preferences/route.ts"

const ROOT = path.resolve(import.meta.dirname, "../..")

/** Deterministic virtual timer harness for exact trailing-debounce tests without flaky sleeps. */
function createVirtualClock(startMs = 1_700_000_000_000) {
  let currentMs = startMs
  let nextId = 1
  const timers = new Map()
  return {
    now: () => currentMs,
    scheduleTimer(fn, delayMs) {
      const id = nextId++
      timers.set(id, { runAt: currentMs + delayMs, fn })
      return id
    },
    clearTimer(id) {
      timers.delete(id)
    },
    async advanceBy(ms) {
      const target = currentMs + ms
      while (true) {
        let earliest = null
        for (const [id, entry] of timers.entries()) {
          if (entry.runAt <= target && (!earliest || entry.runAt < earliest.entry.runAt)) {
            earliest = { id, entry }
          }
        }
        if (!earliest) break
        timers.delete(earliest.id)
        currentMs = earliest.entry.runAt
        earliest.entry.fn()
        // Allow async mutex/dispatch microtasks to settle deterministically.
        await new Promise((r) => setImmediate(r))
      }
      currentMs = target
      await new Promise((r) => setImmediate(r))
    },
  }
}

function makeEvent(index, overrides = {}) {
  return {
    eventId: `evt_${index}`,
    notificationId: `note_${index}`,
    userId: "user_a",
    deviceId: "dev_android_1",
    platform: "android",
    pushToken: "fcm_token_placeholder_1234567890",
    policy: {
      notificationsEnabled: true,
      soundEnabled: true,
      soundPreference: "nilelink_stamp",
    },
    title: `Shipment update #${index}`,
    body: `Container stage updated (${index})`,
    deepLink: `nilelink://requests/req_${index}`,
    eventType: "request_update",
    ...overrides,
  }
}

// ============================================================================
// 1. Binary Asset Integrity & CC0 License Verification
// ============================================================================
test("MOB-041 approved Stamp-362622.wav is byte-identical, valid PCM WAV (<1s), and documented across all targets", async () => {
  const assetPaths = [
    path.join(ROOT, "public/sounds/Stamp-362622.wav"),
    path.join(ROOT, "mobile/assets/notifications/Stamp-362622.wav"),
    path.join(ROOT, "mobile/android/app/src/main/res/raw/stamp_362622.wav"),
    path.join(ROOT, "mobile/ios/NileLinkLogistics/Resources/Stamp-362622.wav"),
  ]

  for (const filePath of assetPaths) {
    const buf = await readFile(filePath)
    assert.equal(buf.length, APPROVED_NOTIFICATION_SOUND.bytes, `Exact byte length mismatch for ${filePath}`)
    const digest = createHash("sha256").update(buf).digest("hex")
    assert.equal(digest, APPROVED_NOTIFICATION_SOUND.sha256, `SHA-256 mismatch for ${filePath}`)
    assert.equal(buf.toString("ascii", 0, 4), "RIFF")
    assert.equal(buf.toString("ascii", 8, 12), "WAVE")

    let off = 12
    let audioFormat = 0
    let byteRate = 0
    let dataSize = 0
    while (off + 8 <= buf.length) {
      const id = buf.toString("ascii", off, off + 4)
      const sz = buf.readUInt32LE(off + 4)
      if (id === "fmt ") {
        audioFormat = buf.readUInt16LE(off + 8)
        byteRate = buf.readUInt32LE(off + 16)
      } else if (id === "data") {
        dataSize = sz
      }
      off += 8 + sz + (sz % 2)
    }
    assert.equal(audioFormat, 1, "Must be standard uncompressed Linear PCM WAV")
    const durationMs = Math.round((dataSize / byteRate) * 1000)
    assert.equal(durationMs, APPROVED_NOTIFICATION_SOUND.durationMs)
    assert.ok(durationMs < 1000, "Must satisfy <1s design target")
    assert.ok(durationMs < 30000, "Must satisfy <30s Apple APNs limit")
  }

  const licenseDoc = await readFile(path.join(ROOT, "docs/notifications/MOB-041-sound-license.md"), "utf8")
  assert.match(licenseDoc, /kermite607/)
  assert.match(licenseDoc, /CC0 1\.0/)
  assert.match(licenseDoc, /freesound\.org\/people\/kermite607\/sounds\/362622/)
  assert.match(licenseDoc, new RegExp(APPROVED_NOTIFICATION_SOUND.sha256))
})

// ============================================================================
// 2. Smart Notification Grouping Scenarios (Single, 5, 20, Rapid, 2 Groups, Dedup, Races)
// ============================================================================
test("Scenario 1: Single notification produces 1 visible alert and 1 stamp sound on Android & iOS", async () => {
  const clock = createVirtualClock()
  const dispatched = []
  const grouper = new SmartNotificationGrouper({
    debounceWindowMs: 1000,
    now: clock.now,
    scheduleTimer: clock.scheduleTimer,
    clearTimer: clock.clearTimer,
    onDispatch: (envelope, decision) => {
      dispatched.push({ envelope, decision })
    },
  })

  await grouper.enqueue(makeEvent(1, { platform: "android" }))
  await grouper.enqueue(makeEvent(1, { deviceId: "dev_ios_1", platform: "ios" }))
  assert.equal(dispatched.length, 0, "Single independent event waits trailing debounce window")

  await clock.advanceBy(999)
  assert.equal(dispatched.length, 0)

  await clock.advanceBy(1)
  assert.equal(dispatched.length, 2)

  const android = dispatched.find((d) => d.envelope.platform === "android")
  const ios = dispatched.find((d) => d.envelope.platform === "ios")

  assert.equal(android.decision.playSound, true)
  assert.equal(android.decision.androidChannelId, ANDROID_NOTIFICATION_CHANNELS.stampSound)
  const fcm = buildFcmPayload(android.envelope, android.decision)
  assert.equal(fcm.message.android.notification.channel_id, "nilelink_general_stamp_v1")
  assert.equal(fcm.message.android.notification.sound, "stamp_362622")
  assert.equal(fcm.message.data.groupAlertBehavior, "children")
  assert.equal(fcm.message.data.suppressClientManualSound, "true")

  assert.equal(ios.decision.playSound, true)
  assert.equal(ios.decision.iosSound, "Stamp-362622.wav")
  const apns = buildApnsPayload(ios.envelope, ios.decision, "com.nilelink.logistics")
  assert.equal(apns.body.aps.sound, "Stamp-362622.wav")
  assert.equal(apns.body.aps["interruption-level"], "active")
  assert.equal(apns.body.suppressClientManualSound, "true")
})

test("Scenario 2: Simultaneous batches of 5 and 20 notifications display EVERY alert and play sound ONLY on the final alert", async () => {
  const clock = createVirtualClock()
  const dispatched = []
  const grouper = new SmartNotificationGrouper({
    now: clock.now,
    scheduleTimer: clock.scheduleTimer,
    clearTimer: clock.clearTimer,
    onDispatch: (envelope, decision) => dispatched.push({ envelope, decision }),
  })

  // Batch of 5 on Android
  const batch5 = Array.from({ length: 5 }, (_, i) => makeEvent(i + 1, { platform: "android" }))
  const res5 = await grouper.enqueueBatch(batch5, { batchId: "b5", sealBatch: true })
  assert.equal(res5.acceptedCount, 5)
  assert.equal(res5.dispatchedCount, 5)
  assert.equal(dispatched.length, 5)
  assert.deepEqual(dispatched.map((d) => d.envelope.eventId), ["evt_1", "evt_2", "evt_3", "evt_4", "evt_5"])
  assert.deepEqual(dispatched.map((d) => d.decision.playSound), [false, false, false, false, true])

  // Preceding 4 use Android silent channel with sound omitted
  for (let i = 0; i < 4; i++) {
    const fcm = buildFcmPayload(dispatched[i].envelope, dispatched[i].decision)
    assert.equal(fcm.message.android.notification.channel_id, "nilelink_general_silent_v1")
    assert.equal("sound" in fcm.message.android.notification, false)
  }
  const fcmLast = buildFcmPayload(dispatched[4].envelope, dispatched[4].decision)
  assert.equal(fcmLast.message.android.notification.channel_id, "nilelink_general_stamp_v1")
  assert.equal(fcmLast.message.android.notification.sound, "stamp_362622")

  // Batch of 20 on iOS
  dispatched.length = 0
  const batch20 = Array.from({ length: 20 }, (_, i) =>
    makeEvent(100 + i + 1, { deviceId: "dev_ios_1", platform: "ios" }),
  )
  const res20 = await grouper.enqueueBatch(batch20, { batchId: "b20", sealBatch: true })
  assert.equal(res20.acceptedCount, 20)
  assert.equal(dispatched.length, 20)

  const soundCount = dispatched.filter((d) => d.decision.playSound).length
  assert.equal(soundCount, 1, "20 simultaneous notifications must produce exactly 1 sound")
  assert.equal(dispatched[19].decision.playSound, true)
  assert.equal(dispatched[19].envelope.eventId, "evt_120")

  // Verify iOS APNs omits `aps.sound` for 0..18 and includes `Stamp-362622.wav` ONLY on 19
  for (let i = 0; i < 19; i++) {
    const apns = buildApnsPayload(dispatched[i].envelope, dispatched[i].decision, "com.nilelink.logistics")
    assert.equal("sound" in apns.body.aps, false, `Preceding iOS alert #${i} MUST omit aps.sound`)
  }
  const apnsLast = buildApnsPayload(dispatched[19].envelope, dispatched[19].decision, "com.nilelink.logistics")
  assert.equal(apnsLast.body.aps.sound, "Stamp-362622.wav")
})

test("Scenario 3 & 4: Rapid consecutive independent notifications (1,000 ms trailing debounce) followed by a second independent group", async () => {
  const clock = createVirtualClock()
  const dispatched = []
  const grouper = new SmartNotificationGrouper({
    debounceWindowMs: 1000,
    now: clock.now,
    scheduleTimer: clock.scheduleTimer,
    clearTimer: clock.clearTimer,
    onDispatch: (envelope, decision) => dispatched.push({ envelope, decision, at: clock.now() }),
  })

  // Group 1: 4 rapid notifications spaced 300ms apart
  await grouper.enqueue(makeEvent(1))
  await clock.advanceBy(300)
  await grouper.enqueue(makeEvent(2)) // flushes #1 silently right away
  assert.equal(dispatched.length, 1)
  assert.equal(dispatched[0].envelope.eventId, "evt_1")
  assert.equal(dispatched[0].decision.playSound, false)

  await clock.advanceBy(300)
  await grouper.enqueue(makeEvent(3)) // flushes #2 silently
  await clock.advanceBy(300)
  await grouper.enqueue(makeEvent(4)) // flushes #3 silently
  assert.equal(dispatched.length, 3)
  assert.equal(dispatched.filter((d) => d.decision.playSound).length, 0)

  // Quiet window elapses -> #4 plays sound
  await clock.advanceBy(1000)
  assert.equal(dispatched.length, 4)
  assert.equal(dispatched[3].envelope.eventId, "evt_4")
  assert.equal(dispatched[3].decision.playSound, true)

  // Group 2 arrives 2 seconds later (independent group) -> 2 rapid events -> 1 new sound on final event
  await clock.advanceBy(2000)
  await grouper.enqueue(makeEvent(5))
  await clock.advanceBy(200)
  await grouper.enqueue(makeEvent(6))
  await clock.advanceBy(1000)

  assert.equal(dispatched.length, 6)
  assert.deepEqual(dispatched.map((d) => d.decision.playSound), [false, false, false, true, false, true])
  assert.notEqual(dispatched[3].envelope.groupId, dispatched[5].envelope.groupId)
})

test("Scenario 5 & 6: Duplicate event delivery (including redelivery of final alert) and concurrent race safety", async () => {
  const clock = createVirtualClock()
  const dispatched = []
  const grouper = new SmartNotificationGrouper({
    debounceWindowMs: 1000,
    now: clock.now,
    scheduleTimer: clock.scheduleTimer,
    clearTimer: clock.clearTimer,
    onDispatch: async (envelope, decision) => {
      await new Promise((r) => setImmediate(r))
      dispatched.push({ envelope, decision })
    },
  })

  // Concurrent burst of 10 events fired simultaneously with Promise.all
  await Promise.all(Array.from({ length: 10 }, (_, i) => grouper.enqueue(makeEvent(i + 1))))
  await clock.advanceBy(1000)
  assert.equal(dispatched.length, 10)
  assert.equal(dispatched.filter((d) => d.decision.playSound).length, 1, "Concurrent burst must still play exactly 1 sound")

  // Redeliver the final event (evt_10) AND an earlier event (evt_3) -> must be ignored before grouping
  const dupFinal = await grouper.enqueue(makeEvent(10))
  const dupEarlier = await grouper.enqueue(makeEvent(3))
  assert.equal(dupFinal.status, "deduplicated")
  assert.equal(dupEarlier.status, "deduplicated")

  await clock.advanceBy(2000)
  assert.equal(dispatched.length, 10, "Duplicate redelivery must not add notifications or play a second sound")
})

test("Scenario 7 & 8: Disabled notifications, muted preference, system default sound, and no Critical Alerts", () => {
  const disabled = resolveDeliverySoundDecision(
    { notificationsEnabled: false, soundEnabled: true, soundPreference: "nilelink_stamp" },
    true,
  )
  assert.equal(disabled.shouldDeliver, false)
  assert.equal(disabled.playSound, false)

  const muted = resolveDeliverySoundDecision(
    { notificationsEnabled: true, soundEnabled: false, soundPreference: "nilelink_stamp" },
    true,
  )
  assert.equal(muted.shouldDeliver, true)
  assert.equal(muted.playSound, false)
  assert.equal(muted.androidChannelId, ANDROID_NOTIFICATION_CHANNELS.silentVisible)
  assert.equal(muted.iosSound, undefined)

  const systemDefault = resolveDeliverySoundDecision(
    { notificationsEnabled: true, soundEnabled: true, soundPreference: "system_default" },
    true,
  )
  assert.equal(systemDefault.playSound, true)
  assert.equal(systemDefault.androidChannelId, ANDROID_NOTIFICATION_CHANNELS.systemDefaultSound)
  assert.equal(systemDefault.iosSound, "default")

  const apnsSystem = buildApnsPayload(
    {
      eventId: "e_sys",
      userId: "u1",
      deviceId: "d1",
      platform: "ios",
      pushToken: "tok",
      groupId: "g1",
      sequenceIndex: 0,
      isFinalInGroup: true,
      title: "T",
      body: "B",
    },
    systemDefault,
  )
  assert.equal(apnsSystem.body.aps.sound, "default")
  assert.notEqual(apnsSystem.body.aps["interruption-level"], "critical")
  assert.equal(typeof apnsSystem.body.aps.sound, "string", "Never emit dictionary critical sound object")
})

// ============================================================================
// 3. Real Cloudflare D1 / Miniflare Integration Tests (Devices, User A->B Handoff,
//    Preferences API, Cross-Isolate Grouping, Workflow Commit Hook)
// ============================================================================
let simulator, db, userACookie, userBCookie
const USER_A = "0000000000000000000000a1"
const USER_B = "0000000000000000000000b2"
const CUST_A = "0000000000000000000000c1"
const envKeys = ["DATABASE_PROVIDER", "D1_MIGRATION_PREVIEW", "JWT_SECRET"]
const originalEnv = Object.fromEntries(envKeys.map((k) => [k, process.env[k]]))
const cfSymbol = Symbol.for("__cloudflare-context__")
const originalCfContext = globalThis[cfSymbol]

before(async () => {
  process.env.DATABASE_PROVIDER = "d1"
  process.env.D1_MIGRATION_PREVIEW = "true"
  process.env.JWT_SECRET = "mob041-test-secret-key-minimum-32-chars!"

  simulator = new Miniflare({
    modules: true,
    script: "export default { fetch() { return new Response('ok') } }",
    d1Databases: { DB: "mob041-test-db" },
  })
  db = await simulator.getD1Database("DB")

  for (const statement of await readD1MigrationStatements()) {
    await db.prepare(statement).run()
  }

  globalThis[cfSymbol] = { env: { DB: db } }

  await db
    .prepare("INSERT INTO customers (id, data) VALUES (?, ?)")
    .bind(CUST_A, JSON.stringify({ _id: CUST_A, companyName: "Nile Cargo Co", accountStatus: "active", createdAt: new Date().toISOString() }))
    .run()

  for (const [id, email, customerId] of [
    [USER_A, "user-a@nilelink.test", CUST_A],
    [USER_B, "user-b@nilelink.test", null],
  ]) {
    await db
      .prepare("INSERT INTO users (id, data) VALUES (?, ?)")
      .bind(
        id,
        JSON.stringify({
          _id: id,
          email,
          firstName: "Test",
          lastName: id.slice(-2),
          role: "customer_admin",
          status: "active",
          customerId,
          emailVerified: true,
          whatsappVerified: true,
          createdAt: new Date().toISOString(),
        }),
      )
      .run()
  }

  userACookie = `${ACCESS_COOKIE_NAME}=${await createAccessToken({
    userId: USER_A,
    email: "user-a@nilelink.test",
    firstName: "Test",
    lastName: "A1",
    role: "customer_admin",
    customerId: CUST_A,
  })}`
  userBCookie = `${ACCESS_COOKIE_NAME}=${await createAccessToken({
    userId: USER_B,
    email: "user-b@nilelink.test",
    firstName: "Test",
    lastName: "B2",
    role: "customer_admin",
  })}`
})

after(async () => {
  globalThis[cfSymbol] = originalCfContext
  for (const k of envKeys) {
    if (originalEnv[k] === undefined) delete process.env[k]
    else process.env[k] = originalEnv[k]
  }
  await simulator?.dispose()
})

test("D1 MOB-015 & MOB-041 API: register device, rotate token, user A->B transfer revokes A, update sound preferences, revoke on logout", async () => {
  // Register Android device for User A
  const regRes = await registerDeviceRoute(
    new Request("http://localhost/api/mobile/devices", {
      method: "POST",
      headers: { cookie: userACookie, "content-type": "application/json" },
      body: JSON.stringify({
        deviceId: "shared_phone_01",
        platform: "android",
        pushToken: "fcm_token_shared_phone_user_a_0001",
        appVersion: "1.0.0",
        soundEnabled: true,
        soundPreference: "nilelink_stamp",
        locale: "ar",
      }),
    }),
  )
  assert.equal(regRes.status, 200)
  const regJson = await regRes.json()
  assert.equal(regJson.success, true)
  assert.equal(regJson.device.soundPreference, "nilelink_stamp")
  assert.equal("pushToken" in regJson.device, false, "API response must not echo raw push token back")

  // Update sound preference via PUT /api/mobile/notification-preferences
  const prefRes = await updatePrefsRoute(
    new Request("http://localhost/api/mobile/notification-preferences", {
      method: "PUT",
      headers: { cookie: userACookie, "content-type": "application/json" },
      body: JSON.stringify({
        deviceId: "shared_phone_01",
        soundEnabled: true,
        soundPreference: "system_default",
      }),
    }),
  )
  assert.equal(prefRes.status, 200)

  const getPrefRes = await getPrefsRoute(
    new Request("http://localhost/api/mobile/notification-preferences?deviceId=shared_phone_01", {
      headers: { cookie: userACookie },
    }),
  )
  const getPrefJson = await getPrefRes.json()
  assert.equal(getPrefJson.preferences.soundPreference, "system_default")

  // MOB-015 critical handoff: User B signs in on the SAME physical device (`shared_phone_01`)
  const transferRes = await registerDeviceRoute(
    new Request("http://localhost/api/mobile/devices", {
      method: "POST",
      headers: { cookie: userBCookie, "content-type": "application/json" },
      body: JSON.stringify({
        deviceId: "shared_phone_01",
        platform: "android",
        pushToken: "fcm_token_shared_phone_user_a_0001",
        soundEnabled: true,
        soundPreference: "nilelink_stamp",
        locale: "en",
      }),
    }),
  )
  assert.equal(transferRes.status, 200)

  // User A MUST now have 0 active bindings on that phone!
  const listARes = await listDevicesRoute(
    new Request("http://localhost/api/mobile/devices", { headers: { cookie: userACookie } }),
  )
  const listAJson = await listARes.json()
  assert.equal(listAJson.devices.length, 0, "User A binding must be revoked when User B takes over the device")

  // User B logs out -> revokes device cleanly
  const delBRes = await deleteDeviceRoute(
    new Request("http://localhost/api/mobile/devices", {
      method: "DELETE",
      headers: { cookie: userBCookie, "content-type": "application/json" },
      body: JSON.stringify({ deviceId: "shared_phone_01" }),
    }),
  )
  assert.equal(delBRes.status, 200)
  const delBJson = await delBRes.json()
  assert.equal(delBJson.revokedCount, 1)
})

test("D1 persistent cross-isolate grouping works in background/terminated states (rapid trailing debounce + known batch + deduplication)", async () => {
  const deviceStore = new D1MobileDeviceStore(db)
  await deviceStore.registerDevice({
    userId: USER_A,
    deviceId: "pixel_9_pro",
    platform: "android",
    pushToken: "fcm_pixel_9_pro_token_1234567890",
    soundEnabled: true,
    soundPreference: "nilelink_stamp",
  })
  await deviceStore.registerDevice({
    userId: USER_A,
    deviceId: "iphone_16_pro",
    platform: "ios",
    pushToken: "apns_iphone_16_pro_token_1234567890",
    soundEnabled: true,
    soundPreference: "nilelink_stamp",
  })

  let fakeNow = 1_800_000_000_000
  const sent = []
  const makeCoordinator = () =>
    new D1NotificationDeliveryCoordinator(db, {
      debounceWindowMs: 1000,
      nowMs: () => fakeNow,
      dispatcher: async (envelope, decision) => {
        sent.push({ envelope, decision, at: fakeNow })
        return { delivered: true, provider: envelope.platform === "android" ? "fcm" : "apns", status: "sent", providerMessageId: `msg_${sent.length}` }
      },
    })

  // Isolate 1 receives independent event #1
  const r1 = await makeCoordinator().enqueueSingle({
    eventId: "d1_rapid_1",
    userId: USER_A,
    title: "Quote ready",
    body: "Quote QT-001 published",
    deepLink: "nilelink://quotes/qt1",
  })
  assert.equal(r1.buffered, 2) // 1 android + 1 ios
  assert.equal(sent.length, 0)

  // 400ms later, Isolate 2 receives event #2 -> flushes #1 silently for both devices, buffers #2
  fakeNow += 400
  const r2 = await makeCoordinator().enqueueSingle({
    eventId: "d1_rapid_2",
    userId: USER_A,
    title: "Invoice issued",
    body: "Invoice INV-001 issued",
    deepLink: "nilelink://invoices/inv1",
  })
  assert.equal(r2.dispatchedSilent, 2)
  assert.equal(r2.buffered, 2)
  assert.equal(sent.length, 2)
  assert.ok(sent.every((item) => item.decision.playSound === false))

  // Redeliver d1_rapid_2 before flush -> deduplicated cleanly!
  const dup = await makeCoordinator().enqueueSingle({
    eventId: "d1_rapid_2",
    userId: USER_A,
    title: "Invoice issued",
    body: "Invoice INV-001 issued",
  })
  assert.equal(dup.deduplicated, 2)
  assert.equal(dup.buffered, 0)

  // 1,100ms quiet window passes -> Isolate 3 drains expired buffered alerts WITH SOUND
  fakeNow += 1100
  const drained = await makeCoordinator().drainExpiredBuffered()
  assert.equal(drained.dispatchedWithSound, 2)

  const androidSent = sent.filter((s) => s.envelope.platform === "android")
  const iosSent = sent.filter((s) => s.envelope.platform === "ios")
  assert.deepEqual(androidSent.map((s) => s.decision.playSound), [false, true])
  assert.deepEqual(iosSent.map((s) => s.decision.playSound), [false, true])
  assert.equal(androidSent[1].decision.androidChannelId, "nilelink_general_stamp_v1")
  assert.equal(iosSent[1].decision.iosSound, "Stamp-362622.wav")

  // Known batch of 5 via dispatchWorkflowNotificationsToMobile (customer company broadcast -> resolves USER_A)
  sent.length = 0
  const batchNotes = Array.from({ length: 5 }, (_, i) =>
    buildWorkflowNote({
      _id: `wf_batch_${i + 1}`,
      targetAudience: "customer",
      recipientCustomerId: CUST_A,
      title: `Milestone ${i + 1}`,
      message: `Stage ${i + 1} completed`,
      relatedRequestId: `req_${i + 1}`,
    }),
  )
  assert.equal(resolveMobileDeepLink(batchNotes[0]), "nilelink://requests/req_1")

  const batchSummary = await dispatchWorkflowNotificationsToMobile(db, batchNotes, {
    batchId: "wf_b5",
    nowMs: () => fakeNow,
    dispatcher: async (envelope, decision) => {
      sent.push({ envelope, decision })
      return { delivered: true, provider: envelope.platform === "android" ? "fcm" : "apns", status: "sent", providerMessageId: `b_${sent.length}` }
    },
  })
  assert.equal(batchSummary.dispatchedSilent, 8) // 4 silent * 2 devices
  assert.equal(batchSummary.dispatchedWithSound, 2) // 1 sound * 2 devices
  assert.equal(sent.filter((s) => s.envelope.platform === "android" && s.decision.playSound).length, 1)
  assert.equal(sent.filter((s) => s.envelope.platform === "ios" && s.decision.playSound).length, 1)

  // Verify WorkflowStore.commit auto-hook does not disrupt workflow transactions
  const store = new WorkflowStore(db)
  const note = buildWorkflowNote({
    _id: "wf_commit_single_1",
    recipientUserId: USER_A,
    title: "Commit Hook Test",
    message: "Triggered via WorkflowStore.commit",
    relatedQuoteId: "qt_99",
  })
  await store.commit({ inserts: [{ table: "notifications", data: note }] })
  const deliveryRow = await db
    .prepare("SELECT eventId, deliveryState, deepLink FROM mobile_notification_deliveries WHERE eventId = ? LIMIT 1")
    .bind("wf_commit_single_1")
    .first()
  assert.equal(deliveryRow?.eventId, "wf_commit_single_1")
  assert.equal(deliveryRow?.deliveryState, "buffered")
  assert.equal(deliveryRow?.deepLink, "nilelink://quotes/qt_99")
})

test("MOB-041 Cron Companion Worker & constant-time Bearer auth + fast waitUntil flush", async () => {
  // 1. Constant-time Bearer token matching (including length-mismatch safety)
  assert.equal(await verifyBearerSecret("Bearer super-secret-flush-token", "super-secret-flush-token"), true)
  assert.equal(await verifyBearerSecret("Bearer short", "super-secret-flush-token"), false)
  assert.equal(await verifyBearerSecret("Bearer super-secret-flush-tokeN", "super-secret-flush-token"), false)
  assert.equal(await verifyBearerSecret("", "super-secret-flush-token"), false)
  assert.equal(await verifyBearerSecret("Bearer x", ""), false)

  // 2. Fast waitUntil layer (`scheduleFlush`) drains buffered single notification at ~1.1s
  let now = 1_750_000_000_000
  const dispatched = []
  let scheduledDelay = null
  let scheduledTask = null

  const singleNote = buildWorkflowNote({
    _id: "wf_waituntil_single_1",
    recipientUserId: USER_A,
    title: "Fast Flush",
    message: "Should deliver via scheduled waitUntil drain",
    relatedInvoiceId: "inv_77",
  })

  const queued = await dispatchWorkflowNotificationsToMobile(db, [singleNote], {
    nowMs: () => now,
    dispatcher: async (envelope, decision) => {
      dispatched.push({ envelope, decision })
      return { delivered: true, provider: envelope.platform === "android" ? "fcm" : "apns", status: "sent", providerMessageId: `wu_${dispatched.length}` }
    },
    scheduleFlush: (delayMs, task) => {
      scheduledDelay = delayMs
      scheduledTask = task
    },
  })
  assert.equal(queued.buffered, 2) // USER_A has Android + iOS devices registered above
  assert.equal(scheduledDelay, 1100)
  assert.equal(typeof scheduledTask, "function")

  // Run the waitUntil drain right after the 1,000 ms quiet window
  now += 1100
  await scheduledTask()
  const wuEvents = dispatched.filter((d) => d.envelope.eventId === "wf_waituntil_single_1")
  assert.equal(wuEvents.length, 2)
  assert.equal(wuEvents.every((d) => d.decision.playSound === true), true)

  // 3. Cron Companion Worker — Direct D1 binding mode (preferred zero-hop)
  const cronSent = []
  const worker = createMobilePushFlushWorker({
    nowMs: () => now,
    dispatcher: async (envelope, decision) => {
      cronSent.push({ envelope, decision })
      return { delivered: true, provider: envelope.platform === "android" ? "fcm" : "apns", status: "sent", providerMessageId: `cron_${cronSent.length}` }
    },
  })

  // Queue another single notification and let it expire so Cron drains it
  const coord = new D1NotificationDeliveryCoordinator(db, { nowMs: () => now })
  await coord.enqueueSingle({
    eventId: "cron_drain_evt_1",
    userId: USER_A,
    title: "Cron Safety Net",
    body: "Recovered by Cloudflare Cron Trigger",
  })
  now += 1200

  assert.equal(resolveFlushMode({ DB: db }), "d1-binding")
  const waitUntilPromises = []
  await worker.scheduled(
    { scheduledTime: now, cron: "* * * * *" },
    { DB: db, MOBILE_PUSH_FLUSH_SECRET: "cron-test-secret-0123456789" },
    { waitUntil: (p) => waitUntilPromises.push(p) },
  )
  assert.equal(waitUntilPromises.length, 1)
  await Promise.all(waitUntilPromises)
  const drainedCron = cronSent.filter((s) => s.envelope.eventId === "cron_drain_evt_1")
  assert.equal(drainedCron.length, 2)
  assert.equal(drainedCron.every((s) => s.decision.playSound === true), true)

  // 4. Worker HTTP /health (no secrets exposed) & /flush (constant-time auth)
  const healthRes = await worker.fetch(new Request("https://flush.internal/health"), {
    DB: db,
    MOBILE_PUSH_FLUSH_SECRET: "top-secret-never-leak",
    FCM_PRIVATE_KEY: "-----BEGIN PRIVATE KEY-----secret",
  })
  assert.equal(healthRes.status, 200)
  const healthText = await healthRes.text()
  assert.doesNotMatch(healthText, /top-secret-never-leak|BEGIN PRIVATE KEY/)
  assert.equal(JSON.parse(healthText).mode, "d1-binding")

  const forbiddenRes = await worker.fetch(new Request("https://flush.internal/flush", { method: "POST" }), {
    DB: db,
    MOBILE_PUSH_FLUSH_SECRET: "cron-test-secret-0123456789",
  })
  assert.equal(forbiddenRes.status, 403)

  const okRes = await worker.fetch(
    new Request("https://flush.internal/flush", {
      method: "POST",
      headers: { Authorization: "Bearer cron-test-secret-0123456789" },
    }),
    { DB: db, MOBILE_PUSH_FLUSH_SECRET: "cron-test-secret-0123456789" },
  )
  assert.equal(okRes.status, 200)
  assert.equal((await okRes.json()).ok, true)

  // 5. Worker Service Binding mode (`APP_SERVICE`)
  let serviceBindingAuth = null
  const sbWorker = createMobilePushFlushWorker()
  const sbRes = await sbWorker.fetch(
    new Request("https://flush.internal/flush", {
      method: "POST",
      headers: { Authorization: "Bearer sb-secret-123" },
    }),
    {
      MOBILE_PUSH_FLUSH_SECRET: "sb-secret-123",
      APP_SERVICE: {
        async fetch(_input, init) {
          serviceBindingAuth = new Headers(init?.headers).get("authorization")
          return Response.json({
            success: true,
            summary: { buffered: 0, dispatchedSilent: 0, dispatchedWithSound: 1, deduplicated: 0, skippedDisabled: 0, failed: 0 },
          })
        },
      },
    },
  )
  assert.equal(sbRes.status, 200)
  assert.equal(serviceBindingAuth, "Bearer sb-secret-123")
  assert.equal((await sbRes.json()).mode, "service-binding")
})
