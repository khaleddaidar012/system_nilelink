/**
 * MOB-048 — Company WhatsApp Voice Notes Tests:
 * - OGG Opus & MP4 binary container validation + 4 MB cap
 * - Recorder state machine (permission denial, live waveform, pause/resume, OS interruption, 2:00 cap, discard)
 * - Single-flight upload + ZERO automatic retry on uncertain/network failure
 * - Exact binary HTTP headers (`Content-Type`, `x-nilelink-action: reply`, `x-reply-key`, `x-reply-last`, `x-quote-id`, native `Origin`)
 */

import test from "node:test"
import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"

import {
  buildDeterministicPlaybackBars,
  buildWhatsAppAudioStreamUrl,
  createMinimalValidMp4VoiceBytes,
  createMinimalValidOggOpusVoiceBytes,
  formatVoiceTimer,
  getWhatsAppVoiceErrorMessage,
  normalizeMeteringDbToLevel,
  validateWhatsAppVoicePayload,
  WHATSAPP_VOICE_MAX_BYTES,
  WHATSAPP_VOICE_MAX_DURATION_MS,
  WHATSAPP_VOICE_WAVEFORM_BAR_COUNT,
  WhatsAppVoiceRecorderStateMachine,
  WhatsAppVoiceSendController,
} from "../src/staff/whatsappVoiceCore.ts"
import { buildWhatsAppQuoteTarget, generateWhatsAppReplyUuid } from "../src/staff/whatsappInboxCore.ts"
import { NileLinkHttpClient } from "../src/services/apiClientCore.ts"
import { MOBILE_API_CONTRACT_CATALOG } from "../src/services/apiContract.ts"

const mobileRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")

function makeOpenThread(overrides = {}) {
  const now = Date.UTC(2026, 11, 31, 14, 0, 0)
  return {
    id: "wa_conv_voice_1",
    canReply: true,
    state: "open",
    replyUntil: now + 10 * 3600_000,
    messages: [
      {
        messageId: 210,
        direction: "in",
        kind: "text",
        body: "Please send voice instructions for port pickup.",
        sentAt: now - 60_000,
        delivery: null,
        events: [],
      },
    ],
    ...overrides,
  }
}

test("MOB-048 AC #1: validates server-compatible OGG Opus & MP4 containers and rejects invalid/oversized payloads", () => {
  const validOgg = createMinimalValidOggOpusVoiceBytes(2048)
  const validMp4 = createMinimalValidMp4VoiceBytes(4096)

  assert.deepEqual(validateWhatsAppVoicePayload({ mimeType: "audio/ogg;codecs=opus", bytes: validOgg }), {
    valid: true,
    mimeType: "audio/ogg",
    byteLength: 2048,
  })
  assert.deepEqual(validateWhatsAppVoicePayload({ mimeType: "audio/mp4", bytes: validMp4 }), {
    valid: true,
    mimeType: "audio/mp4",
    byteLength: 4096,
  })

  // Unsupported MIME types rejected BEFORE network call
  assert.deepEqual(validateWhatsAppVoicePayload({ mimeType: "audio/webm", bytes: validOgg }), {
    valid: false,
    reason: "unsupported_mime",
  })
  assert.deepEqual(validateWhatsAppVoicePayload({ mimeType: "audio/wav", bytes: validMp4 }), {
    valid: false,
    reason: "unsupported_mime",
  })

  // Empty & oversized (> 4 MB) rejected
  assert.deepEqual(validateWhatsAppVoicePayload({ mimeType: "audio/mp4", bytes: new Uint8Array(0) }), {
    valid: false,
    reason: "empty_audio",
  })
  const tooLarge = new Uint8Array(WHATSAPP_VOICE_MAX_BYTES + 1)
  tooLarge.set(validMp4.slice(0, 24), 0)
  assert.deepEqual(validateWhatsAppVoicePayload({ mimeType: "audio/mp4", bytes: tooLarge }), {
    valid: false,
    reason: "too_large",
  })

  // Corrupt container headers rejected (spoofed audio/ogg without OggS/OpusHead or audio/mp4 without ftyp)
  const fakeBytes = new Uint8Array(128).fill(65)
  assert.deepEqual(validateWhatsAppVoicePayload({ mimeType: "audio/ogg", bytes: fakeBytes }), {
    valid: false,
    reason: "invalid_container_signature",
  })
  assert.deepEqual(validateWhatsAppVoicePayload({ mimeType: "audio/mp4", bytes: fakeBytes }), {
    valid: false,
    reason: "invalid_container_signature",
  })
})

