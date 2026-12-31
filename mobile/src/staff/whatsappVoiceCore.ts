/**
 * MOB-048 — Company WhatsApp Voice Notes Core (Recording, Live Waveform, Pause/Resume,
 * Interruption Handling, OGG Opus / MP4 Container Validation & Single-Flight Upload).
 *
 * Pure TypeScript domain module (zero React Native dependency -> fast deterministic tests):
 * - Matches website `v1.0` (`lib/whatsapp/inbox.ts` + `components/admin/whatsapp/Voice.tsx`) verbatim:
 *   - Server accepts ONLY `audio/ogg` (magic `OggS` + `OpusHead`) or `audio/mp4` (magic `ftyp` at offset 4).
 *   - Max clip size: `4_194_304` bytes (4 MB). Max recording duration: `120_000` ms (2:00).
 *   - Upload uses `POST /api/admin/whatsapp/conversations/{id}` with `Content-Type: audio/ogg|audio/mp4`,
 *     `x-nilelink-action: reply`, `x-reply-key: <uuid>`, `x-reply-last: <lastMessageId>`, optional `x-quote-id`.
 *   - Playback streams from `GET /api/admin/whatsapp/conversations/{id}?audio={messageId}`.
 *   - Strictly ZERO automatic retry on uncertain/network failure so voice messages NEVER duplicate!
 */

import type { AppLocale } from "../i18n/translations"
import { enforceLatinNumerals } from "../theme/formatting"
import {
  generateWhatsAppReplyUuid,
  isValidWhatsAppReplyUuid,
  resolveWhatsAppReplyBlockReason,
  type WhatsAppConversationDetail,
  type WhatsAppQuoteTarget,
  type WhatsAppReplyBlockReason,
  type WhatsAppReplyOutcomeCode,
} from "./whatsappInboxCore"

export const WHATSAPP_VOICE_MAX_BYTES = 4_194_304 // 4 MB (exact `lib/whatsapp/inbox.ts` limit)
export const WHATSAPP_VOICE_MAX_DURATION_MS = 120_000 // 2:00 (exact `Voice.tsx` limit)
export const WHATSAPP_VOICE_WAVEFORM_BAR_COUNT = 28

export type WhatsAppVoiceMimeType = "audio/ogg" | "audio/mp4"

export type WhatsAppVoiceRecorderMode =
  | "idle"
  | "asking_permission"
  | "permission_denied"
  | "recording"
  | "paused"
  | "interrupted"
  | "preparing"
  | "ready"
  | "sending"
  | "error"

export type WhatsAppVoicePreviewSim =
  | "normal"
  | "recording"
  | "paused"
  | "ready"
  | "permission_denied"
  | "interrupted"
  | "audio_expired"

export interface WhatsAppRecordedVoiceClip {
  mimeType: WhatsAppVoiceMimeType
  bytes: Uint8Array
  durationMs: number
  uri?: string | null
  waveformSnapshot: number[]
}

export type WhatsAppVoiceValidationResult =
  | { valid: true; mimeType: WhatsAppVoiceMimeType; byteLength: number }
  | {
      valid: false
      reason: "unsupported_mime" | "empty_audio" | "too_large" | "invalid_container_signature"
    }

function bytesToAscii(bytes: Uint8Array, start: number, end: number): string {
  const limit = Math.min(bytes.length, end)
  let out = ""
  for (let i = start; i < limit; i++) {
    out += String.fromCharCode(bytes[i] ?? 0)
  }
  return out
}

/**
 * Mirrors `lib/whatsapp/inbox.ts` lines 154-169:
 * - `audio/ogg`: MUST start with `OggS` AND contain `OpusHead` within the first 64 bytes.
 * - `audio/mp4`: MUST contain `ftyp` at bytes 4..8 (`head.slice(4, 8) === "ftyp"`).
 * - Size MUST be strictly `1 .. 4_194_304` bytes.
 */
