/**
 * MOB-006 — Face ID / Touch ID / Android BiometricPrompt Bottom Sheet.
 *
 * Matches the official NileLink Figma `Face ID prompt (sheet)` across EN/AR and Light/Dark:
 * - Enrollment mode (shown right after verification): Enable biometric session unlock OR
 *   Skip permanently for this account (never prompts repeatedly after skip).
 * - Unlock mode: Resume protected session via OS biometric prompt + server refresh/verify,
 *   with one-tap fallback to password on cancel, failure, or revoked server session.
 */

import React from "react"
import { Platform, StyleSheet, View } from "react-native"
import {
  AppButton,
  AppCard,
  AppText,
  BottomSheet,
  StateBanner,
  StatusBadge,
} from "../ui"
import { isRtlLocale, TRANSLATIONS, type AppLocale } from "../../i18n/translations"
import type { BiometricHardwareType } from "../../auth/biometricUnlockCore"
import { getPalette, RADIUS, SPACING, type ResolvedTheme } from "../../theme/tokens"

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

function BiometricEmblem({
  hardwareType,
  resolvedTheme,
}: {
  hardwareType: BiometricHardwareType
  resolvedTheme: ResolvedTheme
}) {
  const palette = getPalette(resolvedTheme)
  const isFace = hardwareType === "face_id"

  return (
    <View
      accessible={false}
      style={[
        styles.emblemOuter,
        {
          backgroundColor: palette.accentSoft,
          borderColor: palette.accent,
        },
      ]}
    >
      {/* Minimal geometric Face ID / Biometric frame drawn with NileLink accent strokes */}
      <View style={styles.reticleBox}>
        <View style={[styles.corner, styles.cornerTL, { borderColor: palette.accent }]} />
        <View style={[styles.corner, styles.cornerTR, { borderColor: palette.accent }]} />
        <View style={[styles.corner, styles.cornerBL, { borderColor: palette.accent }]} />
        <View style={[styles.corner, styles.cornerBR, { borderColor: palette.accent }]} />
        {isFace ? (
          <View style={styles.faceGlyph}>
            <View style={styles.eyesRow}>
              <View style={[styles.eyeDot, { backgroundColor: palette.accent }]} />
              <View style={[styles.eyeDot, { backgroundColor: palette.accent }]} />
            </View>
            <View style={[styles.noseLine, { backgroundColor: palette.accent }]} />
            <View style={[styles.smileArc, { borderColor: palette.accent }]} />
          </View>
        ) : (
          <View style={styles.fingerRings}>
            <View style={[styles.ringOuter, { borderColor: palette.accent }]} />
            <View style={[styles.ringInner, { borderColor: palette.accent }]} />
          </View>
        )}
      </View>
    </View>
  )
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
  onPreviewSimulateFail,
  onPreviewSimulateRevoked,
}: BiometricPromptSheetProps) {
  const palette = getPalette(resolvedTheme)
  const t = TRANSLATIONS[locale]
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"

  const hardwareLabel =
    hardwareType === "face_id"
      ? t.biometricHardwareFaceId
      : hardwareType === "touch_id"
        ? t.biometricHardwareTouchId
        : t.biometricHardwareAndroid

  const sheetTitle =
    mode === "enroll" ? t.biometricSheetEnrollTitle : t.biometricSheetUnlockTitle
  const sheetSubtitle =
    mode === "enroll" ? t.biometricSheetEnrollSubtitle : t.biometricSheetUnlockSubtitle
  const primaryLabel =
    busy
      ? t.biometricBusyBtn
      : mode === "enroll"
        ? `${t.biometricEnableBtnPrefix} ${hardwareLabel}`
        : `${t.biometricUnlockBtnPrefix} ${hardwareLabel}`
  const secondaryLabel =
    mode === "enroll" ? t.biometricSkipBtn : t.biometricUsePasswordBtn

  return (
    <BottomSheet
      visible={visible}
      title={sheetTitle}
      subtitle={sheetSubtitle}
      locale={locale}
      resolvedTheme={resolvedTheme}
      onClose={onClose}
      footer={
        <View style={styles.footerActions}>
          <AppButton
            label={primaryLabel}
            variant="primary"
            loading={busy}
            trailingGlyph="forward"
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={onConfirmBiometric}
          />
          <AppButton
            label={secondaryLabel}
            variant="outline"
            disabled={busy}
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={onSkipOrPasswordFallback}
          />
        </View>
      }
    >
      {/* Visual Biometric Emblem & Bound Account Pill */}
      <View style={styles.heroCenter}>
        <BiometricEmblem hardwareType={hardwareType} resolvedTheme={resolvedTheme} />
        <StatusBadge
          label={`${hardwareLabel} · ${maskedEmail}`}
          tone="accent"
          locale={locale}
          resolvedTheme={resolvedTheme}
        />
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
          tone="info"
          message={infoMessage}
          locale={locale}
          resolvedTheme={resolvedTheme}
        />
      ) : null}

      {/* Security Guarantees Summary */}
      <AppCard resolvedTheme={resolvedTheme} variant="subtle">
        <View style={styles.guaranteeList}>
          {[t.biometricRuleNoStorage, t.biometricRuleServerVerify, t.biometricRuleLogoutUnlink].map(
            (rule) => (
              <View key={rule} style={[styles.ruleRow, { flexDirection: rowDirection }]}>
                <View style={[styles.ruleDot, { backgroundColor: palette.accent }]} />
                <View style={styles.flexOne}>
                  <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                    {rule}
                  </AppText>
                </View>
              </View>
            ),
          )}
        </View>
      </AppCard>

      {/* Isolated Browser Preview Edge-Case Simulator (Never Shown on Native Builds) */}
      {Platform.OS === "web" && (onPreviewSimulateFail || onPreviewSimulateRevoked) ? (
        <AppCard resolvedTheme={resolvedTheme}>
          <AppText variant="label" tone="accent" locale={locale} resolvedTheme={resolvedTheme}>
            {t.biometricPreviewControlsTitle}
          </AppText>
          <View style={[styles.pairRow, { flexDirection: rowDirection }]}>
            {onPreviewSimulateFail ? (
              <AppButton
                label={t.biometricPreviewTestFailBtn}
                variant="outline"
                fullWidth={false}
                locale={locale}
                resolvedTheme={resolvedTheme}
                onPress={onPreviewSimulateFail}
                style={styles.flexOne}
              />
            ) : null}
            {onPreviewSimulateRevoked ? (
              <AppButton
                label={t.biometricPreviewTestRevokedBtn}
                variant="danger"
                fullWidth={false}
                locale={locale}
                resolvedTheme={resolvedTheme}
                onPress={onPreviewSimulateRevoked}
                style={styles.flexOne}
              />
            ) : null}
          </View>
        </AppCard>
      ) : null}
    </BottomSheet>
  )
}

