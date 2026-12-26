/**
 * MOB-007 — Password Recovery Screen (Email & WhatsApp OTP + Country Dial Picker).
 *
 * Implements the full NileLink password recovery flow:
 * - Step 1: Select Email or WhatsApp (with searchable country-dial picker matching
 *   website `registration-phone`, accepting Arabic digits & pasted international numbers
 *   with automatic prefix deduplication).
 * - Step 2: Enter 6-digit OTP; preserves the locked channel across resends, displays
 *   server expiry & resend cooldown timers, and calls `verifyOnly: true` FIRST so any
 *   wrong/expired code fails strictly BEFORE exposing the new password form.
 * - Step 3: Set & confirm new password with live 5-rule complexity validation matching
 *   `lib/auth/password.ts`, then submit final server-verified confirmation.
 * - Step 4: Success screen with direct return to Sign In.
 * - Never logs OTP codes or passwords, and never discloses whether an account exists.
 */

import React, { useEffect, useMemo, useRef, useState } from "react"
import { Platform, Pressable, StyleSheet, View } from "react-native"
import { NileLinkBrandLockup } from "../components/brand/NileLinkBrandLockup"
import {
  AppButton,
  AppCard,
  AppHeader,
  AppInput,
  AppText,
  BottomSheet,
  ScreenContainer,
  StateBanner,
  StatusBadge,
} from "../components/ui"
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
  RADIUS,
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

function formatTimer(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds))
  const mm = String(Math.floor(safe / 60)).padStart(2, "0")
  const ss = String(safe % 60).padStart(2, "0")
  return `${mm}:${ss}`
}