export function validateWhatsAppVoicePayload(params: {
  mimeType: string
  bytes: Uint8Array
}): WhatsAppVoiceValidationResult {
  const cleanMime = params.mimeType.split(";")[0]?.trim().toLowerCase() ?? ""
  if (cleanMime !== "audio/ogg" && cleanMime !== "audio/mp4") {
    return { valid: false, reason: "unsupported_mime" }
  }
  const len = params.bytes.byteLength
  if (len <= 0) {
    return { valid: false, reason: "empty_audio" }
  }
  if (len > WHATSAPP_VOICE_MAX_BYTES) {
    return { valid: false, reason: "too_large" }
  }
  if (len < 12) {
    return { valid: false, reason: "invalid_container_signature" }
  }

  const head = bytesToAscii(params.bytes, 0, 64)
  if (cleanMime === "audio/ogg") {
    if (!head.startsWith("OggS") || !head.includes("OpusHead")) {
      return { valid: false, reason: "invalid_container_signature" }
    }
  } else {
    if (head.slice(4, 8) !== "ftyp") {
      return { valid: false, reason: "invalid_container_signature" }
    }
  }

  return {
    valid: true,
    mimeType: cleanMime,
    byteLength: len,
  }
}

/**
 * Builds a minimal valid `audio/mp4` (`ftypisom`) binary payload for isolated web preview
 * or unit testing without sending real audio over the network.
 */
export function createMinimalValidMp4VoiceBytes(totalBytes = 1024): Uint8Array {
  const size = Math.max(24, Math.min(totalBytes, WHATSAPP_VOICE_MAX_BYTES))
  const buf = new Uint8Array(size)
  // ISO BMFF box header: size=24, type='ftyp', major='M4A ', minor=0, compat='mp42isom'
  buf[3] = 24
  const header = "ftypM4A \x00\x00\x00\x00mp42isom"
  for (let i = 0; i < header.length; i++) {
    buf[4 + i] = header.charCodeAt(i)
  }
  return buf
}

/**
 * Builds a minimal valid `audio/ogg` (`OggS` + `OpusHead`) binary payload for unit testing.
 */
export function createMinimalValidOggOpusVoiceBytes(totalBytes = 1024): Uint8Array {
  const size = Math.max(48, Math.min(totalBytes, WHATSAPP_VOICE_MAX_BYTES))
  const buf = new Uint8Array(size)
  const oggs = "OggS"
  for (let i = 0; i < oggs.length; i++) buf[i] = oggs.charCodeAt(i)
  const opus = "OpusHead"
  for (let i = 0; i < opus.length; i++) buf[28 + i] = opus.charCodeAt(i)
  return buf
}

/**
 * Formats seconds cleanly as `M:SS` using Latin numerals (`0-9`) in both Arabic and English.
 */
export function formatVoiceTimer(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0))
  const mins = Math.floor(safe / 60)
  const secs = safe % 60
  return enforceLatinNumerals(`${mins}:${String(secs).padStart(2, "0")}`)
}

/**
 * Normalizes native microphone metering dB (`-60..0`) to a smooth visual bar amplitude `[0.14..1]`.
 */
export function normalizeMeteringDbToLevel(db: number | null | undefined): number {
  if (typeof db !== "number" || !Number.isFinite(db)) return 0.22
  const clamped = Math.max(-60, Math.min(0, db))
  const linear = (clamped + 60) / 60
  return Number(Math.max(0.14, Math.min(1, Math.pow(linear, 0.75))).toFixed(3))
}

/**
 * Appends a live waveform sample into a fixed-length rolling bar window (`WHATSAPP_VOICE_WAVEFORM_BAR_COUNT`).
 */
export function pushWaveformSample(
  bars: readonly number[],
  nextLevel: number,
  maxBars = WHATSAPP_VOICE_WAVEFORM_BAR_COUNT,
): number[] {
  const safe = Math.max(0.12, Math.min(1, Number.isFinite(nextLevel) ? nextLevel : 0.2))
  const next = [...bars, safe]
  return next.length > maxBars ? next.slice(next.length - maxBars) : next
}

/**
 * Generates deterministic, natural-looking playback waveform bars for a given WhatsApp message ID.
 */
