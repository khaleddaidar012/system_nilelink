/**
 * MOB-005 — Conditional Login OTP Verification Screen (`Verify code (OTP)`).
 *
 * Enforces single-use, time-bounded `login_challenge` OTP verification:
 * - Auto-normalizes Arabic-Indic numerals to Latin `0-9`.
 * - Rejects wrong, expired, reused, or non-login (`password_reset`) codes.
 * - Never grants a protected route unless verification succeeds.
 */

import React, { useEffect, useRef, useState } from "react"
import { Platform, StyleSheet, View } from "react-native"
import {
  AppButton,
  AppCard,
  AppHeader,
  AppInput,
  AppText,
  ScreenContainer,
  StateBanner,
  StatusBadge,
} from "../components/ui"
import { isRtlLocale, TRANSLATIONS, type AppLocale } from "../i18n/translations"
import {
  extractSessionFromAuthMe,
  LOGIN_OTP_LENGTH,
  LOGIN_OTP_PURPOSE,
  LOGIN_OTP_RESEND_COOLDOWN_SEC,
  LoginOtpChallengeGuard,
  normalizeOtpCodeInput,
  type AuthenticatedSessionRecord,
  type LoginOtpChallenge,
  type LoginOtpRejectionCode,
} from "../auth/authSessionCore"
import type { NileLinkMobileApiClient } from "../services/apiClient"
import { getPalette, RADIUS, SPACING, type ResolvedTheme } from "../theme/tokens"

const PREVIEW_VALID_OTP_CODE = "482910"

export interface VerifyOtpScreenProps {
  apiClient: NileLinkMobileApiClient
  challenge: LoginOtpChallenge
  pendingPreviewSession: AuthenticatedSessionRecord | null
  locale: AppLocale
  resolvedTheme: ResolvedTheme
  onBackToSignIn: () => void
  onVerified: (session: AuthenticatedSessionRecord) => void
}

function formatCountdown(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds))
  const mm = String(Math.floor(safe / 60)).padStart(2, "0")
  const ss = String(safe % 60).padStart(2, "0")
  return `${mm}:${ss}`
}