export function ForgotPasswordScreen({
  apiClient,
  locale,
  themeMode,
  resolvedTheme,
  onChangeLocale,
  onChangeThemeMode,
  onBackToSignIn,
}: ForgotPasswordScreenProps) {
  const palette = getPalette(resolvedTheme)
  const t = TRANSLATIONS[locale]
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"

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
    // Auto-update country dial selector when user pastes a full international number (`+966...`, `0020...`)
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

  // Step 1: Request Password Reset Code (Email or WhatsApp, strictly non-enumerating)
  const handleRequestCode = async (overrideSession?: { channel: PasswordResetChannel; identifier: string }) => {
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
      if (error instanceof NileLinkApiError && error.code === "rate_limited" && error.retryAfterSeconds && resetSession) {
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

  // Step 2: Verify OTP Code via `verifyOnly: true` BEFORE allowing access to the new password form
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

  // Step 3: Final Password Confirmation (server re-verifies code and rotates password)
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

  const headerTrailing = (
    <View style={[styles.quickGroup, { flexDirection: rowDirection }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={locale === "ar" ? "Switch to English" : "التبديل إلى العربية"}
        onPress={() => onChangeLocale(locale === "ar" ? "en" : "ar")}
        style={[
          styles.quickPill,
          { backgroundColor: palette.card, borderColor: palette.borderStrong },
        ]}
      >
        <AppText variant="label" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align="center">
          {locale === "ar" ? "EN" : "عربي"}
        </AppText>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t.themeLabel}
        onPress={() =>
          onChangeThemeMode(
            themeMode === "light" ? "dark" : themeMode === "dark" ? "system" : "light",
          )
        }
        style={[
          styles.quickPill,
          { backgroundColor: palette.card, borderColor: palette.borderStrong },
        ]}
      >
        <AppText variant="label" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align="center">
          {themeMode === "system"
            ? t.themeSystem
            : themeMode === "dark"
              ? t.themeDark
              : t.themeLight}
        </AppText>
      </Pressable>
    </View>
  )

  const stepIndex = step === "channel" ? 0 : step === "otp" ? 1 : step === "password" ? 2 : 3
  const stepLabels = [t.forgotStepChannel, t.forgotStepOtp, t.forgotStepPassword]
  const otpSlots = Array.from({ length: 6 }, (_, i) => otpCode[i] ?? "")

  return (
    <ScreenContainer
      resolvedTheme={resolvedTheme}
      header={
        <AppHeader
          title={t.forgotTitle}
          locale={locale}
          resolvedTheme={resolvedTheme}
          onBackPress={onBackToSignIn}
          trailing={headerTrailing}
        />
      }
    >
      {/* Brand Lockup & Screen Header */}
      <View style={[styles.brandBlock, { alignItems: rtl ? "flex-end" : "flex-start" }]}>
        <NileLinkBrandLockup resolvedTheme={resolvedTheme} size="md" />
        <AppText variant="h1" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
          {t.forgotTitle}
        </AppText>
        <AppText variant="body" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
          {t.forgotSubtitle}
        </AppText>
      </View>

      {/* 3-Step Recovery Progress Indicator */}
      {step !== "success" && (
        <View style={[styles.stepperRow, { flexDirection: rowDirection }]}>
          {stepLabels.map((label, idx) => {
            const done = idx < stepIndex
            const active = idx === stepIndex
            return (
              <View key={label} style={styles.stepCol}>
                <View
                  style={[
                    styles.stepPill,
                    {
                      backgroundColor: done
                        ? palette.positive
                        : active
                          ? palette.accent
                          : palette.surface,
                      borderColor: done
                        ? palette.positive
                        : active
                          ? palette.accent
                          : palette.borderStrong,
                    },
                  ]}
                >
                  <AppText
                    variant="label"
                    tone={done || active ? "onAccent" : "secondary"}
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    align="center"
                    latinDigits
                  >
                    {done ? "✓" : `${idx + 1}`}
                  </AppText>
                </View>
                <AppText
                  variant="caption"
                  tone={active ? "accent" : done ? "positive" : "tertiary"}
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                  align="center"
                >
                  {label}
                </AppText>
              </View>
            )
          })}
        </View>
      )}

      {errorBanner && (
        <StateBanner
          tone="danger"
          message={errorBanner}
          locale={locale}
          resolvedTheme={resolvedTheme}
        />
      )}

      {infoBanner && step !== "success" && (
        <StateBanner
          tone="info"
          message={infoBanner}
          locale={locale}
          resolvedTheme={resolvedTheme}
        />
      )}

      {/* STEP 1: CHOOSE CHANNEL (EMAIL OR WHATSAPP WITH COUNTRY DIAL PICKER) */}
      {step === "channel" && (
        <AppCard resolvedTheme={resolvedTheme} variant="elevated">
          <AppText variant="label" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
            {t.forgotChooseChannelLabel}
          </AppText>

          <View style={[styles.pairRow, { flexDirection: rowDirection }]}>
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
                    styles.channelTile,
                    {
                      backgroundColor: selected ? palette.accentSoft : palette.surface,
                      borderColor: selected ? palette.accent : palette.borderStrong,
                    },
                  ]}
                >
                  <AppText
                    variant="bodyStrong"
                    tone={selected ? "accent" : "primary"}
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    align="center"
                  >
                    {option === "email" ? t.forgotChannelEmail : t.forgotChannelWhatsapp}
                  </AppText>
                  <AppText
                    variant="caption"
                    tone="secondary"
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    align="center"
                  >
                    {option === "email" ? t.forgotChannelEmailDesc : t.forgotChannelWhatsappDesc}
                  </AppText>
                </Pressable>
              )
            })}
          </View>

          {channel === "email" ? (
            <AppInput
              label={t.forgotEmailLabel}
              value={email}
              onChangeText={(val) => {
                setEmail(val)
                if (errorBanner) setErrorBanner(null)
              }}
              placeholder={t.forgotEmailPlaceholder}
              keyboardType="email-address"
              locale={locale}
              resolvedTheme={resolvedTheme}
            />
          ) : (
            <View style={styles.phoneSection}>
              <AppText variant="label" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                {t.forgotCountryCodeLabel}
              </AppText>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t.forgotCountryCodeLabel}
                onPress={() => setCountrySheetOpen(true)}
                style={[
                  styles.countryTrigger,
                  {
                    flexDirection: rowDirection,
                    backgroundColor: palette.surface,
                    borderColor: palette.borderStrong,
                  },
                ]}
              >
                <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme} latinDigits>
                  {selectedCountry.code} · {locale === "ar" ? selectedCountry.ar : selectedCountry.en}
                </AppText>
                <StatusBadge
                  label={selectedCountry.dial}
                  tone="accent"
                  locale="en"
                  resolvedTheme={resolvedTheme}
                  showDot={false}
                />
              </Pressable>

              <AppInput
                label={t.forgotPhoneLabel}
                value={localPhone}
                onChangeText={handlePhoneChange}
                placeholder={t.forgotPhonePlaceholder}
                keyboardType="phone-pad"
                helperText={t.forgotPhoneHelper}
                locale={locale}
                resolvedTheme={resolvedTheme}
              />

              {normalizedPhone.e164 ? (
                <View
                  style={[
                    styles.previewChipRow,
                    {
                      flexDirection: rowDirection,
                      backgroundColor: palette.surface,
                      borderColor: normalizedPhone.isValid ? palette.positive : palette.border,
                    },
                  ]}
                >
                  <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                    {t.forgotPhonePreviewPrefix}
                  </AppText>
                  <AppText
                    variant="mono"
                    tone={normalizedPhone.isValid ? "positive" : "warning"}
                    locale="en"
                    resolvedTheme={resolvedTheme}
                    latinDigits
                  >
                    {normalizedPhone.e164}
                  </AppText>
                </View>
              ) : null}
            </View>
          )}

          <AppButton
            label={submitting ? t.forgotSendingCodeBtn : t.forgotSendCodeBtn}
            variant="primary"
            loading={submitting}
            trailingGlyph="forward"
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={() => void handleRequestCode()}
          />
        </AppCard>
      )}

      {/* STEP 2: OTP VERIFICATION (`verifyOnly: true` BEFORE NEW PASSWORD FORM) */}
      {step === "otp" && resetSession && (
        <AppCard resolvedTheme={resolvedTheme} variant="elevated">
          <View style={[styles.metaRow, { flexDirection: rowDirection }]}>
            <StatusBadge
              label={`${t.forgotChannelLockedLabel}: ${resetSession.channel === "whatsapp" ? t.forgotChannelWhatsapp : t.forgotChannelEmail}`}
              tone="accent"
              locale={locale}
              resolvedTheme={resolvedTheme}
            />
            <StatusBadge
              label={`${t.otpExpiresLabel}: ${formatTimer(secondsToExpiry)}`}
              tone={secondsToExpiry === 0 ? "danger" : "info"}
              locale={locale}
              resolvedTheme={resolvedTheme}
              showDot={false}
            />
          </View>

          <AppText variant="mono" tone="primary" locale="en" resolvedTheme={resolvedTheme} latinDigits>
            {resetSession.identifier}
          </AppText>

          <View style={styles.slotsRow}>
            {otpSlots.map((digit, index) => {
              const isCurrent = index === otpCode.length
              return (
                <View
                  key={index}
                  style={[
                    styles.slotBox,
                    {
                      backgroundColor: digit ? palette.accentSoft : palette.surface,
                      borderColor: isCurrent || digit ? palette.accent : palette.borderStrong,
                    },
                  ]}
                >
                  <AppText
                    variant="h1"
                    tone={digit ? "accent" : "tertiary"}
                    locale="en"
                    resolvedTheme={resolvedTheme}
                    align="center"
                    latinDigits
                  >
                    {digit || "•"}
                  </AppText>
                </View>
              )
            })}
          </View>

          <AppInput
            label={t.otpCodeLabel}
            value={otpCode}
            onChangeText={(next) => {
              setOtpCode(normalizeOtpCodeInput(next))
              if (errorBanner) setErrorBanner(null)
            }}
            placeholder={t.otpCodePlaceholder}
            keyboardType="number-pad"
            latinDigitsOnly
            locale={locale}
            resolvedTheme={resolvedTheme}
          />

          <AppButton
            label={submitting ? t.forgotVerifyingCodeBtn : t.forgotVerifyCodeBtn}
            variant="primary"
            loading={submitting}
            disabled={otpCode.length !== 6 || secondsToExpiry === 0}
            trailingGlyph="forward"
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={() => void handleVerifyCodeOnly()}
          />

          <View style={[styles.pairRow, { flexDirection: rowDirection }]}>
            <AppButton
              label={
                secondsToResend > 0
                  ? `${t.otpResendCountdown} ${secondsToResend}s`
                  : t.otpResendButton
              }
              variant="secondary"
              fullWidth={false}
              disabled={secondsToResend > 0 || submitting}
              locale={locale}
              resolvedTheme={resolvedTheme}
              onPress={() =>
                void handleRequestCode({
                  channel: resetSession.channel,
                  identifier: resetSession.identifier,
                })
              }
              style={styles.flexOne}
            />
            <AppButton
              label={t.forgotChangeDestinationBtn}
              variant="outline"
              fullWidth={false}
              locale={locale}
              resolvedTheme={resolvedTheme}
              onPress={() => {
                setErrorBanner(null)
                setInfoBanner(null)
                setStep("channel")
              }}
              style={styles.flexOne}
            />
          </View>
        </AppCard>
      )}

      {/* STEP 3: NEW PASSWORD (UNLOCKED ONLY AFTER `verifyOnly: true` SUCCEEDS) */}
      {step === "password" && resetSession && (
        <AppCard resolvedTheme={resolvedTheme} variant="elevated">
          <AppInput
            label={t.forgotNewPasswordLabel}
            value={newPassword}
            onChangeText={(val) => {
              setNewPassword(val)
              if (errorBanner) setErrorBanner(null)
            }}
            placeholder={t.forgotNewPasswordPlaceholder}
            secureTextEntry={!showNewPassword}
            trailingActionLabel={showNewPassword ? t.signInHidePassword : t.signInShowPassword}
            onTrailingActionPress={() => setShowNewPassword((prev) => !prev)}
            locale={locale}
            resolvedTheme={resolvedTheme}
          />

          <AppInput
            label={t.forgotConfirmPasswordLabel}
            value={confirmPassword}
            onChangeText={(val) => {
              setConfirmPassword(val)
              if (errorBanner) setErrorBanner(null)
            }}
            placeholder={t.forgotConfirmPasswordPlaceholder}
            secureTextEntry={!showConfirmPassword}
            trailingActionLabel={showConfirmPassword ? t.signInHidePassword : t.signInShowPassword}
            onTrailingActionPress={() => setShowConfirmPassword((prev) => !prev)}
            helperText={
              confirmPassword.length > 0
                ? passwordsMatch
                  ? t.forgotPasswordsMatch
                  : t.forgotPasswordsMismatch
                : undefined
            }
            errorText={
              confirmPassword.length > 0 && !passwordsMatch ? t.forgotPasswordsMismatch : undefined
            }
            locale={locale}
            resolvedTheme={resolvedTheme}
          />

          {/* Password Strength Checklist Matching Server Rules */}
          <View
            style={[
              styles.rulesBox,
              { backgroundColor: palette.surface, borderColor: palette.border },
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
                <AppText
                  variant="label"
                  tone={rule.ok ? "positive" : "tertiary"}
                  locale="en"
                  resolvedTheme={resolvedTheme}
                >
                  {rule.ok ? "✓" : "○"}
                </AppText>
                <AppText
                  variant="caption"
                  tone={rule.ok ? "positive" : "secondary"}
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                >
                  {rule.label}
                </AppText>
              </View>
            ))}
          </View>

          <AppButton
            label={submitting ? t.forgotResetSubmittingBtn : t.forgotResetSubmitBtn}
            variant="primary"
            loading={submitting}
            disabled={!passwordStrength.isValid || !passwordsMatch}
            trailingGlyph="forward"
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={() => void handleConfirmNewPassword()}
          />
        </AppCard>
      )}

      {/* STEP 4: SUCCESS */}
      {step === "success" && (
        <AppCard resolvedTheme={resolvedTheme} variant="elevated" style={styles.successCard}>
          <View style={[styles.successBadge, { backgroundColor: palette.positiveSoft, borderColor: palette.positive }]}>
            <AppText variant="h1" tone="positive" locale="en" resolvedTheme={resolvedTheme} align="center">
              ✓
            </AppText>
          </View>
          <AppText variant="h2" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align="center">
            {t.forgotSuccessTitle}
          </AppText>
          <AppText variant="body" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align="center">
            {t.forgotSuccessBody}
          </AppText>
          <AppButton
            label={t.forgotBackToSignInBtn}
            variant="primary"
            trailingGlyph="forward"
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={onBackToSignIn}
          />
        </AppCard>
      )}

      {/* Strictly Local Browser Preview Scenario Tester (Never Rendered on Native Production Builds) */}
      {Platform.OS === "web" && step !== "success" && (
        <AppCard resolvedTheme={resolvedTheme} variant="subtle">
          <AppText variant="bodyStrong" tone="accent" locale={locale} resolvedTheme={resolvedTheme}>
            {t.forgotPreviewTitle}
          </AppText>
          <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} latinDigits>
            {t.forgotPreviewBody}
          </AppText>

          {step === "channel" && (
            <View style={[styles.pairRow, { flexDirection: rowDirection }]}>
              <AppButton
                label={t.forgotPreviewPasteEg}
                variant="outline"
                fullWidth={false}
                locale={locale}
                resolvedTheme={resolvedTheme}
                onPress={() => {
                  setChannel("whatsapp")
                  setDialCode("+20")
                  handlePhoneChange("+20 ٠١٠ ١٢٣٤ ٥٦٧٨")
                }}
                style={styles.flexOne}
              />
              <AppButton
                label={t.forgotPreviewPasteSa}
                variant="outline"
                fullWidth={false}
                locale={locale}
                resolvedTheme={resolvedTheme}
                onPress={() => {
                  setChannel("whatsapp")
                  handlePhoneChange("00966 50 123 4567")
                }}
                style={styles.flexOne}
              />
            </View>
          )}

          {step === "otp" && (
            <AppButton
              label={t.forgotPreviewTestWrongCode}
              variant="danger"
              locale={locale}
              resolvedTheme={resolvedTheme}
              onPress={() => void handleVerifyCodeOnly("000000")}
            />
          )}
        </AppCard>
      )}

      {/* Searchable Country Dial Picker Bottom Sheet */}
      <BottomSheet
        visible={countrySheetOpen}
        title={t.forgotCountryPickerTitle}
        subtitle={t.forgotCountryPickerSubtitle}
        locale={locale}
        resolvedTheme={resolvedTheme}
        onClose={() => setCountrySheetOpen(false)}
      >
        <AppInput
          label={t.forgotCountrySearchLabel}
          value={countrySearch}
          onChangeText={setCountrySearch}
          placeholder={t.forgotCountrySearchPlaceholder}
          locale={locale}
          resolvedTheme={resolvedTheme}
        />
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
                <AppText variant="mono" tone={active ? "accent" : "secondary"} locale="en" resolvedTheme={resolvedTheme} latinDigits>
                  {opt.dial}
                </AppText>
              </Pressable>
            )
          })}
        </View>
      </BottomSheet>
    </ScreenContainer>
  )
}

