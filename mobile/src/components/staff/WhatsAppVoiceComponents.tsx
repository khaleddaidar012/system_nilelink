/**
 * MOB-048 — WhatsApp Voice Bubble Player & Live-Waveform Voice Recorder Capsule.
 *
 * Strictly mobile-native NileLink visual language with website `v1.0` parity:
 * - Received & sent audio messages play via authenticated `expo-audio` stream on iOS/Android
 *   (`GET /api/admin/whatsapp/conversations/{id}?audio={messageId}`) and isolated progress preview on Web.
 * - Recording capsule features: discard, pulsing red dot (gray when paused), Latin timer (`M:SS`),
 *   real-time animated waveform bars, pause/resume, finish-to-preview playback, interruption recovery,
 *   microphone permission denial feedback, and single-flight Send.
 */

import React, { useEffect, useMemo, useState } from "react"
import { Animated, Easing, Platform, Pressable, StyleSheet, View } from "react-native"
import { useAudioPlayer, useAudioPlayerStatus } from "expo-audio"
import { StateBanner } from "../ui"
import { AppIcon } from "../ui/AppIcon"
import { AppText } from "../ui/AppText"
import type { AppLocale } from "../../i18n/translations"
import type { NileLinkMobileApiClient } from "../../services/apiClient"
import {
  WHATSAPP_BRAND_GREEN,
  WHATSAPP_BRAND_GREEN_DARK,
} from "../../staff/whatsappInboxCore"
import {
  buildDeterministicPlaybackBars,
  formatVoiceTimer,
  getWhatsAppVoiceErrorMessage,
  WHATSAPP_VOICE_WAVEFORM_BAR_COUNT,
  type WhatsAppRecordedVoiceClip,
  type WhatsAppVoiceRecorderMode,
} from "../../staff/whatsappVoiceCore"
import { getPalette, RADIUS, type ResolvedTheme } from "../../theme/tokens"

const USE_NATIVE_DRIVER = Platform.OS !== "web"

export interface WhatsAppVoiceBubblePlayerProps {
  conversationId: string
  messageId: number
  apiClient: NileLinkMobileApiClient
  outgoing: boolean
  fileLabel?: string | null
  durationHintSec?: number
  expired?: boolean
  locale: AppLocale
  resolvedTheme: ResolvedTheme
}