export function buildDeterministicPlaybackBars(
  seed: number,
  barCount = WHATSAPP_VOICE_WAVEFORM_BAR_COUNT,
): number[] {
  const out: number[] = []
  let state = (Math.abs(Math.floor(seed)) || 17) * 2654435761
  for (let i = 0; i < barCount; i++) {
    state = (Math.imul(state ^ (i + 11), 1664525) + 1013904223) >>> 0
    const norm = (state % 1000) / 1000
    // Speech envelope modulation so ends taper gently
    const edgeFactor = i < 2 || i > barCount - 3 ? 0.55 : 1
    out.push(Number(Math.max(0.18, Math.min(0.96, (0.22 + norm * 0.74) * edgeFactor)).toFixed(3)))
  }
  return out
}

export function buildWhatsAppAudioStreamUrl(
  baseUrl: string,
  conversationId: string,
  messageId: number,
): string {
  const cleanBase = baseUrl.replace(/\/+$/, "")
  return `${cleanBase}/api/admin/whatsapp/conversations/${encodeURIComponent(
    conversationId,
  )}?audio=${encodeURIComponent(String(messageId))}`
}

export function getWhatsAppVoiceErrorMessage(
  reason:
    | "permission_denied"
    | "interrupted"
    | "unsupported_mime"
    | "empty_audio"
    | "too_large"
    | "invalid_container_signature"
    | "audio_expired"
    | "recording_failed",
  locale: AppLocale,
): string {
  const ar = locale === "ar"
  switch (reason) {
    case "permission_denied":
      return ar
        ? "تم رفض إذن الميكروفون. فعّل إذن الميكروفون من إعدادات الجهاز لتسجيل رسالة صوتية."
        : "Microphone permission denied. Enable microphone access in device settings to record a voice note."
    case "interrupted":
      return ar
        ? "توقف التسجيل مؤقتًا بسبب مقاطعة من النظام أو مكالمة. يمكنك الاستكمال أو المعاينة أو الحذف."
        : "Recording paused due to a system interruption or call. You can resume, preview, or discard."
    case "too_large":
      return ar
        ? "حجم التسجيل يتجاوز 4 ميجابايت. سجّل رسالة أقصر (الحد الأقصى دقيقتان)."
        : "Voice clip exceeds 4 MB limit. Please record a shorter clip (max 2:00)."
    case "empty_audio":
      return ar
        ? "التسجيل فارغ. جرّب التسجيل مرة أخرى."
        : "Recording is empty. Please try recording again."
    case "unsupported_mime":
    case "invalid_container_signature":
      return ar
        ? "صيغة الصوت غير متوافقة مع الخادم (المطلوب OGG Opus أو MP4 الصوتي)."
        : "Unsupported audio container (server requires OGG Opus or MP4 audio)."
    case "audio_expired":
      return ar
        ? "التسجيل غير متاح أو انتهت صلاحيته"
        : "Audio unavailable or expired"
    default:
      return ar
        ? "تعذّر تسجيل الرسالة الصوتية. حاول مجددًا."
        : "Could not record voice message. Please try again."
  }
}

export interface WhatsAppVoiceRecorderSnapshot {
  mode: WhatsAppVoiceRecorderMode
  elapsedMs: number
  waveform: number[]
  clip: WhatsAppRecordedVoiceClip | null
  errorReason:
    | "permission_denied"
    | "interrupted"
    | "unsupported_mime"
    | "empty_audio"
    | "too_large"
    | "invalid_container_signature"
    | "recording_failed"
    | null
  autoStoppedAtLimit: boolean
}

/**
 * Pure deterministic state machine for WhatsApp voice recording lifecycle:
 * - Permission request & explicit denial handling
 * - Live waveform & timer ticks with automatic 2:00 cap
 * - Pause & Resume without resetting elapsed duration
 * - OS interruption recovery (call / background) without silent loss or duplicate send
 * - Preview ready state & complete Discard before Send
 */
export class WhatsAppVoiceRecorderStateMachine {
  private state: WhatsAppVoiceRecorderSnapshot = {
    mode: "idle",
    elapsedMs: 0,
    waveform: [],
    clip: null,
    errorReason: null,
    autoStoppedAtLimit: false,
  }