test("MOB-048 AC #2: recorder handles mic denial, live waveform, pause/resume, OS interruption, 2:00 cap, and discard", () => {
  const machine = new WhatsAppVoiceRecorderStateMachine()

  // 1. Microphone permission denial -> clean recoverable state
  machine.beginPermissionRequest()
  const denied = machine.onPermissionDenied()
  assert.equal(denied.mode, "permission_denied")
  assert.equal(denied.errorReason, "permission_denied")
  assert.match(getWhatsAppVoiceErrorMessage("permission_denied", "ar"), /إذن الميكروفون/)

  // 2. Start recording -> live waveform & timer advance
  machine.startRecording()
  for (let i = 0; i < WHATSAPP_VOICE_WAVEFORM_BAR_COUNT + 6; i++) {
    machine.tick(500, normalizeMeteringDbToLevel(-45 + (i % 35)))
  }
  const mid = machine.getSnapshot()
  assert.equal(mid.mode, "recording")
  assert.equal(mid.waveform.length, WHATSAPP_VOICE_WAVEFORM_BAR_COUNT)
  assert.equal(formatVoiceTimer(mid.elapsedMs / 1000), "0:17")

  // 3. Pause & Resume preserve elapsed duration without resetting
  const paused = machine.pause()
  assert.equal(paused.mode, "paused")
  const pausedElapsed = paused.elapsedMs
  machine.tick(5000, 0.9) // ignored while paused
  assert.equal(machine.getSnapshot().elapsedMs, pausedElapsed)

  const resumed = machine.resume()
  assert.equal(resumed.mode, "recording")
  machine.tick(1000, 0.7)
  assert.equal(machine.getSnapshot().elapsedMs, pausedElapsed + 1000)

  // 4. OS Interruption (incoming phone call / background) transitions safely to interrupted
  const interrupted = machine.interrupt()
  assert.equal(interrupted.mode, "interrupted")
  assert.equal(interrupted.errorReason, "interrupted")

  // 5. Resume after interruption -> auto-stop strictly at 2:00 (120_000 ms)
  machine.resume()
  const capped = machine.tick(WHATSAPP_VOICE_MAX_DURATION_MS, 0.6)
  assert.equal(capped.elapsedMs, WHATSAPP_VOICE_MAX_DURATION_MS)
  assert.equal(capped.autoStoppedAtLimit, true)
  assert.equal(capped.mode, "preparing")
  assert.equal(formatVoiceTimer(capped.elapsedMs / 1000), "2:00")

  // 6. Preview ready & Discard before send wipes everything cleanly
  const ready = machine.setReadyClip({
    mimeType: "audio/mp4",
    bytes: createMinimalValidMp4VoiceBytes(1024),
    durationMs: 120_000,
    waveformSnapshot: capped.waveform,
  })
  assert.equal(ready.mode, "ready")
  assert.ok(ready.clip)

  const discarded = machine.discard()
  assert.equal(discarded.mode, "idle")
  assert.equal(discarded.clip, null)
  assert.equal(discarded.elapsedMs, 0)
  assert.equal(discarded.waveform.length, 0)

  // Deterministic playback bars remain stable per messageId
  assert.deepEqual(buildDeterministicPlaybackBars(107, 24), buildDeterministicPlaybackBars(107, 24))
})