const styles = StyleSheet.create({
  quickGroup: {
    alignItems: "center",
    gap: SPACING.xs,
  },
  quickPill: {
    minHeight: LAYOUT.minTouchTarget,
    minWidth: LAYOUT.minTouchTarget,
    paddingHorizontal: SPACING.sm,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  brandBlock: {
    gap: SPACING.sm,
  },
  stepperRow: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm,
  },
  stepCol: {
    flex: 1,
    alignItems: "center",
    gap: 6,
  },
  stepPill: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  pairRow: {
    gap: SPACING.sm,
  },
  flexOne: {
    flex: 1,
  },
  channelTile: {
    flex: 1,
    minHeight: 74,
    padding: SPACING.md,
    borderRadius: RADIUS.md,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  phoneSection: {
    gap: SPACING.sm,
  },
  countryTrigger: {
    minHeight: LAYOUT.minTouchTarget,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "space-between",
  },
  previewChipRow: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm,
  },
  metaRow: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm,
    flexWrap: "wrap",
  },
  slotsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: SPACING.sm,
  },
  slotBox: {
    flex: 1,
    height: 54,
    borderRadius: RADIUS.md,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  rulesBox: {
    borderRadius: RADIUS.md,
    borderWidth: 1,
    padding: SPACING.md,
    gap: SPACING.xs,
  },
  ruleRow: {
    alignItems: "center",
    gap: SPACING.sm,
  },
  successCard: {
    alignItems: "center",
    paddingVertical: SPACING.xxl,
    gap: SPACING.md,
  },
  successBadge: {
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  countryList: {
    gap: SPACING.xs,
  },
  countryItem: {
    minHeight: LAYOUT.minTouchTarget,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "space-between",
  },
})