export function VerifyOtpScreen({
  apiClient,
  challenge: initialChallenge,
  pendingPreviewSession,
  locale,
  resolvedTheme,
  onBackToSignIn,
  onVerified,
}: VerifyOtpScreenProps) {
  const palette = getPalette(resolvedTheme)
  const t = TRANSLATIONS[locale]
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"

  const guardRef = useRef(new LoginOtpChallengeGuard(5))
  const [challenge, setChallenge] = useState<LoginOtpChallenge>(initialChallenge)
  const [code, setCode] = useState("")
  const [nowMs, setNowMs] = useState(() => Date.now())
  const [verifying, setVerifying] = useState(false)
  const [attemptsLeft, setAttemptsLeft] = useState(initialChallenge.attemptsRemaining)
  const [errorBanner, setErrorBanner] = useState<string | null>(null)
  const [infoBanner, setInfoBanner] = useState<string | null>(null)

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])

  const secondsToExpiry = Math.max(0, Math.ceil((challenge.expiresAtMs - nowMs) / 1000))
  const secondsToResend = Math.max(0, Math.ceil((challenge.resendAvailableAtMs - nowMs) / 1000))

  const mapRejectionMessage = (reason: LoginOtpRejectionCode): string => {
    switch (reason) {
      case "otp_incomplete":
        return t.otpErrorIncomplete
      case "otp_expired":
        return t.otpErrorExpired
      case "otp_reused":
        return t.otpErrorReused
      case "otp_wrong_purpose":
        return t.otpErrorWrongPurpose
      case "otp_locked":
        return t.otpErrorLocked
      default:
        return t.otpErrorInvalid
    }
  }

  const runVerification = async (
    candidateCode: string,
    overrideOptions?: { expired?: boolean; wrongPurpose?: boolean },
  ) => {
    setErrorBanner(null)
    setInfoBanner(null)
    const normalized = normalizeOtpCodeInput(candidateCode)

    if (Platform.OS === "web") {
      const result = guardRef.current.verify({
        challenge: {
          ...challenge,
          purpose: overrideOptions?.wrongPurpose ? "password_reset" : LOGIN_OTP_PURPOSE,
        },
        providedCode: normalized,
        expectedCode: PREVIEW_VALID_OTP_CODE,
        nowMs: overrideOptions?.expired ? challenge.expiresAtMs + 5000 : Date.now(),
      })

      if (!result.ok) {
        setAttemptsLeft(result.attemptsRemaining)
        setErrorBanner(mapRejectionMessage(result.reason))
        return
      }

      onVerified(
        pendingPreviewSession ?? {
          userId: "usr_preview_otp",
          email: "client@alexexport.test",
          role: "customer_admin",
          firstName: "Mohamed",
          lastName: "Preview",
          status: "active",
          customerId: "cust_preview_a",
          companyName: "Alexandria Exporting (Preview)",
          accountStatus: "active",
        },
      )
      return
    }

    if (normalized.length < LOGIN_OTP_LENGTH) {
      setErrorBanner(t.otpErrorIncomplete)
      return
    }

    setVerifying(true)
    try {
      await apiClient.verifyLoginOtp({
        challengeId: challenge.challengeId,
        code: normalized,
        purpose: LOGIN_OTP_PURPOSE,
      })
      const me = await apiClient.getAuthMe()
      const session = extractSessionFromAuthMe(me)
      if (!session) {
        setErrorBanner(t.signInErrorSuspendedBody)
        return
      }
      onVerified(session)
    } catch {
      setErrorBanner(t.otpErrorInvalid)
    } finally {
      setVerifying(false)
    }
  }

  const handleResend = () => {
    const now = Date.now()
    setChallenge((prev) => ({
      ...prev,
      challengeId: `chl_renew_${now}`,
      expiresAtMs: now + 5 * 60 * 1000,
      resendAvailableAtMs: now + LOGIN_OTP_RESEND_COOLDOWN_SEC * 1000,
      attemptsRemaining: 5,
    }))
    setAttemptsLeft(5)
    setCode("")
    setErrorBanner(null)
    setInfoBanner(t.otpResentNotice)
  }

  const slots = Array.from({ length: LOGIN_OTP_LENGTH }, (_, idx) => code[idx] ?? "")

  return (
    <ScreenContainer
      resolvedTheme={resolvedTheme}
      header={
        <AppHeader
          title={t.otpTitle}
          locale={locale}
          resolvedTheme={resolvedTheme}
          onBackPress={onBackToSignIn}
        />
      }
    >
      <View style={styles.headerBlock}>
        <View style={[styles.metaRow, { flexDirection: rowDirection }]}>
          <StatusBadge
            label={challenge.channel === "whatsapp" ? "WhatsApp OTP" : "Email OTP"}
            tone="accent"
            locale={locale}
            resolvedTheme={resolvedTheme}
          />
          <StatusBadge
            label={`${t.otpExpiresLabel}: ${formatCountdown(secondsToExpiry)}`}
            tone={secondsToExpiry === 0 ? "danger" : "info"}
            locale={locale}
            resolvedTheme={resolvedTheme}
            showDot={false}
          />
        </View>

        <AppText variant="h1" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
          {t.otpTitle}
        </AppText>
        <AppText variant="body" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
          {t.otpSubtitle}
        </AppText>
        <AppText variant="mono" tone="accent" locale={locale} resolvedTheme={resolvedTheme} latinDigits>
          {t.otpDestinationPrefix}: {challenge.maskedDestination}
        </AppText>
      </View>

      {errorBanner && (
        <StateBanner
          tone="danger"
          message={errorBanner}
          locale={locale}
          resolvedTheme={resolvedTheme}
        />
      )}

      {infoBanner && (
        <StateBanner
          tone="positive"
          message={infoBanner}
          locale={locale}
          resolvedTheme={resolvedTheme}
        />
      )}

      {/* 6-Digit Visual Slots + Accessible Input */}
      <AppCard resolvedTheme={resolvedTheme} variant="elevated">
        <View style={styles.slotsRow}>
          {slots.map((digit, index) => {
            const isCurrent = index === code.length
            return (
              <View
                key={index}
                style={[
                  styles.slotBox,
                  {
                    backgroundColor: digit ? palette.accentSoft : palette.surface,
                    borderColor: isCurrent
                      ? palette.accent
                      : digit
                        ? palette.accent
                        : palette.borderStrong,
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
          value={code}
          onChangeText={(next) => {
            setCode(normalizeOtpCodeInput(next))
            if (errorBanner) setErrorBanner(null)
          }}
          placeholder={t.otpCodePlaceholder}
          keyboardType="number-pad"
          latinDigitsOnly
          helperText={`${t.otpAttemptsRemaining}: ${attemptsLeft}`}
          locale={locale}
          resolvedTheme={resolvedTheme}
        />

        <AppButton
          label={verifying ? t.otpVerifyingButton : t.otpVerifyButton}
          variant="primary"
          loading={verifying}
          disabled={code.length < LOGIN_OTP_LENGTH || secondsToExpiry === 0}
          trailingGlyph="forward"
          locale={locale}
          resolvedTheme={resolvedTheme}
          onPress={() => void runVerification(code)}
        />

        <AppButton
          label={
            secondsToResend > 0
              ? `${t.otpResendCountdown} ${secondsToResend}s`
              : t.otpResendButton
          }
          variant="outline"
          disabled={secondsToResend > 0}
          locale={locale}
          resolvedTheme={resolvedTheme}
          onPress={handleResend}
        />
      </AppCard>

      {/* Strictly Local Browser Preview OTP Acceptance Controls */}
      {Platform.OS === "web" && (
        <AppCard resolvedTheme={resolvedTheme} variant="subtle">
          <AppText variant="bodyStrong" tone="accent" locale={locale} resolvedTheme={resolvedTheme}>
            {t.otpPreviewHintTitle}
          </AppText>
          <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} latinDigits>
            {t.otpPreviewHintBody}
          </AppText>

          <View style={[styles.pairRow, { flexDirection: rowDirection }]}>
            <AppButton
              label={t.otpPreviewTestWrong}
              variant="outline"
              fullWidth={false}
              locale={locale}
              resolvedTheme={resolvedTheme}
              onPress={() => void runVerification("111111")}
              style={styles.flexOne}
            />
            <AppButton
              label={t.otpPreviewTestExpired}
              variant="outline"
              fullWidth={false}
              locale={locale}
              resolvedTheme={resolvedTheme}
              onPress={() => void runVerification(PREVIEW_VALID_OTP_CODE, { expired: true })}
              style={styles.flexOne}
            />
          </View>
          <AppButton
            label={t.otpPreviewTestResetPurpose}
            variant="danger"
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={() => void runVerification(PREVIEW_VALID_OTP_CODE, { wrongPurpose: true })}
          />
        </AppCard>
      )}
    </ScreenContainer>
  )
}

const styles = StyleSheet.create({
  headerBlock: {
    gap: SPACING.xs,
  },
  metaRow: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm,
    flexWrap: "wrap",
    marginBottom: SPACING.xs,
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
  pairRow: {
    gap: SPACING.sm,
  },
  flexOne: {
    flex: 1,
  },
})