test("MOB-048 AC #3: single-flight voice upload NEVER duplicates on double-tap or uncertain network drop", async () => {
  const now = Date.UTC(2026, 11, 31, 14, 0, 0)
  const detail = makeOpenThread()
  const clip = {
    mimeType: "audio/mp4",
    bytes: createMinimalValidMp4VoiceBytes(2048),
    durationMs: 8500,
    waveformSnapshot: [0.3, 0.7, 0.5],
  }
  const quote = buildWhatsAppQuoteTarget(detail.messages[0], "en")

  // 1. Network drop -> strictly ONE attempt, outcome: unknown, autoRetried: false
  let networkAttempts = 0
  const failingController = new WhatsAppVoiceSendController(async () => {
    networkAttempts += 1
    throw new Error("Connection reset mid-upload")
  })
  const uncertain = await failingController.submit({ detail, clip, quote, nowMs: now })
  assert.equal(networkAttempts, 1, "Uncertain voice upload MUST NEVER auto-retry!")
  assert.equal(uncertain.outcome, "unknown")
  assert.equal(uncertain.autoRetried, false)
  assert.equal(uncertain.shouldClearClip, true)

  // 2. Concurrent double-tap -> second call immediately rejected with busy (strictly 1 upload)
  let releaseFirst
  let concurrentCalls = 0
  const slowController = new WhatsAppVoiceSendController(async () => {
    concurrentCalls += 1
    await new Promise((r) => {
      releaseFirst = r
    })
    return { result: "accepted" }
  })
  const firstPromise = slowController.submit({ detail, clip, nowMs: now })
  const secondResult = await slowController.submit({ detail, clip, nowMs: now })
  assert.deepEqual(secondResult, { invalid: "busy" })
  releaseFirst()
  const firstResult = await firstPromise
  assert.equal(firstResult.outcome, "accepted")
  assert.equal(concurrentCalls, 1)

  // 3. Exact HTTP headers & binary POST without auto-retry on 500
  const calls = []
  const uuid = generateWhatsAppReplyUuid()
  const nativeClient = new NileLinkHttpClient({
    baseUrl: "https://nilelinklogistics.com",
    isNativeClient: true,
    fetchImpl: async (url, init) => {
      calls.push({ url: String(url), method: init?.method, headers: init?.headers ?? {}, body: init?.body })
      return new Response(JSON.stringify({ result: "accepted" }), { status: 200 })
    },
  })

  assert.equal(
    nativeClient.getWhatsAppAudioUrl("wa_conv_voice_1", 107),
    buildWhatsAppAudioStreamUrl("https://nilelinklogistics.com", "wa_conv_voice_1", 107),
  )

  const res = await nativeClient.sendWhatsAppVoiceReply({
    conversationId: "wa_conv_voice_1",
    audioBytes: clip.bytes,
    mimeType: "audio/mp4",
    key: uuid,
    lastMessageId: 210,
    quoteMessageId: 210,
  })
  assert.equal(res.result, "accepted")
  assert.equal(calls.length, 1)
  assert.equal(calls[0].method, "POST")
  assert.equal(calls[0].headers["content-type"], "audio/mp4")
  assert.equal(calls[0].headers["x-nilelink-action"], "reply")
  assert.equal(calls[0].headers["x-reply-key"], uuid)
  assert.equal(calls[0].headers["x-reply-last"], "210")
  assert.equal(calls[0].headers["x-quote-id"], "210")
  assert.equal(calls[0].headers.origin, "https://nilelinklogistics.com")

  let errAttempts = 0
  const errorClient = new NileLinkHttpClient({
    baseUrl: "https://nilelinklogistics.com",
    isNativeClient: true,
    fetchImpl: async () => {
      errAttempts += 1
      return new Response(JSON.stringify({ error: "Upstream error" }), { status: 500 })
    },
  })
  await assert.rejects(
    () =>
      errorClient.sendWhatsAppVoiceReply({
        conversationId: "wa_conv_voice_1",
        audioBytes: clip.bytes,
        mimeType: "audio/mp4",
        key: uuid,
        lastMessageId: 210,
      }),
    (err) => err.allowAutoRetry === false,
  )
  assert.equal(errAttempts, 1)

  // Contract + native permission + UI wiring verification
  assert.ok(MOBILE_API_CONTRACT_CATALOG.find((op) => op.id === "admin.whatsapp.conversations.replyVoice")?.isFinancialDecision)
  assert.ok(MOBILE_API_CONTRACT_CATALOG.find((op) => op.id === "admin.whatsapp.conversations.audio"))

  const [manifest, infoPlist, arStrings, enStrings, screenSrc] = await Promise.all([
    readFile(path.join(mobileRoot, "android/app/src/main/AndroidManifest.xml"), "utf8"),
    readFile(path.join(mobileRoot, "ios/NileLinkLogistics/Info.plist"), "utf8"),
    readFile(path.join(mobileRoot, "src/i18n/native/ar.json"), "utf8"),
    readFile(path.join(mobileRoot, "src/i18n/native/en.json"), "utf8"),
    readFile(path.join(mobileRoot, "src/screens/StaffWhatsAppInboxScreen.tsx"), "utf8"),
  ])
  assert.match(manifest, /android\.permission\.RECORD_AUDIO/)
  assert.match(infoPlist, /NSMicrophoneUsageDescription/)
  assert.match(arStrings, /NSMicrophoneUsageDescription/)
  assert.match(enStrings, /NSMicrophoneUsageDescription/)
  assert.match(screenSrc, /WhatsAppVoiceBubblePlayer/)
  assert.match(screenSrc, /WhatsAppVoiceRecorderBar/)
  assert.match(screenSrc, /WhatsAppVoiceSendController/)
})
