import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import path from "node:path"
import { test } from "node:test"
import {
  ANDROID_CHANNELS,
  APPROVED_SOUND,
  resolveClientNotificationRouting,
} from "../src/notifications/soundConfig.ts"
import {
  ensureAndroidChannelsWithAdapter,
  getStandardPermissionRequestOptions,
  resolveForegroundPresentation,
} from "../src/notifications/notificationManager.ts"
import { LocalSmartNotificationGrouper } from "../src/notifications/localSmartGrouper.ts"
import { TRANSLATIONS, isRtlLocale } from "../src/i18n/translations.ts"
import { getPalette } from "../src/theme/tokens.ts"

const MOBILE_ROOT = path.resolve(import.meta.dirname, "..")

function createVirtualClock(startMs = 1_750_000_000_000) {
  let nowMs = startMs
  let idSeq = 1
  const timers = new Map()
  return {
    now: () => nowMs,
    setTimer(fn, delayMs) {
      const id = idSeq++
      timers.set(id, { runAt: nowMs + delayMs, fn })
      return id
    },
    clearTimer(id) {
      timers.delete(id)
    },
    async advanceBy(ms) {
      const target = nowMs + ms
      while (true) {
        let next = null
        for (const [id, item] of timers.entries()) {
          if (item.runAt <= target && (!next || item.runAt < next.item.runAt)) {
            next = { id, item }
          }
        }
        if (!next) break
        timers.delete(next.id)
        nowMs = next.item.runAt
        next.item.fn()
        await new Promise((r) => setImmediate(r))
      }
      nowMs = target
      await new Promise((r) => setImmediate(r))
    },
  }
}

test("Android fresh install creates all 3 versioned channels with stamp_362622.wav, silent visible channel, and bypassDnd=false", async () => {
  const store = new Map()
  const adapter = {
    async getChannel(id) {
      return store.get(id) ?? null
    },
    async setChannel(id, cfg) {
      store.set(id, { id, ...cfg, importance: cfg.importance === "high" ? 4 : 3 })
    },
  }

  const report = await ensureAndroidChannelsWithAdapter(adapter, "ar")
  assert.equal(report.isFreshInstall, true)
  assert.equal(report.isUpgradeFromLegacy, false)
  assert.equal(report.inheritedMutedPreference, false)
  assert.deepEqual(report.createdChannels, [
    ANDROID_CHANNELS.stampId,
    ANDROID_CHANNELS.silentId,
    ANDROID_CHANNELS.systemDefaultId,
  ])

  const stamp = store.get(ANDROID_CHANNELS.stampId)
  const silent = store.get(ANDROID_CHANNELS.silentId)
  const system = store.get(ANDROID_CHANNELS.systemDefaultId)

  assert.equal(stamp.sound, "stamp_362622.wav")
  assert.equal(stamp.bypassDnd, false)
  assert.equal(silent.sound, null)
  assert.equal(silent.enableVibrate, false)
  assert.equal(silent.bypassDnd, false)
  assert.equal(system.sound, "default")
  assert.equal(system.bypassDnd, false)
})

test("Android upgrade from legacy channel respects existing muted preference and never overwrites user-edited channels", async () => {
  // Case A: User had muted legacy `nilelink_general` channel prior to upgrade
  const store = new Map([
    ["nilelink_general", { id: "nilelink_general", importance: 0, sound: null }],
  ])
  let setCalls = 0
  const adapter = {
    async getChannel(id) {
      return store.get(id) ?? null
    },
    async setChannel(id, cfg) {
      setCalls += 1
      store.set(id, { id, ...cfg, importance: cfg.importance === "high" ? 4 : 3 })
    },
  }

  const upgradeReport = await ensureAndroidChannelsWithAdapter(adapter, "en")
  assert.equal(upgradeReport.isFreshInstall, false)
  assert.equal(upgradeReport.isUpgradeFromLegacy, true)
  assert.equal(upgradeReport.inheritedMutedPreference, true)
  assert.equal(setCalls, 3)

  // Case B: Subsequent launch after user customized stamp channel in OS settings -> must NOT overwrite!
  store.set(ANDROID_CHANNELS.stampId, {
    id: ANDROID_CHANNELS.stampId,
    importance: 2,
    sound: "custom_user_ringtone",
  })
  const repeatReport = await ensureAndroidChannelsWithAdapter(adapter, "en")
  assert.equal(repeatReport.createdChannels.length, 0)
  assert.equal(repeatReport.preservedChannels.length, 3)
  assert.equal(setCalls, 3, "Existing versioned channels must never be overwritten")
  assert.equal(store.get(ANDROID_CHANNELS.stampId).sound, "custom_user_ringtone")
})