const styles = StyleSheet.create({
  heroCenter: {
    alignItems: "center",
    gap: SPACING.md,
    paddingTop: SPACING.xs,
  },
  emblemOuter: {
    width: 84,
    height: 84,
    borderRadius: 24,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  reticleBox: {
    width: 48,
    height: 48,
    position: "relative",
    alignItems: "center",
    justifyContent: "center",
  },
  corner: {
    position: "absolute",
    width: 11,
    height: 11,
    borderWidth: 2.5,
  },
  cornerTL: {
    top: 0,
    left: 0,
    borderRightWidth: 0,
    borderBottomWidth: 0,
    borderTopLeftRadius: 4,
  },
  cornerTR: {
    top: 0,
    right: 0,
    borderLeftWidth: 0,
    borderBottomWidth: 0,
    borderTopRightRadius: 4,
  },
  cornerBL: {
    bottom: 0,
    left: 0,
    borderRightWidth: 0,
    borderTopWidth: 0,
    borderBottomLeftRadius: 4,
  },
  cornerBR: {
    bottom: 0,
    right: 0,
    borderLeftWidth: 0,
    borderTopWidth: 0,
    borderBottomRightRadius: 4,
  },
  faceGlyph: {
    alignItems: "center",
    gap: 4,
  },
  eyesRow: {
    flexDirection: "row",
    gap: 12,
  },
  eyeDot: {
    width: 4,
    height: 7,
    borderRadius: 2,
  },
  noseLine: {
    width: 2.5,
    height: 7,
    borderRadius: 1.5,
  },
  smileArc: {
    width: 16,
    height: 8,
    borderBottomWidth: 2.5,
    borderLeftWidth: 2,
    borderRightWidth: 2,
    borderBottomLeftRadius: 10,
    borderBottomRightRadius: 10,
    borderTopWidth: 0,
  },
  fingerRings: {
    width: 28,
    height: 28,
    alignItems: "center",
    justifyContent: "center",
  },
  ringOuter: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2.2,
    position: "absolute",
  },
  ringInner: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 2.2,
  },
  guaranteeList: {
    gap: SPACING.sm,
  },
  ruleRow: {
    alignItems: "center",
    gap: SPACING.sm,
  },
  ruleDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  flexOne: {
    flex: 1,
  },
  pairRow: {
    gap: SPACING.sm,
  },
  footerActions: {
    gap: SPACING.sm,
  },
})