export function WhatsAppVoiceBubblePlayer({
  conversationId,
  messageId,
  apiClient,
  outgoing,
  fileLabel = null,
  durationHintSec = 18,
  expired = false,
  locale,
  resolvedTheme,
}: WhatsAppVoiceBubblePlayerProps) {
  const palette = getPalette(resolvedTheme)
  const ar = locale === "ar"
  const bars = useMemo(() => buildDeterministicPlaybackBars(messageId, 24), [messageId])

  const [webPlaying, setWebPlaying] = useState(false)
  const [webElapsedSec, setWebElapsedSec] = useState(0)
  const [loadFailed, setLoadFailed] = useState(expired)
  const [nativeLoaded, setNativeLoaded] = useState(false)

  useEffect(() => {
    setLoadFailed(expired)
  }, [expired])

  // Native audio player (lazy-loaded on first tap to avoid preloading every audio bubble in thread)
  const nativePlayer = useAudioPlayer(null, { updateInterval: 200 })
  const nativeStatus = useAudioPlayerStatus(nativePlayer)

  // Web isolated playback progress simulation (never hits production network)
  useEffect(() => {
    if (Platform.OS !== "web" || !webPlaying) return
    const timer = setInterval(() => {
      setWebElapsedSec((prev) => {
        if (prev + 0.25 >= durationHintSec) {
          setWebPlaying(false)
          return 0
        }
        return prev + 0.25
      })
    }, 250)
    return () => clearInterval(timer)
  }, [durationHintSec, webPlaying])

  if (loadFailed) {
    return (
      <View
        style={[
          styles.expiredRow,
          {
            backgroundColor:
              resolvedTheme === "dark" ? "rgba(255,255,255,0.05)" : "rgba(13,12,11,0.04)",
            borderColor: palette.border,
          },
        ]}
      >
        <AppIcon name="alert-circle" size={15} color={palette.textSecondary} />
        <AppText
          variant="caption"
          tone="secondary"
          locale={locale}
          resolvedTheme={resolvedTheme}
          style={{ flex: 1 }}
        >
          {getWhatsAppVoiceErrorMessage("audio_expired", locale)}
        </AppText>
      </View>
    )
  }

  const isPlaying = Platform.OS === "web" ? webPlaying : Boolean(nativeStatus.playing)
  const totalSec =
    Platform.OS === "web"
      ? durationHintSec
      : nativeStatus.duration > 0
        ? nativeStatus.duration
        : durationHintSec
  const currentSec = Platform.OS === "web" ? webElapsedSec : nativeStatus.currentTime || 0
  const progress = totalSec > 0 ? Math.max(0, Math.min(1, currentSec / totalSec)) : 0
  const activeBarCutoff = Math.round(progress * bars.length)

  const handleTogglePlay = async () => {
    if (Platform.OS === "web") {
      setWebPlaying((prev) => !prev)
      return
    }
    try {
      if (nativeStatus.playing) {
        nativePlayer.pause()
        return
      }
      if (!nativeLoaded) {
        const uri = apiClient.getWhatsAppAudioUrl(conversationId, messageId)
        nativePlayer.replace({ uri })
        setNativeLoaded(true)
      }
      if (nativeStatus.duration > 0 && nativeStatus.currentTime >= nativeStatus.duration - 0.25) {
        await nativePlayer.seekTo(0)
      }
      nativePlayer.play()
    } catch {
      setLoadFailed(true)
    }
  }

  const playedColor = outgoing ? WHATSAPP_BRAND_GREEN : palette.accent
  const unplayedColor =
    resolvedTheme === "dark" ? "rgba(255,255,255,0.22)" : "rgba(13,12,11,0.18)"

  return (
    <View style={styles.playerWrap} accessibilityLabel={ar ? "رسالة صوتية" : "Voice message"}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          isPlaying
            ? ar
              ? "إيقاف تشغيل الرسالة الصوتية"
              : "Pause voice message"
            : ar
              ? "تشغيل الرسالة الصوتية"
              : "Play voice message"
        }
        onPress={() => void handleTogglePlay()}
        style={[
          styles.playBtn,
          { backgroundColor: outgoing ? WHATSAPP_BRAND_GREEN_DARK : palette.accent },
        ]}
      >
        <AppIcon name={isPlaying ? "pause" : "play"} size={15} color="#ffffff" />
      </Pressable>

      <View style={styles.playerTrackCol}>
        <View style={styles.barsRow}>
          {bars.map((amp, i) => (
            <View
              key={i}
              style={[
                styles.waveBar,
                {
                  height: Math.max(5, Math.round(amp * 24)),
                  backgroundColor: i < activeBarCutoff ? playedColor : unplayedColor,
                },
              ]}
            />
          ))}
        </View>
        <View
          style={{
            height: 4,
            borderRadius: 2,
            backgroundColor: unplayedColor,
            overflow: "hidden",
          }}
        >
          <View
            style={{
              height: "100%",
              width: `${Math.round(progress * 100)}%`,
              backgroundColor: playedColor,
              borderRadius: 2,
            }}
          />
        </View>
        <View style={styles.playerMetaRow}>
          <AppText
            variant="caption"
            tone="secondary"
            locale="en"
            resolvedTheme={resolvedTheme}
            latinDigits
            style={{ fontSize: 11 }}
          >
            {isPlaying || currentSec > 0
              ? `${formatVoiceTimer(currentSec)} / ${formatVoiceTimer(totalSec)}`
              : formatVoiceTimer(totalSec)}
          </AppText>
          <View style={styles.voiceBadgeInline}>
            <AppIcon name="volume-2" size={11} color={palette.textTertiary} />
            <AppText
              variant="caption"
              tone="tertiary"
              locale={locale}
              resolvedTheme={resolvedTheme}
              numberOfLines={1}
              style={{ fontSize: 10, maxWidth: 135 }}
            >
              {fileLabel &&
              fileLabel !== "[Media]" &&
              fileLabel !== "[Audio]" &&
              !/^\d{1,32}$/.test(fileLabel)
                ? fileLabel
                : ar
                  ? "رسالة صوتية"
                  : "Voice note"}
            </AppText>
          </View>
        </View>
      </View>
    </View>
  )
}

export interface WhatsAppVoiceRecorderBarProps {
  mode: WhatsAppVoiceRecorderMode
  elapsedMs: number
  waveform: readonly number[]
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
  busy: boolean
  locale: AppLocale
  resolvedTheme: ResolvedTheme
  onPause: () => void
  onResume: () => void
  onFinishForPreview: () => void
  onDiscard: () => void
  onSendNow: () => void
  onRetryPermission: () => void
  onOpenSettings?: () => void
}