test("Foreground presentation mirrors silent-preceding / sound-final rules on Android & iOS without manual double-sound", () => {
  const prefs = { soundEnabled: true, soundChoice: "nilelink_stamp" }

  // iOS preceding notification (aps.sound omitted) -> visible banner, NO sound, NO manual sound
  const iosPreceding = resolveForegroundPresentation(
    { platform: "ios", apsSound: null, data: { playSound: "false" } },
    prefs,
  )
  assert.equal(iosPreceding.shouldShowBanner, true)
  assert.equal(iosPreceding.shouldPlaySound, false)
  assert.equal(iosPreceding.playManualSound, false)

  // iOS final notification (aps.sound = Stamp-362622.wav) -> visible + system sound ONLY
  const iosFinal = resolveForegroundPresentation(
    { platform: "ios", apsSound: APPROVED_SOUND.iosFilename, data: { playSound: "true" } },
    prefs,
  )
  assert.equal(iosFinal.shouldShowBanner, true)
  assert.equal(iosFinal.shouldPlaySound, true)
  assert.equal(iosFinal.playManualSound, false)

  // Android silent channel notification -> visible, NO sound
  const androidPreceding = resolveForegroundPresentation(
    { platform: "android", data: { androidChannelId: ANDROID_CHANNELS.silentId, playSound: "false" } },
    prefs,
  )
  assert.equal(androidPreceding.shouldShowAlert, true)
  assert.equal(androidPreceding.shouldPlaySound, false)
  assert.equal(androidPreceding.playManualSound, false)

  // User muted sound in app settings -> suppresses foreground sound even on final notification
  const mutedFinal = resolveForegroundPresentation(
    { platform: "ios", apsSound: APPROVED_SOUND.iosFilename, data: { playSound: "true" } },
    { soundEnabled: false, soundChoice: "silent" },
  )
  assert.equal(mutedFinal.shouldShowBanner, true)
  assert.equal(mutedFinal.shouldPlaySound, false)
  assert.equal(mutedFinal.playManualSound, false)

  // Standard permission request NEVER asks for iOS Critical Alerts
  const permOptions = getStandardPermissionRequestOptions()
  assert.equal(permOptions.ios.allowCriticalAlerts, false)
})

test("Client LocalSmartNotificationGrouper enforces single, batch 5/20, rapid 1000ms debounce, two groups, dedupe & permission denied", async () => {
  const clock = createVirtualClock()
  const scheduled = []
  let permissionGranted = true
  let prefs = { soundEnabled: true, soundChoice: "nilelink_stamp" }

  const grouper = new LocalSmartNotificationGrouper({
    debounceWindowMs: 1000,
    getPreferences: () => prefs,
    isOsPermissionGranted: () => permissionGranted,
    scheduleSystemNotification: (n) => scheduled.push(n),
    now: clock.now,
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
  })

  // Rapid 5 consecutive notifications within 1000ms -> 5 visible, 1 sound on #5
  for (let i = 1; i <= 5; i++) {
    await grouper.receiveSingle({ eventId: `loc_${i}`, title: `T${i}`, body: `B${i}` })
    if (i < 5) await clock.advanceBy(200)
  }
  await clock.advanceBy(1000)
  assert.equal(scheduled.length, 5)
  assert.deepEqual(scheduled.map((s) => s.playSound), [false, false, false, false, true])
  assert.equal(scheduled[4].iosSound, "Stamp-362622.wav")
  assert.equal(scheduled[0].iosSound, undefined)
  assert.equal(scheduled[0].androidChannelId, ANDROID_CHANNELS.silentId)
  assert.equal(scheduled[4].androidChannelId, ANDROID_CHANNELS.stampId)
  assert.equal(scheduled[4].androidGroupAlertBehavior, "children")

  // Duplicate redelivery of final event -> ignored
  const dup = await grouper.receiveSingle({ eventId: "loc_5", title: "T5", body: "B5" })
  assert.equal(dup, "deduplicated")

  // Second independent batch of 20 -> 20 visible, 1 new sound
  scheduled.length = 0
  const batch20 = Array.from({ length: 20 }, (_, i) => ({
    eventId: `loc_b20_${i + 1}`,
    title: `B${i + 1}`,
    body: `Msg ${i + 1}`,
  }))
  const res = await grouper.receiveKnownBatch(batch20)
  assert.equal(res.delivered, 20)
  assert.equal(scheduled.filter((s) => s.playSound).length, 1)
  assert.equal(scheduled[19].playSound, true)

  // Permission disabled -> zero OS notifications scheduled
  scheduled.length = 0
  permissionGranted = false
  const denied = await grouper.receiveSingle({ eventId: "loc_denied", title: "X", body: "Y" })
  assert.equal(denied, "permission_denied")
  await clock.advanceBy(1500)
  assert.equal(scheduled.length, 0)

  // System default routing check
  const sysRoute = resolveClientNotificationRouting({ soundEnabled: true, soundChoice: "system_default" }, true)
  assert.equal(sysRoute.androidChannelId, ANDROID_CHANNELS.systemDefaultId)
  assert.equal(sysRoute.iosSound, "default")
})

