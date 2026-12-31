/**
 * MOB-007 — Password Recovery Screen (100% Pixel-Faithful to Figma `4:55594`).
 *
 * Exact Figma structure + full MOB-007 backend/security contract:
 * - Clean `FigmaBackHeader`
 * - Step 1 (`channel`): `56x56` `accent-soft` `key` tile, 32px Headline `استعادة كلمة المرور`,
 *   subtitle, minimal segmented Email / WhatsApp switcher, flat canvas input (+ searchable
 *   country dial sheet for WhatsApp), Figma `40x40` `info-soft` info row, sticky `Send` CTA.
 * - Step 2 (`otp`): `56x56` `smartphone` tile, 6 tall `60px` OTP boxes (`2px` active accent),
 *   strictly calls `verifyOnly: true` BEFORE unlocking the new password form, locks channel across resends.
 * - Step 3 (`password`): Flat canvas New / Confirm Password fields with Lucide `eye` toggles +
 *   5-rule password checklist matching `lib/auth/password.ts`, sticky `Save` CTA.
 * - Step 4 (`success`): Exact Figma `120x120` green check celebration + sticky `Sign in` CTA.
 */

import React, { useEffect, useMemo, useRef, useState } from "react"
import { Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native"
import { FigmaBackHeader } from "../components/navigation/GuestHeader"
import { FigmaActionButton, StickyActionBar } from "../components/navigation/StickyActionBar"
import { BottomSheet, StateBanner } from "../components/ui"
import { AppIcon } from "../components/ui/AppIcon"
import { AppText } from "../components/ui/AppText"
import { isRtlLocale, TRANSLATIONS, type AppLocale } from "../i18n/translations"
import { normalizeOtpCodeInput } from "../auth/authSessionCore"
import {
  COUNTRY_DIAL_OPTIONS,
  detectDefaultDialCode,
  evaluateResetPasswordStrength,
  normalizeResetPhoneInput,
  PasswordResetFlowGuard,
  validateResetIdentifier,
  type PasswordResetChannel,
  type PasswordResetStep,
  type ResetSessionState,
} from "../auth/passwordResetCore"
import { NileLinkApiError, type NileLinkMobileApiClient } from "../services/apiClient"
import {
  getPalette,
  LAYOUT,
  SPACING,
  type ResolvedTheme,
  type ThemeMode,
} from "../theme/tokens"

const PREVIEW_VALID_RESET_CODE = "739154"
const DEFAULT_EXPIRES_IN_SECONDS = 600
const DEFAULT_RESEND_COOLDOWN_SECONDS = 60

export interface ForgotPasswordScreenProps {
  apiClient: NileLinkMobileApiClient
  locale: AppLocale
  themeMode: ThemeMode
  resolvedTheme: ResolvedTheme
  onChangeLocale: (locale: AppLocale) => void
  onChangeThemeMode: (mode: ThemeMode) => void
  onBackToSignIn: () => void
}

function formatShortTimer(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds))
  const m = Math.floor(safe / 60)
  const ss = String(safe % 60).padStart(2, "0")
  return `${m}:${ss}`
}