export function WhatsAppVoiceRecorderBar({
  mode,
  elapsedMs,
  waveform,
  clip,
  errorReason,
  busy,
  locale,
  resolvedTheme,
  onPause,
  onResume,
  onFinishForPreview,
  onDiscard,
  onSendNow,
  onRetryPermission,
  onOpenSettings,
}: WhatsAppVoiceRecorderBarProps) {
  const palette = getPalette(resolvedTheme)
  const ar = locale === "ar"
  const [pulseAnim] = useState(() => new Animated.Value(1))
  const [previewPlaying, setPreviewPlaying] = useState(false)
  const [previewSec, setPreviewSec] = useState(0)

  const nativePreviewPlayer = useAudioPlayer(
    Platform.OS !== "web" && clip?.uri ? { uri: clip.uri } : null,
    { updateInterval: 150 },
  )
  const nativePreviewStatus = useAudioPlayerStatus(nativePreviewPlayer)

  // Pulsing live recording dot animation
  useEffect(() => {
    if (mode !== "recording") {
      pulseAnim.setValue(1)
      return
    }
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 0.25,
          duration: 500,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 500,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
      ]),
    )
    anim.start()
    return () => anim.stop()
  }, [mode, pulseAnim])

  const previewDurationSec = Math.max(1, Math.round((clip?.durationMs ?? elapsedMs) / 1000))

  // Isolated web preview playback timer for ready clip
  useEffect(() => {
    if (Platform.OS !== "web" || !previewPlaying || mode !== "ready") return
    const id = setInterval(() => {
      setPreviewSec((prev) => {
        if (prev + 0.25 >= previewDurationSec) {
          setPreviewPlaying(false)
          return 0
        }
        return prev + 0.25
      })
    }, 250)
    return () => clearInterval(id)
  }, [mode, previewDurationSec, previewPlaying])

  useEffect(() => {
    if (mode !== "ready") {
      setPreviewPlaying(false)
      setPreviewSec(0)
    }
  }, [mode])

  // Microphone permission denied card
  if (mode === "permission_denied") {
    return (
      <View style={styles.recorderContainer}>
        <StateBanner
          tone="danger"
          message={getWhatsAppVoiceErrorMessage("permission_denied", locale)}
          locale={locale}
          resolvedTheme={resolvedTheme}
        />
        <View style={styles.permActionsRow}>
          <Pressable
            accessibilityRole="button"
            onPress={onRetryPermission}
            style={[
              styles.permActionBtn,
              { backgroundColor: WHATSAPP_BRAND_GREEN_DARK, borderColor: WHATSAPP_BRAND_GREEN_DARK },
            ]}
          >
            <AppText variant="caption" locale={locale} resolvedTheme="dark" style={{ color: "#ffffff", fontWeight: "700" }}>
              {ar ? "إعادة طلب الإذن" : "Retry Permission"}
            </AppText>
          </Pressable>
          {onOpenSettings && Platform.OS !== "web" ? (
            <Pressable
              accessibilityRole="button"
              onPress={onOpenSettings}
              style={[
                styles.permActionBtn,
                { backgroundColor: palette.card, borderColor: palette.borderStrong },
              ]}
            >
              <AppText variant="caption" tone="primary" locale={locale} resolvedTheme={resolvedTheme} style={{ fontWeight: "700" }}>
                {ar ? "إعدادات الجهاز" : "Device Settings"}
              </AppText>
            </Pressable>
          ) : null}
          <Pressable
            accessibilityRole="button"
            onPress={onDiscard}
            style={[
              styles.permActionBtn,
              { backgroundColor: palette.card, borderColor: palette.borderStrong },
            ]}
          >
            <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} style={{ fontWeight: "600" }}>
              {ar ? "إغلاق" : "Dismiss"}
            </AppText>
          </Pressable>
        </View>
      </View>
    )
  }

  // Error fallback card (oversized / invalid format / failure)
  if (mode === "error" && errorReason) {
    return (
      <View style={styles.recorderContainer}>
        <StateBanner
          tone="danger"
          message={getWhatsAppVoiceErrorMessage(errorReason, locale)}
          locale={locale}
          resolvedTheme={resolvedTheme}
        />
        <View style={styles.permActionsRow}>
          <Pressable
            accessibilityRole="button"
            onPress={onDiscard}
            style={[
              styles.permActionBtn,
              { backgroundColor: palette.card, borderColor: palette.borderStrong },
            ]}
          >
            <AppText variant="caption" tone="primary" locale={locale} resolvedTheme={resolvedTheme} style={{ fontWeight: "700" }}>
              {ar ? "العودة للكتابة" : "Back to Composer"}
            </AppText>
          </Pressable>
        </View>
      </View>
    )
  }

  // Asking permission or encoding/preparing container
  if (mode === "asking_permission" || mode === "preparing") {
    return (
      <View
        style={[
          styles.capsuleBar,
          { backgroundColor: palette.card, borderColor: palette.borderStrong },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={ar ? "إلغاء التسجيل" : "Discard recording"}
          disabled={busy}
          onPress={onDiscard}
          style={styles.capsuleIconBtn}
        >
          <AppIcon name="trash-2" size={18} color={palette.textSecondary} />
        </Pressable>
        <AppText
          variant="caption"
          tone="secondary"
          locale={locale}
          resolvedTheme={resolvedTheme}
          style={{ flex: 1, textAlign: "center", fontWeight: "600" }}
        >
          {mode === "asking_permission"
            ? ar
              ? "بانتظار إذن الميكروفون..."
              : "Waiting for microphone permission..."
            : ar
              ? "جارٍ تجهيز الصوت..."
              : "Preparing audio..."}
        </AppText>
      </View>
    )
  }

  // Ready clip preview mode (play before sending, discard, or send)
  if (mode === "ready" && clip) {
    const isPrevPlaying =
      Platform.OS === "web" ? previewPlaying : Boolean(nativePreviewStatus.playing)
    const activeSec =
      Platform.OS === "web" ? previewSec : nativePreviewStatus.currentTime || 0
    const previewBars =
      clip.waveformSnapshot.length > 0
        ? clip.waveformSnapshot.slice(-24)
        : buildDeterministicPlaybackBars(clip.bytes.byteLength, 24)
    const progressRatio = previewDurationSec > 0 ? Math.min(1, activeSec / previewDurationSec) : 0
    const filledBars = Math.round(progressRatio * previewBars.length)

    const togglePreview = async () => {
      if (Platform.OS === "web") {
        setPreviewPlaying((p) => !p)
        return
      }
      if (nativePreviewStatus.playing) {
        nativePreviewPlayer.pause()
      } else {
        if (
          nativePreviewStatus.duration > 0 &&
          nativePreviewStatus.currentTime >= nativePreviewStatus.duration - 0.2
        ) {
          await nativePreviewPlayer.seekTo(0)
        }
        nativePreviewPlayer.play()
      }
    }

    return (
      <View style={styles.recorderContainer}>
        <View
          style={[
            styles.capsuleBar,
            { backgroundColor: palette.card, borderColor: WHATSAPP_BRAND_GREEN },
          ]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={ar ? "حذف التسجيل قبل الإرسال" : "Discard recording"}
            disabled={busy}
            onPress={onDiscard}
            style={styles.capsuleIconBtn}
          >
            <AppIcon name="trash-2" size={18} color={palette.danger} />
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              isPrevPlaying
                ? ar
                  ? "إيقاف المعاينة"
                  : "Pause preview"
                : ar
                  ? "معاينة التسجيل"
                  : "Play preview"
            }
            onPress={() => void togglePreview()}
            style={[styles.previewPlayBtn, { backgroundColor: palette.accent }]}
          >
            <AppIcon name={isPrevPlaying ? "pause" : "play"} size={14} color="#ffffff" />
          </Pressable>

          <View style={styles.liveWaveRow}>
            {previewBars.map((amp, i) => (
              <View
                key={i}
                style={[
                  styles.waveBar,
                  {
                    height: Math.max(5, Math.round(amp * 24)),
                    backgroundColor:
                      i < filledBars
                        ? WHATSAPP_BRAND_GREEN
                        : resolvedTheme === "dark"
                          ? "rgba(255,255,255,0.28)"
                          : "rgba(13,12,11,0.22)",
                  },
                ]}
              />
            ))}
          </View>

          <AppText
            variant="caption"
            tone="primary"
            locale="en"
            resolvedTheme={resolvedTheme}
            latinDigits
            style={styles.timerText}
          >
            {formatVoiceTimer(isPrevPlaying ? activeSec : previewDurationSec)}
          </AppText>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={ar ? "إرسال التسجيل الصوتي" : "Send voice recording"}
            disabled={busy}
            onPress={onSendNow}
            style={[
              styles.capsuleSendBtn,
              { backgroundColor: WHATSAPP_BRAND_GREEN_DARK, opacity: busy ? 0.6 : 1 },
            ]}
          >
            <AppIcon name="send" size={16} color="#ffffff" />
          </Pressable>
        </View>
      </View>
    )
  }

  // Active Recording / Paused / Interrupted live waveform capsule
  const isPausedOrInterrupted = mode === "paused" || mode === "interrupted"
  const elapsedSec = Math.floor(elapsedMs / 1000)
  const paddedBars = Array.from({ length: WHATSAPP_VOICE_WAVEFORM_BAR_COUNT }, (_, idx) => {
    const offset = waveform.length - WHATSAPP_VOICE_WAVEFORM_BAR_COUNT + idx
    return offset >= 0 ? waveform[offset] ?? 0.16 : 0.14
  })

  return (
    <View style={styles.recorderContainer}>
      {mode === "interrupted" ? (
        <StateBanner
          tone="warning"
          message={getWhatsAppVoiceErrorMessage("interrupted", locale)}
          locale={locale}
          resolvedTheme={resolvedTheme}
        />
      ) : null}

      <View
        style={[
          styles.capsuleBar,
          {
            backgroundColor: palette.card,
            borderColor: mode === "recording" ? "#ce0037" : palette.borderStrong,
          },
        ]}
      >
        {/* Discard before sending */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={ar ? "حذف التسجيل" : "Discard recording"}
          disabled={busy}
          onPress={onDiscard}
          style={styles.capsuleIconBtn}
        >
          <AppIcon name="trash-2" size={18} color={palette.textSecondary} />
        </Pressable>

        {/* Live pulsing dot + Latin timer */}
        <View style={styles.timerGroup}>
          <Animated.View
            style={[
              styles.recDot,
              {
                backgroundColor: isPausedOrInterrupted ? palette.textTertiary : "#ce0037",
                opacity: mode === "recording" ? pulseAnim : 1,
              },
            ]}
          />
          <AppText
            variant="caption"
            tone="primary"
            locale="en"
            resolvedTheme={resolvedTheme}
            latinDigits
            style={styles.timerText}
          >
            {formatVoiceTimer(elapsedSec)}
          </AppText>
        </View>

        {/* Live animated waveform bars */}
        <View style={styles.liveWaveRow} accessibilityElementsHidden>
          {paddedBars.map((amp, i) => (
            <View
              key={i}
              style={[
                styles.waveBar,
                {
                  height: Math.max(4, Math.round(amp * 24)),
                  backgroundColor:
                    mode === "recording"
                      ? WHATSAPP_BRAND_GREEN
                      : resolvedTheme === "dark"
                        ? "#8a969b"
                        : "#647075",
                },
              ]}
            />
          ))}
        </View>

        {/* Finish & Preview when paused/interrupted */}
        {isPausedOrInterrupted ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={ar ? "إنهاء ومعاينة" : "Finish and preview"}
            disabled={busy}
            onPress={onFinishForPreview}
            style={styles.capsuleIconBtn}
          >
            <AppIcon name="square" size={15} color={palette.textPrimary} />
          </Pressable>
        ) : null}

        {/* Pause / Resume toggle */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            isPausedOrInterrupted
              ? ar
                ? "استكمال التسجيل"
                : "Resume recording"
              : ar
                ? "إيقاف مؤقت"
                : "Pause recording"
          }
          disabled={busy}
          onPress={isPausedOrInterrupted ? onResume : onPause}
          style={styles.capsuleIconBtn}
        >
          <AppIcon
            name={isPausedOrInterrupted ? "mic" : "pause"}
            size={17}
            color="#ce0037"
          />
        </Pressable>

        {/* Send voice recording directly */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={ar ? "إرسال التسجيل" : "Send voice recording"}
          disabled={busy}
          onPress={onSendNow}
          style={[
            styles.capsuleSendBtn,
            { backgroundColor: WHATSAPP_BRAND_GREEN_DARK, opacity: busy ? 0.6 : 1 },
          ]}
        >
          <AppIcon name="send" size={16} color="#ffffff" />
        </Pressable>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  playerWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minWidth: 210,
    paddingVertical: 2,
  },
  playBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  playerTrackCol: {
    flex: 1,
    gap: 4,
  },
  barsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    height: 26,
    gap: 2,
  },
  waveBar: {
    width: 2.5,
    borderRadius: 2,
  },
  playerMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  voiceBadgeInline: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
  },
  expiredRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  recorderContainer: {
    gap: 8,
  },
  capsuleBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 48,
    borderRadius: 24,
    borderWidth: 1.25,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  capsuleIconBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  previewPlayBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  timerGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    minWidth: 44,
  },
  recDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  timerText: {
    fontSize: 13,
    fontWeight: "700",
  },
  liveWaveRow: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    height: 28,
    paddingHorizontal: 2,
    overflow: "hidden",
  },
  capsuleSendBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  permActionsRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
  },
  permActionBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
})