  getSnapshot(): WhatsAppVoiceRecorderSnapshot {
    return {
      ...this.state,
      waveform: [...this.state.waveform],
    }
  }

  beginPermissionRequest(): WhatsAppVoiceRecorderSnapshot {
    this.state = {
      mode: "asking_permission",
      elapsedMs: 0,
      waveform: [],
      clip: null,
      errorReason: null,
      autoStoppedAtLimit: false,
    }
    return this.getSnapshot()
  }

  onPermissionDenied(): WhatsAppVoiceRecorderSnapshot {
    this.state = {
      mode: "permission_denied",
      elapsedMs: 0,
      waveform: [],
      clip: null,
      errorReason: "permission_denied",
      autoStoppedAtLimit: false,
    }
    return this.getSnapshot()
  }

  startRecording(): WhatsAppVoiceRecorderSnapshot {
    this.state = {
      mode: "recording",
      elapsedMs: 0,
      waveform: [0.22],
      clip: null,
      errorReason: null,
      autoStoppedAtLimit: false,
    }
    return this.getSnapshot()
  }

  tick(deltaMs: number, amplitudeLevel: number): WhatsAppVoiceRecorderSnapshot {
    if (this.state.mode !== "recording") return this.getSnapshot()
    const nextElapsed = Math.min(WHATSAPP_VOICE_MAX_DURATION_MS, this.state.elapsedMs + Math.max(0, deltaMs))
    const hitLimit = nextElapsed >= WHATSAPP_VOICE_MAX_DURATION_MS
    this.state = {
      ...this.state,
      elapsedMs: nextElapsed,
      waveform: pushWaveformSample(this.state.waveform, amplitudeLevel),
      mode: hitLimit ? "preparing" : "recording",
      autoStoppedAtLimit: hitLimit,
    }
    return this.getSnapshot()
  }

  pause(): WhatsAppVoiceRecorderSnapshot {
    if (this.state.mode !== "recording") return this.getSnapshot()
    this.state = { ...this.state, mode: "paused", errorReason: null }
    return this.getSnapshot()
  }

  resume(): WhatsAppVoiceRecorderSnapshot {
    if (this.state.mode !== "paused" && this.state.mode !== "interrupted") {
      return this.getSnapshot()
    }
    if (this.state.elapsedMs >= WHATSAPP_VOICE_MAX_DURATION_MS) {
      return this.getSnapshot()
    }
    this.state = { ...this.state, mode: "recording", errorReason: null }
    return this.getSnapshot()
  }

  interrupt(): WhatsAppVoiceRecorderSnapshot {
    if (this.state.mode !== "recording") return this.getSnapshot()
    this.state = {
      ...this.state,
      mode: "interrupted",
      errorReason: "interrupted",
    }
    return this.getSnapshot()
  }

  beginPreparing(): WhatsAppVoiceRecorderSnapshot {
    if (
      this.state.mode !== "recording" &&
      this.state.mode !== "paused" &&
      this.state.mode !== "interrupted"
    ) {
      return this.getSnapshot()
    }
    this.state = { ...this.state, mode: "preparing", errorReason: null }
    return this.getSnapshot()
  }

  setReadyClip(clip: WhatsAppRecordedVoiceClip): WhatsAppVoiceRecorderSnapshot {
    const check = validateWhatsAppVoicePayload({ mimeType: clip.mimeType, bytes: clip.bytes })
    if (!check.valid) {
      this.state = {
        mode: "error",
        elapsedMs: 0,
        waveform: [],
        clip: null,
        errorReason: check.reason,
        autoStoppedAtLimit: false,
      }
      return this.getSnapshot()
    }
    this.state = {
      ...this.state,
      mode: "ready",
      elapsedMs: Math.max(this.state.elapsedMs, clip.durationMs),
      clip,
      errorReason: null,
    }
    return this.getSnapshot()
  }

  failRecording(): WhatsAppVoiceRecorderSnapshot {
    this.state = {
      mode: "error",
      elapsedMs: 0,
      waveform: [],
      clip: null,
      errorReason: "recording_failed",
      autoStoppedAtLimit: false,
    }
    return this.getSnapshot()
  }

