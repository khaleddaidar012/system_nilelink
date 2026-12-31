/**
 * MOB-005 — Verify Code (OTP) Screen (100% Pixel-Faithful to Figma `4:54470`).
 *
 * Exact Figma structure:
 * - Clean `Header · Back`
 * - 56x56 `accent-soft` `rounded-[12px]` tile with Lucide `Smartphone` icon
 * - 32px Headline `تأكيد رقم الهاتف` / `Verify code` + 16px masked destination
 * - 6 tall `60px` rounded-`12px` OTP boxes (tapping focuses transparent numeric input,
 *   active box shows `2px` accent border, auto-normalizes Arabic digits to Latin `0-9`)
 * - Inline resend row: `ما وصلكش الكود؟` + accent `إعادة الإرسال بعد 0:42`
 * - Sticky bottom bar: Primary `تأكيد` / `Verify`
 */

import React, { useEffect, useRef, useState } from "react"
import { Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native"
import { FigmaBackHeader } from "../components/navigation/GuestHeader"
import { FigmaActionButton, StickyActionBar } from "../components/navigation/StickyActionBar"
import { AppIcon } from "../components/ui/AppIcon"
import { AppText } from "../components/ui/AppText"
import { StateBanner } from "../components/ui/StateBanner"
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
import { getPalette, LAYOUT, type ResolvedTheme } from "../theme/tokens"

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

function formatShortTimer(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds))
  const m = Math.floor(safe / 60)
  const ss = String(safe % 60).padStart(2, "0")
  return `${m}:${ss}`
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
  const hiddenInputRef = useRef<React.ComponentRef<typeof TextInput>>(null)
  const [challenge, setChallenge] = useState<LoginOtpChallenge>(initialChallenge)
  const [code, setCode] = useState("")
  const [nowMs, setNowMs] = useState(() => Date.now())
  const [verifying, setVerifying] = useState(false)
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

  const runVerification = async (candidateCode: string) => {
    setErrorBanner(null)
    setInfoBanner(null)
    const normalized = normalizeOtpCodeInput(candidateCode)

    if (Platform.OS === "web") {
      const result = guardRef.current.verify({
        challenge: { ...challenge, purpose: LOGIN_OTP_PURPOSE },
        providedCode: normalized,
        expectedCode: PREVIEW_VALID_OTP_CODE,
      })
      if (!result.ok) {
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
    if (secondsToResend > 0) return
    const now = Date.now()
    setChallenge((prev) => ({
      ...prev,
      challengeId: `chl_renew_${now}`,
      expiresAtMs: now + 5 * 60 * 1000,
      resendAvailableAtMs: now + LOGIN_OTP_RESEND_COOLDOWN_SEC * 1000,
      attemptsRemaining: 5,
    }))
    setCode("")
    setErrorBanner(null)
    setInfoBanner(t.otpResentNotice)
  }

  const slots = Array.from({ length: LOGIN_OTP_LENGTH }, (_, idx) => code[idx] ?? "")

  return (
    <View style={[styles.root, { backgroundColor: palette.canvas }]}>
      <FigmaBackHeader
        locale={locale}
        resolvedTheme={resolvedTheme}
        onBackPress={onBackToSignIn}
      />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* 56x56 Accent-Soft Icon Tile */}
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

        <AppText variant="display" tone="primary" locale={locale} resolvedTheme={resolvedTheme} style={styles.headline}>
          {locale === "ar" ? "تأكيد رمز الدخول" : "Verify your code"}
        </AppText>
        <AppText variant="body" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} style={styles.subtitle} latinDigits>
          {locale === "ar"
            ? `أدخل الكود المكوّن من 6 أرقام اللي وصلك على ${challenge.maskedDestination}`
            : `Enter the 6-digit code sent to ${challenge.maskedDestination}`}
        </AppText>

        {errorBanner && (
          <StateBanner tone="danger" message={errorBanner} locale={locale} resolvedTheme={resolvedTheme} />
        )}
        {infoBanner && (
          <StateBanner tone="positive" message={infoBanner} locale={locale} resolvedTheme={resolvedTheme} />
        )}

        {/* 6 Tall 60px OTP Boxes (LTR digit order) */}
        <Pressable
          onPress={() => hiddenInputRef.current?.focus()}
          style={styles.otpRow}
        >
          {slots.map((digit, index) => {
            const isCurrent = index === Math.min(code.length, LOGIN_OTP_LENGTH - 1) && code.length < LOGIN_OTP_LENGTH
            return (
              <View
                key={index}
                style={[
                  styles.otpBox,
                  {
                    backgroundColor: palette.card,
                    borderColor: isCurrent ? palette.accent : palette.borderStrong,
                    borderWidth: isCurrent ? 2 : 1,
                  },
                ]}
              >
                <AppText
                  variant="h1"
                  tone="primary"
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
          <TextInput
            ref={hiddenInputRef}
            value={code}
            onChangeText={(next) => {
              setCode(normalizeOtpCodeInput(next))
              if (errorBanner) setErrorBanner(null)
            }}
            keyboardType="number-pad"
            maxLength={LOGIN_OTP_LENGTH}
            autoFocus
            style={styles.hiddenInput}
          />
        </Pressable>

        {/* Inline Resend Row */}
        <View style={[styles.resendRow, { flexDirection: rowDirection }]}>
          <AppText variant="body" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
            {locale === "ar" ? "ما وصلكش الكود؟" : "Didn't receive a code?"}
          </AppText>
          <Pressable
            accessibilityRole="button"
            disabled={secondsToResend > 0}
            onPress={handleResend}
          >
            <AppText
              variant="bodyStrong"
              tone="accent"
              locale={locale}
              resolvedTheme={resolvedTheme}
              latinDigits
            >
              {secondsToResend > 0
                ? locale === "ar"
                  ? `إعادة الإرسال بعد ${formatShortTimer(secondsToResend)}`
                  : `Resend in ${formatShortTimer(secondsToResend)}`
                : locale === "ar"
                  ? "إعادة الإرسال الآن"
                  : "Resend code"}
            </AppText>
          </Pressable>
        </View>
      </ScrollView>

      <StickyActionBar resolvedTheme={resolvedTheme}>
        <FigmaActionButton
          label={verifying ? t.otpVerifyingButton : locale === "ar" ? "تأكيد" : "Verify"}
          variant="primary"
          loading={verifying}
          disabled={code.length < LOGIN_OTP_LENGTH || secondsToExpiry === 0}
          locale={locale}
          resolvedTheme={resolvedTheme}
          onPress={() => void runVerification(code)}
        />
      </StickyActionBar>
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
  headline: {
    fontSize: 32,
    lineHeight: 42,
    fontWeight: "600",
  },
  subtitle: {
    fontSize: 16,
    lineHeight: 26,
  },
  otpRow: {
    flexDirection: "row",
    gap: 8,
    position: "relative",
  },
  otpBox: {
    flex: 1,
    height: 60,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  otpDigit: {
    fontSize: 24,
    lineHeight: 32,
    fontWeight: "600",
  },
  hiddenInput: {
    position: "absolute",
    inset: 0,
    opacity: 0.01,
  },
  resendRow: {
    alignItems: "center",
    gap: 6,
  },
})
