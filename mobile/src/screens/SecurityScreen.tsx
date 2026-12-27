/**
 * MOB-028 — Account Security & Change Password Screen
 * (Matched to Official Figma `Security` `4:66242`, `4:66342`, `4:66442`, `4:66542`).
 *
 * Guarantees:
 * - Requires `currentPassword` per `POST /api/auth/change-password` contract and validates
 *   password complexity (8+ chars, upper, lower, digit) before sending.
 * - Never logs or caches passwords; clears inputs immediately on successful update.
 * - Surfaces live independent Email & WhatsApp verification summary and navigates directly
 *   to `CommunicationChannelsScreen` (`portal_communication_channels`) + Biometric controls.
 */

import React, { useCallback, useEffect, useMemo, useState } from "react"
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native"
import { FigmaBackHeader } from "../components/navigation/GuestHeader"
import { FigmaActionButton } from "../components/navigation/StickyActionBar"
import { StateBanner, StatusBadge } from "../components/ui"
import { AppIcon } from "../components/ui/AppIcon"
import { AppText } from "../components/ui/AppText"
import {
  createIsolatedWebPreviewChannels,
  validateChangePasswordDraft,
  type SecurityChannelStatus,
} from "../portal/securityChannelsCore"
import { isRtlLocale, type AppLocale } from "../i18n/translations"
import type { NileLinkMobileApiClient } from "../services/apiClient"
import { NileLinkApiError } from "../services/apiContract"
import {
  getPalette,
  LAYOUT,
  RADIUS,
  type ResolvedTheme,
  type ThemeMode,
} from "../theme/tokens"

export interface SecurityScreenProps {
  apiClient: NileLinkMobileApiClient
  biometricEnabled?: boolean
  canEnableBiometrics?: boolean
  locale: AppLocale
  themeMode: ThemeMode
  resolvedTheme: ResolvedTheme
  onChangeLocale: (locale: AppLocale) => void
  onChangeThemeMode: (mode: ThemeMode) => void
  onBack: () => void
  onOpenCommunicationChannels: () => void
  onToggleBiometrics?: () => void
  onSessionExpired?: () => void
}