  discard(): WhatsAppVoiceRecorderSnapshot {
    this.state = {
      mode: "idle",
      elapsedMs: 0,
      waveform: [],
      clip: null,
      errorReason: null,
      autoStoppedAtLimit: false,
    }
    return this.getSnapshot()
  }
}

export interface WhatsAppVoiceUploadParams {
  conversationId: string
  audioBytes: Uint8Array
  mimeType: WhatsAppVoiceMimeType
  key: string
  lastMessageId: number
  quoteMessageId?: number
}

export interface WhatsAppVoiceSubmissionResult {
  outcome: WhatsAppReplyOutcomeCode
  key: string
  shouldClearClip: boolean
  shouldClearQuote: boolean
  autoRetried: false
}

/**
 * Single-flight WhatsApp voice note sender (`MOB-048`):
 * - Checks `canReply` / `replyUntil` / `state` / pending-send BEFORE uploading.
 * - Validates OGG Opus or MP4 binary container & 4 MB size BEFORE uploading.
 * - Uses single-flight mutex to eliminate duplicate sends from double-taps.
 * - NEVER auto-retries uncertain network errors (`outcome: "unknown"`, `autoRetried: false`).
 */
export class WhatsAppVoiceSendController {
  private inflight = false
  private readonly transport: (
    params: WhatsAppVoiceUploadParams,
  ) => Promise<{ result?: string }>

  constructor(
    transport: (params: WhatsAppVoiceUploadParams) => Promise<{ result?: string }>,
  ) {
    this.transport = transport
  }

  isBusy(): boolean {
    return this.inflight
  }

  async submit(params: {
    detail: Pick<WhatsAppConversationDetail, "id" | "canReply" | "state" | "replyUntil" | "messages">
    clip: WhatsAppRecordedVoiceClip
    quote?: WhatsAppQuoteTarget | null
    nowMs?: number
    keyOverride?: string
  }): Promise<
    | WhatsAppVoiceSubmissionResult
    | { blocked: WhatsAppReplyBlockReason }
    | {
        invalid:
          | "busy"
          | "unsupported_mime"
          | "empty_audio"
          | "too_large"
          | "invalid_container_signature"
      }
  > {
    if (this.inflight) return { invalid: "busy" }

    const blockReason = resolveWhatsAppReplyBlockReason(params.detail, params.nowMs)
    if (blockReason) return { blocked: blockReason }

    const check = validateWhatsAppVoicePayload({
      mimeType: params.clip.mimeType,
      bytes: params.clip.bytes,
    })
    if (!check.valid) return { invalid: check.reason }

    const latestMessageId = params.detail.messages[0]?.messageId ?? 0
    if (latestMessageId <= 0) return { blocked: "expired" }

    const key =
      params.keyOverride && isValidWhatsAppReplyUuid(params.keyOverride)
        ? params.keyOverride
        : generateWhatsAppReplyUuid()

    this.inflight = true
    let outcome: WhatsAppReplyOutcomeCode = "unknown"
    try {
      const response = await this.transport({
        conversationId: params.detail.id,
        audioBytes: params.clip.bytes,
        mimeType: check.mimeType,
        key,
        lastMessageId: latestMessageId,
        quoteMessageId: params.quote?.messageId,
      })
      const r = response?.result
      if (
        r === "accepted" ||
        r === "stale" ||
        r === "failed" ||
        r === "unavailable" ||
        r === "denied" ||
        r === "unknown"
      ) {
        outcome = r
      } else {
        outcome = "unknown"
      }
    } catch (err) {
      const status =
        err && typeof err === "object" && "httpStatus" in err
          ? Number((err as { httpStatus?: unknown }).httpStatus)
          : 0
      outcome = status === 403 || status === 404 ? "denied" : "unknown"
    } finally {
      this.inflight = false
    }

    const shouldClear = outcome === "accepted" || outcome === "unknown"
    return {
      outcome,
      key,
      shouldClearClip: shouldClear,
      shouldClearQuote: shouldClear,
      autoRetried: false,
    }
  }
}