export function ForgotPasswordScreen({
  apiClient,
  locale,
  resolvedTheme,
  onBackToSignIn,
}: ForgotPasswordScreenProps) {
  const palette = getPalette(resolvedTheme)
  const t = TRANSLATIONS[locale]
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"
  const textAlign = rtl ? "right" : "left"

  const [step, setStep] = useState<PasswordResetStep>("channel")
  const [channel, setChannel] = useState<PasswordResetChannel>("email")
  const [email, setEmail] = useState("")
  const [dialCode, setDialCode] = useState<string>(() => detectDefaultDialCode())
  const [localPhone, setLocalPhone] = useState("")
  const [countrySheetOpen, setCountrySheetOpen] = useState(false)
  const [countrySearch, setCountrySearch] = useState("")

  const [resetSession, setResetSession] = useState<ResetSessionState | null>(null)
  const [otpCode, setOtpCode] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [showNewPassword, setShowNewPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)

  const [nowMs, setNowMs] = useState(() => Date.now())
  const [submitting, setSubmitting] = useState(false)
  const [errorBanner, setErrorBanner] = useState<string | null>(null)
  const [infoBanner, setInfoBanner] = useState<string | null>(null)

  const previewGuardRef = useRef<PasswordResetFlowGuard | null>(null)
  const otpInputRef = useRef<React.ComponentRef<typeof TextInput>>(null)

  useEffect(() => {
    if (step !== "otp" && step !== "password") return
    const timer = setInterval(() => setNowMs(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [step])

  const normalizedPhone = useMemo(
    () => normalizeResetPhoneInput({ dialCode, rawPhone: localPhone }),
    [dialCode, localPhone],
  )

  const selectedCountry = useMemo(
    () => COUNTRY_DIAL_OPTIONS.find((item) => item.dial === dialCode) ?? COUNTRY_DIAL_OPTIONS[0]!,
    [dialCode],
  )

  const filteredCountries = useMemo(() => {
    const q = countrySearch.trim().toLowerCase()
    if (!q) return COUNTRY_DIAL_OPTIONS
    return COUNTRY_DIAL_OPTIONS.filter(
      (opt) =>
        opt.ar.toLowerCase().includes(q) ||
        opt.en.toLowerCase().includes(q) ||
        opt.dial.includes(q) ||
        opt.code.toLowerCase().includes(q),
    )
  }, [countrySearch])

  const passwordStrength = useMemo(
    () => evaluateResetPasswordStrength(newPassword),
    [newPassword],
  )
  const passwordsMatch =
    newPassword.length > 0 && confirmPassword.length > 0 && newPassword === confirmPassword

  const secondsToExpiry = resetSession
    ? Math.max(0, Math.ceil((resetSession.expiresAtMs - nowMs) / 1000))
    : 0
  const secondsToResend = resetSession
    ? Math.max(0, Math.ceil((resetSession.resendAvailableAtMs - nowMs) / 1000))
    : 0

  const handlePhoneChange = (raw: string) => {
    setErrorBanner(null)
    const parsed = normalizeResetPhoneInput({ dialCode, rawPhone: raw })
    const trimmed = raw.trim()
    if (trimmed.startsWith("+") || trimmed.startsWith("00")) {
      if (parsed.dialCode !== dialCode) {
        setDialCode(parsed.dialCode)
      }
      setLocalPhone(parsed.localNumber)
      return
    }
    setLocalPhone(parsed.localNumber)
  }

  const mapServerError = (error: unknown, fallback: string): string => {
    if (error instanceof NileLinkApiError) {
      if (error.code === "network_offline") return t.forgotErrorOffline
      if (error.code === "rate_limited") {
        return error.retryAfterSeconds
          ? `${t.forgotErrorRateLimited} (${error.retryAfterSeconds}s)`
          : t.forgotErrorRateLimited
      }
      return fallback
    }
    return fallback
  }

  const handleRequestCode = async (overrideSession?: {
    channel: PasswordResetChannel
    identifier: string
  }) => {
    setErrorBanner(null)
    setInfoBanner(null)

    let targetChannel = overrideSession?.channel ?? channel
    let targetIdentifier = overrideSession?.identifier ?? ""

    if (!overrideSession) {
      const validation = validateResetIdentifier({
        channel,
        email,
        dialCode,
        rawPhone: localPhone,
      })
      if (!validation.valid) {
        setErrorBanner(
          validation.error === "email_invalid"
            ? t.forgotErrorEmailInvalid
            : t.forgotErrorPhoneInvalid,
        )
        return
      }
      targetIdentifier = validation.identifier
      targetChannel = channel
    }

    if (Platform.OS === "web") {
      const now = Date.now()
      const expiresInSeconds = DEFAULT_EXPIRES_IN_SECONDS
      const expiresAtMs = now + expiresInSeconds * 1000
      previewGuardRef.current = new PasswordResetFlowGuard({
        expectedCode: PREVIEW_VALID_RESET_CODE,
        validChannel: targetChannel,
        validIdentifier: targetIdentifier,
        expiresAtMs,
      })
      setResetSession({
        channel: targetChannel,
        identifier: targetIdentifier,
        expiresAtMs,
        resendAvailableAtMs: now + DEFAULT_RESEND_COOLDOWN_SECONDS * 1000,
        expiresInSeconds,
      })
      setNowMs(now)
      setOtpCode("")
      setStep("otp")
      setInfoBanner(t.forgotGenericSentNotice)
      return
    }

    setSubmitting(true)
    try {
      const response = await apiClient.requestPasswordReset({
        identifier: targetIdentifier,
        channel: targetChannel,
      })
      const now = Date.now()
      const expiresInSeconds =
        typeof response.expiresInSeconds === "number" && response.expiresInSeconds > 0
          ? response.expiresInSeconds
          : DEFAULT_EXPIRES_IN_SECONDS
      setResetSession({
        channel: targetChannel,
        identifier: targetIdentifier,
        expiresAtMs: now + expiresInSeconds * 1000,
        resendAvailableAtMs: now + DEFAULT_RESEND_COOLDOWN_SECONDS * 1000,
        expiresInSeconds,
      })
      setNowMs(now)
      setOtpCode("")
      setStep("otp")
      setInfoBanner(t.forgotGenericSentNotice)
    } catch (error) {
      if (
        error instanceof NileLinkApiError &&
        error.code === "rate_limited" &&
        error.retryAfterSeconds &&
        resetSession
      ) {
        setResetSession({
          ...resetSession,
          resendAvailableAtMs: Date.now() + error.retryAfterSeconds * 1000,
        })
      }
      setErrorBanner(mapServerError(error, t.forgotErrorOffline))
    } finally {
      setSubmitting(false)
    }
  }

  const handleVerifyCodeOnly = async (candidateCode?: string) => {
    if (!resetSession) return
    setErrorBanner(null)
    setInfoBanner(null)
    const normalized = normalizeOtpCodeInput(candidateCode ?? otpCode)
    if (normalized.length !== 6 || secondsToExpiry === 0) {
      setErrorBanner(t.forgotErrorInvalidCode)
      return
    }

    if (Platform.OS === "web") {
      const check = previewGuardRef.current?.verifyCode({
        channel: resetSession.channel,
        identifier: resetSession.identifier,
        code: normalized,
      })
      if (!check || !check.ok) {
        setErrorBanner(t.forgotErrorInvalidCode)
        return
      }
      setOtpCode(normalized)
      setStep("password")
      return
    }

    setSubmitting(true)
    try {
      await apiClient.verifyPasswordResetCode({
        identifier: resetSession.identifier,
        channel: resetSession.channel,
        code: normalized,
      })
      setOtpCode(normalized)
      setStep("password")
    } catch (error) {
      setErrorBanner(mapServerError(error, t.forgotErrorInvalidCode))
    } finally {
      setSubmitting(false)
    }
  }

  const handleConfirmNewPassword = async () => {
    if (!resetSession) return
    setErrorBanner(null)
    if (!passwordStrength.isValid) {
      setErrorBanner(t.forgotErrorWeakPassword)
      return
    }
    if (!passwordsMatch) {
      setErrorBanner(t.forgotErrorMismatch)
      return
    }

    if (Platform.OS === "web") {
      const result = previewGuardRef.current?.confirmReset({
        channel: resetSession.channel,
        identifier: resetSession.identifier,
        code: otpCode,
        newPassword,
      })
      if (!result || !result.ok) {
        setErrorBanner(
          result?.reason === "weak_password"
            ? t.forgotErrorWeakPassword
            : t.forgotErrorInvalidCode,
        )
        return
      }
      setNewPassword("")
      setConfirmPassword("")
      setOtpCode("")
      setStep("success")
      return
    }

    setSubmitting(true)
    try {
      await apiClient.confirmPasswordReset({
        identifier: resetSession.identifier,
        channel: resetSession.channel,
        code: otpCode,
        newPassword,
      })
      setNewPassword("")
      setConfirmPassword("")
      setOtpCode("")
      setStep("success")
    } catch (error) {
      setErrorBanner(mapServerError(error, t.forgotErrorInvalidCode))
    } finally {
      setSubmitting(false)
    }
  }

  const handleBack = () => {
    setErrorBanner(null)
    if (step === "otp") {
      setStep("channel")
      return
    }
    if (step === "password") {
      setStep("otp")
      return
    }
    onBackToSignIn()
  }

  // ── STEP 4: SUCCESS (Figma celebration layout) ──────────────────────────
  if (step === "success") {
    return (
      <View style={[styles.root, { backgroundColor: palette.canvas }]}>
        <View style={styles.successCenter}>
          <View style={[styles.successCircle, { backgroundColor: palette.positiveSoft }]}>
            <AppIcon name="check-circle" size={56} color={palette.positive} strokeWidth={1.75} />
          </View>
          <AppText
            variant="h1"
            tone="primary"
            locale={locale}
            resolvedTheme={resolvedTheme}
            align="center"
            style={styles.successTitle}
          >
            {t.forgotSuccessTitle}
          </AppText>
          <AppText
            variant="body"
            tone="secondary"
            locale={locale}
            resolvedTheme={resolvedTheme}
            align="center"
            style={styles.successBody}
          >
            {t.forgotSuccessBody}
          </AppText>
        </View>
        <StickyActionBar resolvedTheme={resolvedTheme}>
          <FigmaActionButton
            label={t.forgotBackToSignInBtn}
            variant="primary"
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={onBackToSignIn}
          />
        </StickyActionBar>
      </View>
    )
  }

  const otpSlots = Array.from({ length: 6 }, (_, i) => otpCode[i] ?? "")

  return (
    <View style={[styles.root, { backgroundColor: palette.canvas }]}>
      <FigmaBackHeader
        title=""
        locale={locale}
        resolvedTheme={resolvedTheme}
        onBackPress={handleBack}
      />

      <ScrollView
        style={styles.root}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {/* STEP 1: CHANNEL & DESTINATION (Matches Figma 4:55594) */}
        {step === "channel" && (
          <>
            <View
              style={[
                styles.iconTile,
                {
                  backgroundColor: palette.accentSoft,
                  alignSelf: rtl ? "flex-end" : "flex-start",
                },
              ]}
            >
              <AppIcon name="key" size={24} color={palette.accent} />
            </View>

            <View style={styles.headingBlock}>
              <AppText
                variant="display"
                tone="primary"
                locale={locale}
                resolvedTheme={resolvedTheme}
                style={styles.headline}
              >
                {locale === "ar" ? "استعادة كلمة المرور" : "Forgot password"}
              </AppText>
              <AppText
                variant="body"
                tone="secondary"
                locale={locale}
                resolvedTheme={resolvedTheme}
                style={styles.subtitle}
              >
                {channel === "email"
                  ? locale === "ar"
                    ? "أدخل بريد الشركة وهنبعتلك رمز آمن لتغيير كلمة المرور."
                    : "Enter your company email and we'll send you a secure code to reset your password."
                  : locale === "ar"
                    ? "أدخل رقم الواتساب المسجل وهنبعتلك رمز آمن لتغيير كلمة المرور."
                    : "Enter your registered WhatsApp number to receive a secure verification code."}
              </AppText>
            </View>

            {errorBanner ? (
              <StateBanner
                tone="danger"
                message={errorBanner}
                locale={locale}
                resolvedTheme={resolvedTheme}
              />
            ) : null}

            {/* Minimal Segmented Channel Switcher (Email / WhatsApp) */}
            <View
              style={[
                styles.segmentedWrap,
                {
                  flexDirection: rowDirection,
                  backgroundColor: palette.surface,
                  borderColor: palette.border,
                },
              ]}
            >
              {(["email", "whatsapp"] as const).map((option) => {
                const selected = channel === option
                return (
                  <Pressable
                    key={option}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    onPress={() => {
                      setChannel(option)
                      setErrorBanner(null)
                    }}
                    style={[
                      styles.segmentItem,
                      selected
                        ? {
                            backgroundColor: palette.card,
                            borderColor: palette.borderStrong,
                            borderWidth: 1,
                          }
                        : null,
                    ]}
                  >
                    <AppText
                      variant="label"
                      tone={selected ? "primary" : "secondary"}
                      locale={locale}
                      resolvedTheme={resolvedTheme}
                      align="center"
                    >
                      {option === "email"
                        ? locale === "ar"
                          ? "البريد الإلكتروني"
                          : "Email"
                        : locale === "ar"
                          ? "واتساب"
                          : "WhatsApp"}
                    </AppText>
                  </Pressable>
                )
              })}
            </View>

            {channel === "email" ? (
              <View style={styles.field}>
                <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                  {locale === "ar" ? "بريد الشركة" : "Company email"}
                </AppText>
                <View
                  style={[
                    styles.inputBox,
                    { backgroundColor: palette.card, borderColor: palette.borderStrong },
                  ]}
                >
                  <TextInput
                    value={email}
                    onChangeText={(val) => {
                      setEmail(val)
                      if (errorBanner) setErrorBanner(null)
                    }}
                    placeholder="moaz@zanaty-co.com"
                    placeholderTextColor={palette.textTertiary}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoCorrect={false}
                    style={[styles.textInput, { color: palette.textPrimary, textAlign }]}
                  />
                </View>
              </View>
            ) : (
              <View style={styles.field}>
                <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                  {locale === "ar" ? "رقم الواتساب" : "WhatsApp number"}
                </AppText>
                <View style={[styles.phoneRow, { flexDirection: rowDirection }]}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t.forgotCountryCodeLabel}
                    onPress={() => setCountrySheetOpen(true)}
                    style={[
                      styles.dialButton,
                      { backgroundColor: palette.card, borderColor: palette.borderStrong },
                    ]}
                  >
                    <AppText variant="bodyStrong" tone="primary" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                      {selectedCountry.dial}
                    </AppText>
                    <AppIcon name="chevron-down" size={14} color={palette.textSecondary} />
                  </Pressable>

                  <View
                    style={[
                      styles.inputBox,
                      styles.flexOne,
                      { backgroundColor: palette.card, borderColor: palette.borderStrong },
                    ]}
                  >
                    <TextInput
                      value={localPhone}
                      onChangeText={handlePhoneChange}
                      placeholder={t.forgotPhonePlaceholder}
                      placeholderTextColor={palette.textTertiary}
                      keyboardType="phone-pad"
                      style={[styles.textInput, { color: palette.textPrimary, textAlign }]}
                    />
                  </View>
                </View>

                {normalizedPhone.e164 ? (
                  <AppText
                    variant="caption"
                    tone={normalizedPhone.isValid ? "positive" : "secondary"}
                    locale="en"
                    resolvedTheme={resolvedTheme}
                    latinDigits
                    style={{ textAlign }}
                  >
                    {normalizedPhone.e164}
                  </AppText>
                ) : null}
              </View>
            )}

            {/* Exact Figma Info Row Card */}
            <View
              style={[
                styles.infoRowCard,
                {
                  flexDirection: rowDirection,
                  backgroundColor: palette.card,
                  borderColor: palette.border,
                },
              ]}
            >
              <View style={[styles.infoIconTile, { backgroundColor: palette.infoSoft }]}>
                <AppIcon name="info" size={20} color={palette.info} />
              </View>
              <View style={styles.flexOne}>
                <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                  {locale === "ar" ? "الرمز صالح لمدة 10 دقائق" : "Code is valid for 10 minutes"}
                </AppText>
                <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                  {locale === "ar"
                    ? "لو مش لاقيه، راجع مجلد الرسائل غير المرغوبة."
                    : "If you don't see it, check your spam folder."}
                </AppText>
              </View>
            </View>
          </>
        )}

        {/* STEP 2: OTP VERIFICATION (`verifyOnly: true`) */}
        {step === "otp" && resetSession && (
          <>
            <View
              style={[
                styles.iconTile,
                {
                  backgroundColor: palette.accentSoft,
                  alignSelf: rtl ? "flex-end" : "flex-start",
                },
              ]}
            >
              <AppIcon name="smartphone" size={24} color={palette.accent} />
            </View>

            <View style={styles.headingBlock}>
              <AppText
                variant="display"
                tone="primary"
                locale={locale}
                resolvedTheme={resolvedTheme}
                style={styles.headline}
              >
                {locale === "ar" ? "أدخل رمز التحقق" : "Enter verification code"}
              </AppText>
              <AppText
                variant="body"
                tone="secondary"
                locale={locale}
                resolvedTheme={resolvedTheme}
                style={styles.subtitle}
                latinDigits
              >
                {locale === "ar"
                  ? `بعتنالك رمز من 6 أرقام إلى ${resetSession.identifier}. صالح لمدة ${formatShortTimer(secondsToExpiry)}.`
                  : `We sent a 6-digit code to ${resetSession.identifier}. Valid for ${formatShortTimer(secondsToExpiry)}.`}
              </AppText>
            </View>

            {errorBanner ? (
              <StateBanner
                tone="danger"
                message={errorBanner}
                locale={locale}
                resolvedTheme={resolvedTheme}
              />
            ) : null}

            {infoBanner ? (
              <StateBanner
                tone="info"
                message={infoBanner}
                locale={locale}
                resolvedTheme={resolvedTheme}
              />
            ) : null}

            {/* 6 Tall Figma OTP Boxes */}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.otpCodeLabel}
              onPress={() => otpInputRef.current?.focus()}
              style={styles.otpContainer}
            >
              <View style={styles.otpRow}>
                {otpSlots.map((digit, index) => {
                  const isActive = index === Math.min(otpCode.length, 5)
                  return (
                    <View
                      key={index}
                      style={[
                        styles.otpBox,
                        {
                          backgroundColor: palette.card,
                          borderColor:
                            isActive || digit ? palette.accent : palette.borderStrong,
                          borderWidth: isActive ? 2 : 1,
                        },
                      ]}
                    >
                      <AppText
                        variant="h1"
                        tone={digit ? "primary" : "tertiary"}
                        locale="en"
                        resolvedTheme={resolvedTheme}
                        align="center"
                        latinDigits
                        style={styles.otpDigit}
                      >
                        {digit}
                      </AppText>
                    </View>
                  )
                })}
              </View>

              <TextInput
                ref={otpInputRef}
                value={otpCode}
                onChangeText={(next) => {
                  setOtpCode(normalizeOtpCodeInput(next))
                  if (errorBanner) setErrorBanner(null)
                }}
                keyboardType="number-pad"
                maxLength={6}
                autoFocus
                caretHidden
                style={styles.hiddenOtpInput}
              />
            </Pressable>

            <View style={[styles.resendRow, { flexDirection: rowDirection }]}>
              <AppText variant="body" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                {locale === "ar" ? "ما وصلكش الكود؟" : "Didn't receive a code?"}
              </AppText>
              {secondsToResend > 0 ? (
                <AppText
                  variant="bodyStrong"
                  tone="accent"
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                  latinDigits
                >
                  {locale === "ar"
                    ? `إعادة الإرسال بعد ${formatShortTimer(secondsToResend)}`
                    : `Resend in ${formatShortTimer(secondsToResend)}`}
                </AppText>
              ) : (
                <Pressable
                  accessibilityRole="button"
                  disabled={submitting}
                  onPress={() =>
                    void handleRequestCode({
                      channel: resetSession.channel,
                      identifier: resetSession.identifier,
                    })
                  }
                >
                  <AppText variant="bodyStrong" tone="accent" locale={locale} resolvedTheme={resolvedTheme}>
                    {locale === "ar" ? "إعادة إرسال الرمز" : "Resend code"}
                  </AppText>
                </Pressable>
              )}
            </View>
          </>
        )}

        {/* STEP 3: NEW PASSWORD (UNLOCKED ONLY AFTER `verifyOnly: true`) */}
        {step === "password" && resetSession && (
          <>
            <View
              style={[
                styles.iconTile,
                {
                  backgroundColor: palette.accentSoft,
                  alignSelf: rtl ? "flex-end" : "flex-start",
                },
              ]}
            >
              <AppIcon name="key" size={24} color={palette.accent} />
            </View>

            <View style={styles.headingBlock}>
              <AppText
                variant="display"
                tone="primary"
                locale={locale}
                resolvedTheme={resolvedTheme}
                style={styles.headline}
              >
                {locale === "ar" ? "كلمة مرور جديدة" : "New password"}
              </AppText>
              <AppText
                variant="body"
                tone="secondary"
                locale={locale}
                resolvedTheme={resolvedTheme}
                style={styles.subtitle}
              >
                {locale === "ar"
                  ? "اختر كلمة مرور قوية لحماية حساب شركتك."
                  : "Choose a strong password to protect your company account."}
              </AppText>
            </View>

            {errorBanner ? (
              <StateBanner
                tone="danger"
                message={errorBanner}
                locale={locale}
                resolvedTheme={resolvedTheme}
              />
            ) : null}

            <View style={styles.field}>
              <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                {t.forgotNewPasswordLabel}
              </AppText>
              <View
                style={[
                  styles.inputBox,
                  {
                    flexDirection: rowDirection,
                    backgroundColor: palette.card,
                    borderColor: palette.borderStrong,
                  },
                ]}
              >
                <TextInput
                  value={newPassword}
                  onChangeText={(val) => {
                    setNewPassword(val)
                    if (errorBanner) setErrorBanner(null)
                  }}
                  placeholder={t.forgotNewPasswordPlaceholder}
                  placeholderTextColor={palette.textTertiary}
                  secureTextEntry={!showNewPassword}
                  autoCapitalize="none"
                  style={[styles.textInput, { color: palette.textPrimary, textAlign }]}
                />
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setShowNewPassword((prev) => !prev)}
                  style={styles.eyeBtn}
                >
                  <AppIcon
                    name={showNewPassword ? "eye-off" : "eye"}
                    size={18}
                    color={palette.textSecondary}
                  />
                </Pressable>
              </View>
            </View>

            <View style={styles.field}>
              <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                {t.forgotConfirmPasswordLabel}
              </AppText>
              <View
                style={[
                  styles.inputBox,
                  {
                    flexDirection: rowDirection,
                    backgroundColor: palette.card,
                    borderColor:
                      confirmPassword.length > 0 && !passwordsMatch
                        ? palette.danger
                        : palette.borderStrong,
                  },
                ]}
              >
                <TextInput
                  value={confirmPassword}
                  onChangeText={(val) => {
                    setConfirmPassword(val)
                    if (errorBanner) setErrorBanner(null)
                  }}
                  placeholder={t.forgotConfirmPasswordPlaceholder}
                  placeholderTextColor={palette.textTertiary}
                  secureTextEntry={!showConfirmPassword}
                  autoCapitalize="none"
                  style={[styles.textInput, { color: palette.textPrimary, textAlign }]}
                />
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setShowConfirmPassword((prev) => !prev)}
                  style={styles.eyeBtn}
                >
                  <AppIcon
                    name={showConfirmPassword ? "eye-off" : "eye"}
                    size={18}
                    color={palette.textSecondary}
                  />
                </Pressable>
              </View>
            </View>

            {/* 5-rule Password Checklist */}
            <View
              style={[
                styles.rulesCard,
                { backgroundColor: palette.card, borderColor: palette.border },
              ]}
            >
              {[
                { ok: passwordStrength.minLength, label: t.forgotRuleMinLength },
                { ok: passwordStrength.hasUpper, label: t.forgotRuleUpper },
                { ok: passwordStrength.hasLower, label: t.forgotRuleLower },
                { ok: passwordStrength.hasNumber, label: t.forgotRuleNumber },
                { ok: passwordStrength.hasSpecial, label: t.forgotRuleSpecial },
              ].map((rule) => (
                <View key={rule.label} style={[styles.ruleRow, { flexDirection: rowDirection }]}>
                  <AppIcon
                    name="check-circle"
                    size={16}
                    color={rule.ok ? palette.positive : palette.textTertiary}
                  />
                  <AppText
                    variant="caption"
                    tone={rule.ok ? "positive" : "secondary"}
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    style={styles.flexOne}
                  >
                    {rule.label}
                  </AppText>
                </View>
              ))}
            </View>
          </>
        )}
      </ScrollView>

      {/* Sticky Bottom Primary Action (Exact Figma 4:55632) */}
      <StickyActionBar resolvedTheme={resolvedTheme}>
        {step === "channel" ? (
          <FigmaActionButton
            label={
              submitting
                ? t.forgotSendingCodeBtn
                : locale === "ar"
                  ? "إرسال الرمز"
                  : "Send code"
            }
            variant="primary"
            icon="send"
            loading={submitting}
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={() => void handleRequestCode()}
          />
        ) : step === "otp" ? (
          <FigmaActionButton
            label={submitting ? t.forgotVerifyingCodeBtn : locale === "ar" ? "تأكيد" : "Verify"}
            variant="primary"
            loading={submitting}
            disabled={otpCode.length !== 6 || secondsToExpiry === 0}
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={() => void handleVerifyCodeOnly()}
          />
        ) : (
          <FigmaActionButton
            label={submitting ? t.forgotResetSubmittingBtn : t.forgotResetSubmitBtn}
            variant="primary"
            loading={submitting}
            disabled={!passwordStrength.isValid || !passwordsMatch}
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={() => void handleConfirmNewPassword()}
          />
        )}
      </StickyActionBar>

      {/* Searchable Country Dial Picker Bottom Sheet */}
      <BottomSheet
        visible={countrySheetOpen}
        title={t.forgotCountryPickerTitle}
        subtitle={t.forgotCountryPickerSubtitle}
        locale={locale}
        resolvedTheme={resolvedTheme}
        onClose={() => setCountrySheetOpen(false)}
      >
        <View
          style={[
            styles.inputBox,
            {
              flexDirection: rowDirection,
              backgroundColor: palette.surface,
              borderColor: palette.borderStrong,
            },
          ]}
        >
          <AppIcon name="search" size={16} color={palette.textTertiary} />
          <TextInput
            value={countrySearch}
            onChangeText={setCountrySearch}
            placeholder={t.forgotCountrySearchPlaceholder}
            placeholderTextColor={palette.textTertiary}
            style={[styles.textInput, { color: palette.textPrimary, textAlign }]}
          />
        </View>
        <View style={styles.countryList}>
          {filteredCountries.map((opt) => {
            const active = opt.dial === dialCode
            return (
              <Pressable
                key={opt.code}
                accessibilityRole="button"
                onPress={() => {
                  setDialCode(opt.dial)
                  setCountrySheetOpen(false)
                  setCountrySearch("")
                }}
                style={[
                  styles.countryItem,
                  {
                    flexDirection: rowDirection,
                    backgroundColor: active ? palette.accentSoft : palette.surface,
                    borderColor: active ? palette.accent : palette.border,
                  },
                ]}
              >
                <AppText
                  variant="bodyStrong"
                  tone={active ? "accent" : "primary"}
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                >
                  {locale === "ar" ? opt.ar : opt.en} ({opt.code})
                </AppText>
                <AppText
                  variant="mono"
                  tone={active ? "accent" : "secondary"}
                  locale="en"
                  resolvedTheme={resolvedTheme}
                  latinDigits
                >
                  {opt.dial}
                </AppText>
              </Pressable>
            )
          })}
        </View>
      </BottomSheet>
    </View>
  )
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: LAYOUT.screenPadding,
    paddingTop: 12,
    paddingBottom: 24,
    gap: 16,
  },
  iconTile: {
    width: 56,
    height: 56,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  headingBlock: {
    gap: 8,
  },
  headline: {
    fontSize: 32,
    lineHeight: 44,
    fontWeight: "600",
  },
  subtitle: {
    fontSize: 16,
    lineHeight: 26,
  },
  segmentedWrap: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 4,
    gap: 4,
  },
  segmentItem: {
    flex: 1,
    minHeight: 38,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  field: {
    gap: 6,
  },
  phoneRow: {
    gap: 8,
    alignItems: "center",
  },
  dialButton: {
    minHeight: 46,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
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
    paddingVertical: 11,
  },
  eyeBtn: {
    width: 34,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
  },
  flexOne: {
    flex: 1,
  },
  infoRowCard: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 12,
    alignItems: "center",
  },
  infoIconTile: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  otpContainer: {
    position: "relative",
    marginTop: 4,
  },
  otpRow: {
    flexDirection: "row",
    gap: 8,
  },
  otpBox: {
    flex: 1,
    height: 60,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  otpDigit: {
    fontSize: 22,
    lineHeight: 28,
    fontWeight: "600",
  },
  hiddenOtpInput: {
    position: "absolute",
    opacity: 0.01,
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  resendRow: {
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingTop: 4,
  },
  rulesCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    gap: 8,
  },
  ruleRow: {
    alignItems: "center",
    gap: 8,
  },
  successCenter: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 28,
    gap: 14,
  },
  successCircle: {
    width: 120,
    height: 120,
    borderRadius: 60,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  successTitle: {
    fontSize: 28,
    lineHeight: 38,
    fontWeight: "600",
  },
  successBody: {
    fontSize: 15,
    lineHeight: 24,
  },
  countryList: {
    gap: SPACING.xs,
  },
  countryItem: {
    minHeight: LAYOUT.minTouchTarget,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "space-between",
  },
})