export function SecurityScreen({
  apiClient,
  biometricEnabled = false,
  canEnableBiometrics = false,
  locale,
  resolvedTheme,
  onChangeLocale,
  onChangeThemeMode,
  onBack,
  onOpenCommunicationChannels,
  onToggleBiometrics,
  onSessionExpired,
}: SecurityScreenProps) {
  const palette = getPalette(resolvedTheme)
  const heroBg = resolvedTheme === "dark" ? "#1e1c1a" : "#161616"
  const heroText = "#f2eee6"
  const heroMuted = "#b8b0a4"
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"
  const textAlign = rtl ? "right" : "left"
  const ar = locale === "ar"

  const [channels, setChannels] = useState<SecurityChannelStatus>(() =>
    createIsolatedWebPreviewChannels(locale),
  )

  const [currentPassword, setCurrentPassword] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [showCurrent, setShowCurrent] = useState(false)
  const [showNew, setShowNew] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const [submittedOnce, setSubmittedOnce] = useState(false)
  const [saving, setSaving] = useState(false)
  const [serverError, setServerError] = useState<string | null>(null)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)

  const loadVerificationStatus = useCallback(async () => {
    if (Platform.OS === "web") {
      setChannels(createIsolatedWebPreviewChannels(locale))
      return
    }
    try {
      const res = await apiClient.getVerificationStatus()
      setChannels({
        email: res.email || "",
        phone: res.phone || "",
        emailVerified: Boolean(res.emailVerified),
        whatsappVerified: Boolean(res.whatsappVerified),
        firstName: res.firstName || "",
        lastName: res.lastName || "",
      })
    } catch (err) {
      if (err instanceof NileLinkApiError && err.code === "session_expired") {
        onSessionExpired?.()
      }
    }
  }, [apiClient, locale, onSessionExpired])

  useEffect(() => {
    void loadVerificationStatus()
  }, [loadVerificationStatus])

  const validation = useMemo(
    () =>
      validateChangePasswordDraft(
        { currentPassword, newPassword, confirmPassword },
        locale,
      ),
    [confirmPassword, currentPassword, locale, newPassword],
  )

  const handleChangePassword = async () => {
    setSubmittedOnce(true)
    setServerError(null)
    setSuccessMsg(null)
    if (!validation.valid) return

    setSaving(true)
    try {
      if (Platform.OS === "web") {
        await new Promise((r) => setTimeout(r, 240))
        if (currentPassword === "wrong") {
          setServerError(
            ar ? "كلمة المرور الحالية غير صحيحة." : "Current password is incorrect.",
          )
          return
        }
        setCurrentPassword("")
        setNewPassword("")
        setConfirmPassword("")
        setSubmittedOnce(false)
        setSuccessMsg(
          ar
            ? "تم تغيير كلمة المرور بنجاح وفق سياسة أمان نايل لينك."
            : "Password changed successfully under NileLink security policy.",
        )
        return
      }

      await apiClient.changePassword({ currentPassword, newPassword })
      setCurrentPassword("")
      setNewPassword("")
      setConfirmPassword("")
      setSubmittedOnce(false)
      setSuccessMsg(
        ar
          ? "تم تحديث كلمة المرور على الخادم بنجاح."
          : "Your password has been updated on the server.",
      )
    } catch (err) {
      if (err instanceof NileLinkApiError && err.code === "session_expired") {
        onSessionExpired?.()
      }
      setServerError(
        err instanceof NileLinkApiError && err.serverMessage
          ? err.serverMessage
          : ar
            ? "تعذر تغيير كلمة المرور. تأكد من صحة كلمة المرور الحالية."
            : "Could not change password. Verify your current password.",
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <View style={[styles.root, { backgroundColor: palette.canvas }]}>
      <FigmaBackHeader
        title={ar ? "الأمان" : "Security"}
        locale={locale}
        resolvedTheme={resolvedTheme}
        onBackPress={onBack}
        trailingIcon={resolvedTheme === "dark" ? "sun" : "moon"}
        trailingLabel={resolvedTheme === "dark" ? "Light theme" : "Dark theme"}
        onTrailingPress={() => onChangeThemeMode(resolvedTheme === "dark" ? "light" : "dark")}
      />

      <View
        style={[
          styles.subToolbar,
          { flexDirection: rowDirection, borderBottomColor: palette.border },
        ]}
      >
        <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} style={styles.flexOne}>
          {ar
            ? "إدارة كلمة المرور وحماية قنوات التواصل لحسابك"
            : "Manage password and verified channels for your account"}
        </AppText>
        <Pressable
          accessibilityRole="button"
          onPress={() => onChangeLocale(ar ? "en" : "ar")}
          style={[
            styles.langPill,
            { backgroundColor: palette.card, borderColor: palette.borderStrong },
          ]}
        >
          <AppText variant="caption" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
            {ar ? "EN" : "ع"}
          </AppText>
        </Pressable>
      </View>

      <ScrollView
        style={styles.root}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {/* Dark Obsidian Security Overview Hero */}
        <View style={[styles.heroCard, { backgroundColor: heroBg }]}>
          <View style={[styles.heroRow, { flexDirection: rowDirection }]}>
            <View style={styles.heroShield}>
              <AppIcon name="shield-check" size={24} color="#df7b4f" />
            </View>
            <View style={styles.flexOne}>
              <AppText variant="h2" locale={locale} resolvedTheme="dark" style={{ color: heroText }}>
                {ar ? "حماية حساب الشركة" : "Account protection"}
              </AppText>
              <AppText variant="caption" locale={locale} resolvedTheme="dark" style={{ color: heroMuted }}>
                {ar
                  ? "تُطبّق نفس سياسات كلمة المرور وتوثيق القنوات المستقل المعمول بها في البوابة."
                  : "Enforces the same password policy and independent channel verification as the web portal."}
              </AppText>
            </View>
          </View>

          <View style={[styles.heroChips, { flexDirection: rowDirection }]}>
            <StatusBadge
              label={
                channels.emailVerified
                  ? ar
                    ? "البريد موثّق ✓"
                    : "Email verified"
                  : ar
                    ? "البريد غير موثّق"
                    : "Email unverified"
              }
              tone={channels.emailVerified ? "positive" : "warning"}
              locale={locale}
              resolvedTheme="dark"
            />
            <StatusBadge
              label={
                channels.whatsappVerified
                  ? ar
                    ? "واتساب موثّق ✓"
                    : "WhatsApp verified"
                  : ar
                    ? "واتساب غير موثّق"
                    : "WhatsApp unverified"
              }
              tone={channels.whatsappVerified ? "positive" : "warning"}
              locale={locale}
              resolvedTheme="dark"
            />
          </View>
        </View>

        {/* Communication Channels Entry Row */}
        <Pressable
          accessibilityRole="button"
          onPress={onOpenCommunicationChannels}
          style={[
            styles.navCard,
            {
              flexDirection: rowDirection,
              backgroundColor: palette.card,
              borderColor: palette.border,
            },
          ]}
        >
          <View style={[styles.iconTile, { backgroundColor: palette.accentSoft }]}>
            <AppIcon name="whatsapp" size={20} color={palette.accent} />
          </View>
          <View style={styles.flexOne}>
            <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
              {ar ? "قنوات التواصل والتوثيق" : "Communication channels"}
            </AppText>
            <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
              {ar
                ? "تحديث وتوثيق البريد الإلكتروني ورقم الواتساب بشكل مستقل"
                : "Manage & verify business email and WhatsApp independently"}
            </AppText>
          </View>
          <AppIcon
            name={rtl ? "chevron-left" : "chevron-right"}
            size={18}
            color={palette.textTertiary}
          />
        </Pressable>

        {/* Biometric Quick Access Row */}
        {onToggleBiometrics ? (
          <Pressable
            accessibilityRole="button"
            disabled={!canEnableBiometrics && !biometricEnabled}
            onPress={onToggleBiometrics}
            style={[
              styles.navCard,
              {
                flexDirection: rowDirection,
                backgroundColor: palette.card,
                borderColor: palette.border,
                opacity: canEnableBiometrics || biometricEnabled ? 1 : 0.65,
              },
            ]}
          >
            <View style={[styles.iconTile, { backgroundColor: palette.infoSoft }]}>
              <AppIcon name="scan-face" size={20} color={palette.info} />
            </View>
            <View style={styles.flexOne}>
              <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                {ar ? "الدخول بالبصمة أو الوجه" : "Biometric sign-in"}
              </AppText>
              <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                {biometricEnabled
                  ? ar
                    ? "مفعّل لهذا الجهاز — اضغط لإلغاء الربط"
                    : "Enabled on this device — tap to disable"
                  : ar
                    ? "تسجيل دخول سريع بعد التحقق من الجلسة النشطة"
                    : "Quick unlock tied strictly to an active server session"}
              </AppText>
            </View>
            <StatusBadge
              label={biometricEnabled ? (ar ? "مفعّل" : "On") : ar ? "غير مفعّل" : "Off"}
              tone={biometricEnabled ? "positive" : "neutral"}
              locale={locale}
              resolvedTheme={resolvedTheme}
            />
          </Pressable>
        ) : null}

        {/* Change Password Form Card */}
        <View
          style={[
            styles.card,
            { backgroundColor: palette.card, borderColor: palette.border },
          ]}
        >
          <View style={[styles.rowBetween, { flexDirection: rowDirection }]}>
            <View style={[styles.inlineRow, { flexDirection: rowDirection }]}>
              <AppIcon name="key" size={18} color={palette.accent} />
              <AppText variant="title" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                {ar ? "تغيير كلمة المرور" : "Change password"}
              </AppText>
            </View>
          </View>

          {serverError ? (
            <StateBanner
              tone="danger"
              message={serverError}
              locale={locale}
              resolvedTheme={resolvedTheme}
            />
          ) : null}

          {successMsg ? (
            <StateBanner
              tone="positive"
              message={successMsg}
              locale={locale}
              resolvedTheme={resolvedTheme}
            />
          ) : null}

          {/* Current Password */}
          <View style={styles.field}>
            <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
              {ar ? "كلمة المرور الحالية" : "Current password"}
            </AppText>
            <View
              style={[
                styles.inputBox,
                {
                  flexDirection: rowDirection,
                  backgroundColor: palette.surface,
                  borderColor:
                    submittedOnce && validation.fieldErrors.currentPassword
                      ? palette.danger
                      : palette.borderStrong,
                },
              ]}
            >
              <TextInput
                value={currentPassword}
                onChangeText={(val) => {
                  setCurrentPassword(val)
                  if (serverError) setServerError(null)
                }}
                secureTextEntry={!showCurrent}
                autoCapitalize="none"
                placeholder={ar ? "أدخل كلمة المرور الحالية" : "Enter current password"}
                placeholderTextColor={palette.textTertiary}
                style={[styles.textInput, { color: palette.textPrimary, textAlign }]}
              />
              <Pressable accessibilityRole="button" onPress={() => setShowCurrent((v) => !v)} hitSlop={8}>
                <AppIcon name={showCurrent ? "eye-off" : "eye"} size={18} color={palette.textTertiary} />
              </Pressable>
            </View>
            {submittedOnce && validation.fieldErrors.currentPassword ? (
              <AppText variant="caption" tone="danger" locale={locale} resolvedTheme={resolvedTheme}>
                {validation.fieldErrors.currentPassword}
              </AppText>
            ) : null}
          </View>

          {/* New Password */}
          <View style={styles.field}>
            <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
              {ar ? "كلمة المرور الجديدة" : "New password"}
            </AppText>
            <View
              style={[
                styles.inputBox,
                {
                  flexDirection: rowDirection,
                  backgroundColor: palette.surface,
                  borderColor:
                    submittedOnce && validation.fieldErrors.newPassword
                      ? palette.danger
                      : palette.borderStrong,
                },
              ]}
            >
              <TextInput
                value={newPassword}
                onChangeText={setNewPassword}
                secureTextEntry={!showNew}
                autoCapitalize="none"
                placeholder={ar ? "8 أحرف على الأقل مع حرف كبير ورقم" : "At least 8 chars with upper & number"}
                placeholderTextColor={palette.textTertiary}
                style={[styles.textInput, { color: palette.textPrimary, textAlign }]}
              />
              <Pressable accessibilityRole="button" onPress={() => setShowNew((v) => !v)} hitSlop={8}>
                <AppIcon name={showNew ? "eye-off" : "eye"} size={18} color={palette.textTertiary} />
              </Pressable>
            </View>
            {submittedOnce && validation.fieldErrors.newPassword ? (
              <AppText variant="caption" tone="danger" locale={locale} resolvedTheme={resolvedTheme}>
                {validation.fieldErrors.newPassword}
              </AppText>
            ) : null}

            {/* Live password complexity checklist */}
            <View style={styles.ruleList}>
              {[
                { ok: validation.checks.minLength, ar: "8 أحرف على الأقل", en: "At least 8 characters" },
                { ok: validation.checks.hasUpper, ar: "حرف إنجليزي كبير (A-Z)", en: "Uppercase letter (A-Z)" },
                { ok: validation.checks.hasLower, ar: "حرف إنجليزي صغير (a-z)", en: "Lowercase letter (a-z)" },
                { ok: validation.checks.hasDigit, ar: "رقم واحد على الأقل (0-9)", en: "At least one digit (0-9)" },
              ].map((rule) => (
                <View key={rule.en} style={[styles.ruleRow, { flexDirection: rowDirection }]}>
                  <AppIcon
                    name="check-circle"
                    size={14}
                    color={rule.ok ? palette.positive : palette.textTertiary}
                  />
                  <AppText
                    variant="caption"
                    tone={rule.ok ? "positive" : "tertiary"}
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                  >
                    {ar ? rule.ar : rule.en}
                  </AppText>
                </View>
              ))}
            </View>
          </View>

          {/* Confirm New Password */}
          <View style={styles.field}>
            <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
              {ar ? "تأكيد كلمة المرور الجديدة" : "Confirm new password"}
            </AppText>
            <View
              style={[
                styles.inputBox,
                {
                  flexDirection: rowDirection,
                  backgroundColor: palette.surface,
                  borderColor:
                    submittedOnce && validation.fieldErrors.confirmPassword
                      ? palette.danger
                      : palette.borderStrong,
                },
              ]}
            >
              <TextInput
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                secureTextEntry={!showConfirm}
                autoCapitalize="none"
                placeholder={ar ? "أعد كتابة كلمة المرور الجديدة" : "Re-enter new password"}
                placeholderTextColor={palette.textTertiary}
                style={[styles.textInput, { color: palette.textPrimary, textAlign }]}
              />
              <Pressable accessibilityRole="button" onPress={() => setShowConfirm((v) => !v)} hitSlop={8}>
                <AppIcon name={showConfirm ? "eye-off" : "eye"} size={18} color={palette.textTertiary} />
              </Pressable>
            </View>
            {submittedOnce && validation.fieldErrors.confirmPassword ? (
              <AppText variant="caption" tone="danger" locale={locale} resolvedTheme={resolvedTheme}>
                {validation.fieldErrors.confirmPassword}
              </AppText>
            ) : null}
          </View>

          <FigmaActionButton
            label={
              saving
                ? ar
                  ? "جارٍ التحديث..."
                  : "Updating password..."
                : ar
                  ? "تحديث كلمة المرور"
                  : "Update password"
            }
            variant="primary"
            icon="shield-check"
            loading={saving}
            disabled={saving}
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={() => void handleChangePassword()}
          />
        </View>
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  subToolbar: {
    paddingHorizontal: LAYOUT.screenPadding,
    paddingBottom: 10,
    alignItems: "center",
    gap: 10,
    borderBottomWidth: 1,
  },
  langPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  scrollContent: {
    paddingHorizontal: LAYOUT.screenPadding,
    paddingTop: 12,
    paddingBottom: 28,
    gap: 14,
  },
  heroCard: {
    borderRadius: 24,
    padding: 18,
    gap: 14,
  },
  heroRow: {
    alignItems: "center",
    gap: 12,
  },
  heroShield: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: "rgba(223, 123, 79, 0.16)",
    alignItems: "center",
    justifyContent: "center",
  },
  heroChips: {
    flexWrap: "wrap",
    gap: 8,
  },
  navCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 14,
    alignItems: "center",
    gap: 12,
  },
  iconTile: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  card: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  rowBetween: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  inlineRow: {
    alignItems: "center",
    gap: 8,
  },
  field: {
    gap: 6,
  },
  inputBox: {
    minHeight: 46,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    alignItems: "center",
    gap: 8,
  },
  textInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 10,
  },
  ruleList: {
    gap: 4,
    paddingTop: 4,
  },
  ruleRow: {
    alignItems: "center",
    gap: 6,
  },
  flexOne: {
    flex: 1,
  },
})