test("Native Android/iOS files, AR/EN RTL/LTR strings, and Light/Dark NileLink design tokens are complete and compliant", async () => {
  const manifest = await readFile(path.join(MOBILE_ROOT, "android/app/src/main/AndroidManifest.xml"), "utf8")
  assert.match(manifest, /nilelink_general_stamp_v1/)
  assert.doesNotMatch(manifest, /uses-permission[^>]*ACCESS_NOTIFICATION_POLICY/)

  const kotlin = await readFile(
    path.join(MOBILE_ROOT, "android/app/src/main/java/com/nilelink/logistics/notifications/NileLinkNotificationChannels.kt"),
    "utf8",
  )
  assert.match(kotlin, /stamp_362622/)
  assert.match(kotlin, /nilelink_general_silent_v1/)
  assert.match(kotlin, /GROUP_ALERT_CHILDREN/)
  assert.match(kotlin, /setSilent\(true\)/)
  assert.match(kotlin, /setBypassDnd\(false\)/)

  const swift = await readFile(path.join(MOBILE_ROOT, "ios/NileLinkLogistics/NileLinkNotificationDelegate.swift"), "utf8")
  const swiftCodeOnly = swift
    .split("\n")
    .filter((line) => !line.trim().startsWith("//"))
    .join("\n")
  assert.match(swiftCodeOnly, /Stamp-362622\.wav/)
  assert.doesNotMatch(swiftCodeOnly, /AVAudioPlayer|AudioServicesPlaySystemSound/)
  assert.match(swiftCodeOnly, /options: UNAuthorizationOptions = \[\.alert, \.sound, \.badge\]/)

  const plist = await readFile(path.join(MOBILE_ROOT, "ios/NileLinkLogistics/Info.plist"), "utf8")
  assert.match(plist, /Stamp-362622\.wav/)
  assert.doesNotMatch(plist, /critical-alerts/)

  // AR/EN translation key parity & RTL/LTR + Light/Dark palettes
  assert.deepEqual(Object.keys(TRANSLATIONS.ar).sort(), Object.keys(TRANSLATIONS.en).sort())
  assert.equal(isRtlLocale("ar"), true)
  assert.equal(isRtlLocale("en"), false)
  assert.equal(getPalette("light").accent, "#a4492a")
  assert.equal(getPalette("dark").accent, "#df7b4f")
})

test("EAS Build config (`eas.json`) defines preview APK/IPA and production AAB/IPA profiles safely", async () => {
  const raw = await readFile(path.join(MOBILE_ROOT, "eas.json"), "utf8")
  const eas = JSON.parse(raw)
  assert.equal(eas.build.preview.distribution, "internal")
  assert.equal(eas.build.preview.android.buildType, "apk")
  assert.equal(eas.build.preview.ios.simulator, false)
  assert.equal(eas.build["preview-ios-simulator"].ios.simulator, true)
  assert.equal(eas.build.production.android.buildType, "app-bundle")
  assert.equal(eas.build.production.env.NILELINK_APP_ENV, "production")
  assert.doesNotMatch(raw, /PRIVATE KEY|service_account|AIza/i, "No credentials in eas.json")

  const appConfigSource = await readFile(path.join(MOBILE_ROOT, "app.config.ts"), "utf8")
  assert.match(appConfigSource, /owner:\s*"nilelink-logistics"/)
  assert.match(appConfigSource, /slug:\s*"nilelink-logisticsapp"/)
  assert.match(appConfigSource, /42564baa-baba-4d72-aa96-365c97bcc542/)
  assert.match(appConfigSource, /com\.nilelink\.logistics/)
  assert.match(appConfigSource, /com\.nilelink\.logistics\.staging/)
})
