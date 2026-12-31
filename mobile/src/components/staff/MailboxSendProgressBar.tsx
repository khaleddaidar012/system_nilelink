/**
 * MOB-055 — Animated Email Send Progress Tracker Bar.
 *
 * Mirrors website `v1.0` (`components/admin/mailbox/MailProgress.tsx`) in a crisp mobile-native
 * floating overlay:
 * - Displays the 4 canonical pipeline icons: Mail (Submission) -> Server (Agent) -> Cloud (SMTP) -> Inbox (Recipient).
 * - Smooth animated slide-in + pulsing active connector/icon while sending (`in_flight`).
 * - Recipient icon NEVER turns green based on SMTP acceptance (stays neutral gray / unconfirmed).
 * - Clearly distinguishes Clean SMTP Acceptance, Partial Delivery (red AlertCircle on Recipient),
 *   Sent Copy Failed (amber warning), Uncertain Outcome (amber check-Sent warning), and SMTP/Busy errors.
 * - Stays visible until explicitly dismissed (`X`), tapped outside, `Escape` on Web, or replaced
 *   by a new send — NEVER auto-dismisses on a timer!
 */

import React, { useEffect, useMemo, useRef } from "react"
import {
  Animated,
  Easing,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from "react-native"
import { AppIcon } from "../ui/AppIcon"
import { AppText } from "../ui/AppText"
import { isRtlLocale, type AppLocale } from "../../i18n/translations"
import {
  getMailboxSendStageCopy,
  getMailboxSendStepVisualStates,
  type MailboxSendProgressStage,
  type MailboxSendStepVisualTone,
} from "../../staff/mailboxSendProgressCore"
import {
  getPalette,
  LAYOUT,
  RADIUS,
  type ResolvedTheme,
} from "../../theme/tokens"

export interface MailboxSendProgressBarProps {
  stage: MailboxSendProgressStage | null
  locale: AppLocale
  resolvedTheme: ResolvedTheme
  onDismiss: () => void
}

export function MailboxSendProgressBar({
  stage,
  locale,
  resolvedTheme,
  onDismiss,
}: MailboxSendProgressBarProps) {
  const palette = getPalette(resolvedTheme)
  const ar = locale === "ar"
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"
  const textAlign = rtl ? "right" : "left"

  const entranceAnim = useRef(new Animated.Value(0)).current
  const pulseAnim = useRef(new Animated.Value(1)).current

  // Smooth entrance animation whenever a new generation starts
  useEffect(() => {
    if (!stage) return
    entranceAnim.setValue(0)
    Animated.timing(entranceAnim, {
      toValue: 1,
      duration: 220,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== "web",
    }).start()
  }, [entranceAnim, stage?.generation])

  // Continuous gentle pulse ONLY while `in_flight`
  useEffect(() => {
    if (!stage || stage.kind !== "in_flight") {
      pulseAnim.setValue(1)
      return
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 0.42,
          duration: 620,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: Platform.OS !== "web",
        }),
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 620,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: Platform.OS !== "web",
        }),
      ]),
    )
    loop.start()
    return () => loop.stop()
  }, [pulseAnim, stage?.kind])

  // Web Escape-key dismissal matching `MailProgress.tsx`
  useEffect(() => {
    if (!stage || Platform.OS !== "web") return
    if (typeof globalThis === "undefined" || !("addEventListener" in globalThis)) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation()
        onDismiss()
      }
    }
    const win = globalThis as unknown as {
      addEventListener: (name: string, fn: (e: KeyboardEvent) => void, capture?: boolean) => void
      removeEventListener: (name: string, fn: (e: KeyboardEvent) => void, capture?: boolean) => void
    }
    win.addEventListener("keydown", onKeyDown, true)
    return () => win.removeEventListener("keydown", onKeyDown, true)
  }, [onDismiss, stage])

  const steps = useMemo(
    () => (stage ? getMailboxSendStepVisualStates(stage) : []),
    [stage],
  )
  const copy = useMemo(
    () => (stage ? getMailboxSendStageCopy(stage, locale) : null),
    [locale, stage],
  )

  if (!stage || !copy) return null

  const greenColor = resolvedTheme === "dark" ? "#34d399" : "#15803d"
  const greenBg = resolvedTheme === "dark" ? "rgba(52, 211, 153, 0.16)" : "#ecfdf5"
  const redColor = palette.danger
  const redBg = palette.dangerSoft
  const amberColor = palette.warning
  const amberBg = palette.warningSoft
  const pendingColor = palette.accent
  const pendingBg = palette.accentSoft
  const neutralColor = palette.textTertiary
  const neutralBg = palette.surface

  const resolveNodeColors = (tone: MailboxSendStepVisualTone) => {
    switch (tone) {
      case "confirmed":
        return { fg: greenColor, bg: greenBg, border: greenColor }
      case "failed":
        return { fg: redColor, bg: redBg, border: redColor }
      case "warning":
        return { fg: amberColor, bg: amberBg, border: amberColor }
      case "pending":
        return { fg: pendingColor, bg: pendingBg, border: pendingColor }
      case "neutral":
      default:
        return { fg: neutralColor, bg: neutralBg, border: palette.borderStrong }
    }
  }

  const cardBorderColor =
    stage.statusTone === "danger"
      ? redColor
      : stage.statusTone === "warning"
        ? amberColor
        : stage.statusTone === "positive"
          ? greenColor
          : palette.accent

  const titleColor =
    stage.statusTone === "danger"
      ? redColor
      : stage.statusTone === "warning"
        ? amberColor
        : stage.statusTone === "positive"
          ? greenColor
          : palette.textPrimary

  const translateY = entranceAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [-14, 0],
  })

  return (
    <View style={styles.overlayRoot} pointerEvents="box-none">
      {/* Outside-tap dismiss backdrop (MOB-055: stays open until X, outside tap, or new send) */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={ar ? "إغلاق شريط متابعة الإرسال" : "Dismiss send progress"}
        onPress={onDismiss}
        style={styles.outsideDismissLayer}
      />

      <Animated.View
        style={[
          styles.cardWrap,
          {
            opacity: entranceAnim,
            transform: [{ translateY }],
          },
        ]}
      >
        <Pressable
          // Stop tap-through inside card so tapping card itself never dismisses it
          onPress={(e) => e.stopPropagation()}
          style={[
            styles.card,
            {
              backgroundColor: palette.card,
              borderColor: cardBorderColor,
            },
          ]}
        >
          {/* Header: Status Title + Dismiss (X) */}
          <View style={[styles.headerRow, { flexDirection: rowDirection }]}>
            <AppText
              variant="bodyStrong"
              locale={locale}
              resolvedTheme={resolvedTheme}
              align={textAlign}
              style={{ flex: 1, color: titleColor, fontSize: 13 }}
            >
              {copy.title}
            </AppText>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={ar ? "إغلاق" : "Dismiss"}
              onPress={onDismiss}
              hitSlop={8}
              style={[
                styles.closeBtn,
                { backgroundColor: palette.surface, borderColor: palette.borderStrong },
              ]}
            >
              <AppIcon name="x" size={14} color={palette.textSecondary} />
            </Pressable>
          </View>

          {/* 4-Step Animated Pipeline Track (Always LTR: Mail -> Server -> Cloud -> Inbox) */}
          <View style={styles.trackRow}>
            {steps.map((item) => {
              const colors = resolveNodeColors(item.tone)
              const iconName = item.showAlertGlyph ? "alert-circle" : item.step.icon
              const isPulsing = item.tone === "pending"
              const connectorColor =
                item.connectorTone === "confirmed"
                  ? greenColor
                  : item.connectorTone === "pending"
                    ? pendingColor
                    : palette.borderStrong

              const shortLabel =
                item.step.key === "submission"
                  ? ar
                    ? "الإرسال"
                    : "Send"
                  : item.step.key === "agent"
                    ? ar
                      ? "الوسيط"
                      : "Agent"
                    : item.step.key === "smtp"
                      ? ar
                        ? "SMTP"
                        : "SMTP"
                      : ar
                        ? "المستلم"
                        : "Recipient"

              return (
                <React.Fragment key={item.step.key}>
                  {item.step.index > 0 ? (
                    <Animated.View
                      style={[
                        styles.connector,
                        {
                          backgroundColor: connectorColor,
                          opacity: item.connectorTone === "pending" ? pulseAnim : 1,
                        },
                      ]}
                    />
                  ) : null}

                  <View style={styles.nodeCol}>
                    <Animated.View
                      style={[
                        styles.nodeCircle,
                        {
                          backgroundColor: colors.bg,
                          borderColor: colors.border,
                          opacity: isPulsing ? pulseAnim : 1,
                        },
                      ]}
                    >
                      <AppIcon name={iconName} size={17} color={colors.fg} />
                    </Animated.View>
                    <AppText
                      variant="caption"
                      locale={locale}
                      resolvedTheme={resolvedTheme}
                      numberOfLines={1}
                      style={{
                        fontSize: 10,
                        fontWeight: item.tone === "neutral" ? "500" : "700",
                        color: item.tone === "neutral" ? palette.textTertiary : colors.fg,
                      }}
                    >
                      {shortLabel}
                    </AppText>
                  </View>
                </React.Fragment>
              )
            })}
          </View>

          {/* Honest Detail Line (explicitly clarifies recipient inbox delivery is unconfirmed!) */}
          <AppText
            variant="caption"
            tone="secondary"
            locale={locale}
            resolvedTheme={resolvedTheme}
            align={textAlign}
            style={{ lineHeight: 17 }}
          >
            {copy.detail}
          </AppText>
        </Pressable>
      </Animated.View>
    </View>
  )
}

const styles = StyleSheet.create({
  overlayRoot: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 60,
    elevation: 24,
  },
  outsideDismissLayer: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: "rgba(15, 23, 42, 0.14)",
  },
  cardWrap: {
    position: "absolute",
    top: 58,
    left: LAYOUT.screenPadding,
    right: LAYOUT.screenPadding,
  },
  card: {
    borderRadius: RADIUS.lg,
    borderWidth: 1.5,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 10,
    shadowColor: "#000000",
    shadowOpacity: 0.18,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 10,
  },
  headerRow: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  closeBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  trackRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    paddingHorizontal: 4,
    paddingVertical: 2,
  },
  nodeCol: {
    alignItems: "center",
    gap: 4,
    minWidth: 52,
  },
  nodeCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  connector: {
    flex: 1,
    height: 2.5,
    borderRadius: 2,
    marginTop: 17,
    marginHorizontal: 2,
  },
})
