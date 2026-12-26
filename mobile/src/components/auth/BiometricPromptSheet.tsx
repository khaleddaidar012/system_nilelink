/**
 * MOB-006 — Face ID / Touch ID / Android BiometricPrompt Bottom Sheet
 * (100% Pixel-Faithful to Figma `4:54787` `Face ID prompt (sheet)`).
 *
 * Exact Figma structure:
 * - Scrim `#08080880` over underlying screen
 * - Bottom sheet (`rounded-t-[24px]`, `bg-card`, `pt: 12, px: 20, pb: 20, gap: 16`)
 * - Centered `40x5` handle bar (`bg-muted`)
 * - Centered `72x72` `accent-soft` `rounded-[12px]` Icon tile with Lucide `scan-face`
 * - 24px Title (`تفعيل التعرّف على الوجه؟` / `Enable Face ID?`)
 * - 14px centered description (`ادخل أسرع المرة الجاية. تقدر تقفله في أي وقت من إعدادات الأمان.`)
 * - Primary CTA (`تفعيل` / `Enable` with `scan-face` icon) + Ghost CTA (`ليس الآن` / `Not now`)
 * - Preserves all MOB-006 security guarantees (OS biometric prompt + server refresh/verify,
 *   permanent per-account skip, password fallback on cancel/failure/revocation).
 */

import React from "react"
import { Modal, Pressable, StyleSheet, View } from "react-native"
import { SafeAreaView } from "react-native-safe-area-context"
import { FigmaActionButton } from "../navigation/StickyActionBar"
import { AppIcon } from "../ui/AppIcon"
import { AppText } from "../ui/AppText"
import { StateBanner } from "../ui/StateBanner"
import { TRANSLATIONS, type AppLocale } from "../../i18n/translations"
import type { BiometricHardwareType } from "../../auth/biometricUnlockCore"
import { getPalette, RADIUS, type ResolvedTheme } from "../../theme/tokens"

export interface BiometricPromptSheetProps {
  visible: boolean
  mode: "enroll" | "unlock"
  hardwareType: BiometricHardwareType
  maskedEmail: string
  busy?: boolean
  errorMessage?: string | null
  infoMessage?: string | null
  locale: AppLocale
  resolvedTheme: ResolvedTheme
  onConfirmBiometric: () => void
  onSkipOrPasswordFallback: () => void
  onClose: () => void
  onPreviewSimulateFail?: () => void
  onPreviewSimulateRevoked?: () => void
}

export function BiometricPromptSheet({
  visible,
  mode,
  hardwareType,
  maskedEmail,
  busy = false,
  errorMessage = null,
  infoMessage = null,
  locale,
  resolvedTheme,
  onConfirmBiometric,
  onSkipOrPasswordFallback,
  onClose,
}: BiometricPromptSheetProps) {
  const palette = getPalette(resolvedTheme)
  const t = TRANSLATIONS[locale]

  const isFace = hardwareType === "face_id"
  const hardwareLabel =
    hardwareType === "face_id"
      ? t.biometricHardwareFaceId
      : hardwareType === "touch_id"
        ? t.biometricHardwareTouchId
        : t.biometricHardwareAndroid

  const sheetTitle =
    mode === "enroll"
      ? locale === "ar"
        ? isFace
          ? "تفعيل التعرّف على الوجه؟"
          : `تفعيل ${hardwareLabel}؟`
        : isFace
          ? "Enable Face ID?"
          : `Enable ${hardwareLabel}?`
      : locale === "ar"
        ? isFace
          ? "الدخول بالتعرّف على الوجه"
          : `الدخول بـ ${hardwareLabel}`
        : isFace
          ? "Sign in with Face ID"
          : `Sign in with ${hardwareLabel}`

  const sheetSubtitle =
    mode === "enroll"
      ? locale === "ar"
        ? "ادخل أسرع المرة الجاية. تقدر تقفله في أي وقت من إعدادات الأمان."
        : "Sign in faster next time. You can turn it off anytime in security settings."
      : locale === "ar"
        ? `استئناف جلستك المحمية لحساب ${maskedEmail} عبر التحقق الحيوي للجهاز.`
        : `Resume your protected session for ${maskedEmail} using device biometrics.`

  const primaryLabel = busy
    ? t.biometricBusyBtn
    : mode === "enroll"
      ? locale === "ar"
        ? "تفعيل"
        : "Enable"
      : locale === "ar"
        ? "متابعة"
        : "Continue"

  const secondaryLabel =
    mode === "enroll"
      ? locale === "ar"
        ? "ليس الآن"
        : "Not now"
      : locale === "ar"
        ? "استخدام كلمة المرور"
        : "Use password"

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={styles.modalRoot}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={locale === "ar" ? "إغلاق" : "Close"}
          onPress={onClose}
          style={styles.scrim}
        />

        <SafeAreaView
          edges={["bottom", "left", "right"]}
          style={[styles.sheet, { backgroundColor: palette.card }]}
        >
          {/* Handle bar */}
          <View style={styles.handleWrap}>
            <View style={[styles.handle, { backgroundColor: palette.muted }]} />
          </View>

          {/* Centered Icon Tile + Title + Subtitle */}
          <View style={styles.heroCenter}>
            <View style={[styles.iconTile, { backgroundColor: palette.accentSoft }]}>
              <AppIcon
                name={isFace ? "scan-face" : "shield-check"}
                size={24}
                color={palette.accent}
              />
            </View>

            <AppText
              variant="h1"
              tone="primary"
              locale={locale}
              resolvedTheme={resolvedTheme}
              align="center"
              style={styles.title}
            >
              {sheetTitle}
            </AppText>

            <AppText
              variant="body"
              tone="secondary"
              locale={locale}
              resolvedTheme={resolvedTheme}
              align="center"
              style={styles.subtitle}
            >
              {sheetSubtitle}
            </AppText>
          </View>

          {errorMessage ? (
            <StateBanner
              tone="danger"
              message={errorMessage}
              locale={locale}
              resolvedTheme={resolvedTheme}
            />
          ) : null}

          {infoMessage ? (
            <StateBanner
              tone="positive"
              message={infoMessage}
              locale={locale}
              resolvedTheme={resolvedTheme}
            />
          ) : null}

          {/* Primary + Ghost Actions */}
          <View style={styles.actions}>
            <FigmaActionButton
              label={primaryLabel}
              variant="primary"
              icon={isFace ? "scan-face" : "shield-check"}
              loading={busy}
              locale={locale}
              resolvedTheme={resolvedTheme}
              onPress={onConfirmBiometric}
            />
            <FigmaActionButton
              label={secondaryLabel}
              variant="ghost"
              disabled={busy}
              locale={locale}
              resolvedTheme={resolvedTheme}
              onPress={onSkipOrPasswordFallback}
            />
          </View>
        </SafeAreaView>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  modalRoot: {
    flex: 1,
    justifyContent: "flex-end",
  },
  scrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(8, 8, 8, 0.50)",
  },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 12,
    paddingHorizontal: 20,
    paddingBottom: 14,
    gap: 16,
  },
  handleWrap: {
    alignItems: "center",
  },
  handle: {
    width: 40,
    height: 5,
    borderRadius: RADIUS.pill,
  },
  heroCenter: {
    alignItems: "center",
    gap: 10,
    paddingTop: 2,
  },
  iconTile: {
    width: 72,
    height: 72,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    fontSize: 24,
    lineHeight: 34,
    fontWeight: "600",
  },
  subtitle: {
    maxWidth: 320,
    fontSize: 14,
    lineHeight: 22,
  },
  actions: {
    gap: 8,
  },
})
