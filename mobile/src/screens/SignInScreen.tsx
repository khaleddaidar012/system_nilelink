/**
 * MOB-005 — Sign In Screen (iOS, Android & Isolated Local Browser Preview).
 *
 * - Supports Email/Username + Password with accessible Show/Hide toggle (>= 44x44).
 * - Displays deferred deep-link intent when arriving from a protected link.
 * - Handles invalid credentials, suspended accounts, rate limits, and offline states.
 * - On native builds, connects to `POST /api/auth/login` + `GET /api/auth/me` (and opens
 *   VerifyOtpScreen if the server issues a conditional `login_challenge` OTP).
 * - On local browser preview (`Platform.OS === "web"`), stays isolated from real production
 *   credentials and lets the reviewer verify direct customer/staff sign-in, OTP challenge,
 *   and suspended-account blocking locally.
 */

import React, { useState } from "react"
import { Platform, Pressable, StyleSheet, View } from "react-native"
import { NileLinkBrandLockup } from "../components/brand/NileLinkBrandLockup"
import {
  AppButton,
  AppCard,
  AppHeader,
  AppInput,
  AppText,
  ScreenContainer,
  StateBanner,
} from "../components/ui"
import { isRtlLocale, TRANSLATIONS, type AppLocale } from "../i18n/translations"
import {
  extractSessionFromAuthMe,
  isAccountSuspendedOrBlocked,
  LOGIN_OTP_PURPOSE,
  LOGIN_OTP_RESEND_COOLDOWN_SEC,
  mapAuthApiErrorToSignInOutcome,
  validateSignInCredentials,
  type AuthenticatedSessionRecord,
  type LoginOtpChallenge,
  type SignInValidationError,
} from "../auth/authSessionCore"
import type { BiometricBindingRecord } from "../auth/biometricUnlockCore"
import type { ParsedDeepLinkDestination } from "../navigation/routingCore"
import type { NileLinkMobileApiClient } from "../services/apiClient"
import {
  getPalette,
  LAYOUT,
  RADIUS,
  SPACING,
  type ResolvedTheme,
  type ThemeMode,
} from "../theme/tokens"

export interface SignInScreenProps {
  apiClient: NileLinkMobileApiClient
  locale: AppLocale
  themeMode: ThemeMode
  resolvedTheme: ResolvedTheme
  pendingDestination: ParsedDeepLinkDestination | null
  biometricBinding?: BiometricBindingRecord | null
  biometricNotice?: { tone: "danger" | "warning" | "info" | "positive"; message: string } | null
  onChangeLocale: (locale: AppLocale) => void
  onChangeThemeMode: (mode: ThemeMode) => void
  onBackToGuest: () => void
  onGoToRegister: () => void
  onGoToForgotPassword: () => void
  onRequestBiometricUnlock?: () => void
  onAuthenticated: (session: AuthenticatedSessionRecord) => void
  onRequireOtp: (challenge: LoginOtpChallenge, pendingSession?: AuthenticatedSessionRecord) => void
}

function createPreviewOtpChallenge(email: string): LoginOtpChallenge {
  const now = Date.now()
  const safeEmail = email.includes("@") ? email : "client@alexexport.test"
  const [userPart, domain] = safeEmail.split("@")
  const masked = `${(userPart || "u").slice(0, 2)}***@${domain || "nilelink.test"}`
  return {
    challengeId: `chl_preview_${now}`,
    purpose: LOGIN_OTP_PURPOSE,
    channel: "email",
    maskedDestination: masked,
    expiresAtMs: now + 5 * 60 * 1000,
    resendAvailableAtMs: now + LOGIN_OTP_RESEND_COOLDOWN_SEC * 1000,
    attemptsRemaining: 5,
  }
}

export function SignInScreen({
  apiClient,
  locale,
  themeMode,
  resolvedTheme,
  pendingDestination,
  biometricBinding = null,
  biometricNotice = null,
  onChangeLocale,
  onChangeThemeMode,
  onBackToGuest,
  onGoToRegister,
  onGoToForgotPassword,
  onRequestBiometricUnlock,
  onAuthenticated,
  onRequireOtp,
}: SignInScreenProps) {
  const palette = getPalette(resolvedTheme)
  const t = TRANSLATIONS[locale]
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"

  const [identifier, setIdentifier] = useState("")
  const [password, setPassword] = useState("")
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [idError, setIdError] = useState<SignInValidationError | undefined>()
  const [pwError, setPwError] = useState<SignInValidationError | undefined>()
  const [bannerState, setBannerState] = useState<{
    tone: "danger" | "warning" | "info"
    title?: string
    message: string
  } | null>(null)

  const resolveValidationMessage = (err?: SignInValidationError) => {
    if (err === "identifier_required") return t.signInErrorIdentifierRequired
    if (err === "password_required") return t.signInErrorPasswordRequired
    if (err === "password_too_short") return t.signInErrorPasswordShort
    return undefined
  }

  const handleSubmit = async () => {
    setBannerState(null)
    const validation = validateSignInCredentials(identifier, password)
    setIdError(validation.identifierError)
    setPwError(validation.passwordError)
    if (!validation.valid) return

    // Local browser preview isolation: never send live credentials from localhost:8181
    if (Platform.OS === "web") {
      const normalizedId = identifier.trim().toLowerCase()
      if (normalizedId.includes("suspend") || normalizedId.includes("blocked")) {
        setBannerState({
          tone: "danger",
          title: t.signInErrorSuspendedTitle,
          message: t.signInErrorSuspendedBody,
        })
        return
      }
      if (normalizedId.includes("otp")) {
        setPassword("")
        onRequireOtp(createPreviewOtpChallenge(normalizedId), {
          userId: "usr_preview_otp",
          email: normalizedId,
          role: "customer_admin",
          firstName: "Mohamed",
          lastName: "Preview",
          status: "active",
          customerId: "cust_preview_a",
          companyName: "Alexandria Exporting (Preview)",
          accountStatus: "active",
        })
        return
      }
      const isStaff = normalizedId.includes("staff") || normalizedId.includes("admin")
      setPassword("")
      onAuthenticated({
        userId: isStaff ? "usr_preview_staff" : "usr_preview_customer",
        email: normalizedId,
        role: isStaff ? "staff" : "customer_admin",
        firstName: isStaff ? "Karim" : "Mohamed",
        lastName: isStaff ? "Operations" : "Preview",
        status: "active",
        customerId: isStaff ? null : "cust_preview_a",
        companyName: isStaff ? "NileLink Logistics Team" : "Alexandria Exporting (Preview)",
        accountStatus: "active",
      })
      return
    }

    setSubmitting(true)
    try {
      const loginResp = await apiClient.login(identifier.trim(), password)
      setPassword("")

      // Conditional server-enforced login OTP challenge (if enabled by backend policy)
      if (loginResp && loginResp.requiresOtp === true && loginResp.challenge && typeof loginResp.challenge === "object") {
        const raw = loginResp.challenge as Partial<LoginOtpChallenge>
        if (raw.challengeId && raw.purpose === LOGIN_OTP_PURPOSE) {
          onRequireOtp({
            challengeId: raw.challengeId,
            purpose: LOGIN_OTP_PURPOSE,
            channel: raw.channel === "whatsapp" ? "whatsapp" : "email",
            maskedDestination: raw.maskedDestination ?? identifier.trim(),
            expiresAtMs: raw.expiresAtMs ?? Date.now() + 5 * 60 * 1000,
            resendAvailableAtMs:
              raw.resendAvailableAtMs ?? Date.now() + LOGIN_OTP_RESEND_COOLDOWN_SEC * 1000,
            attemptsRemaining: raw.attemptsRemaining ?? 5,
          })
          return
        }
      }

      const me = await apiClient.getAuthMe()
      if (me.user && isAccountSuspendedOrBlocked(me.user.status, me.customer?.accountStatus)) {
        await apiClient.logout().catch(() => undefined)
        setBannerState({
          tone: "danger",
          title: t.signInErrorSuspendedTitle,
          message: t.signInErrorSuspendedBody,
        })
        return
      }

      const session = extractSessionFromAuthMe(me)
      if (!session) {
        setBannerState({ tone: "danger", message: t.signInErrorInvalidCreds })
        return
      }
      onAuthenticated(session)
    } catch (error) {
      const outcome = mapAuthApiErrorToSignInOutcome(error)
      if (outcome.status === "account_suspended") {
        setBannerState({
          tone: "danger",
          title: t.signInErrorSuspendedTitle,
          message: t.signInErrorSuspendedBody,
        })
      } else if (outcome.status === "rate_limited") {
        setBannerState({
          tone: "warning",
          message: outcome.retryAfterSeconds
            ? `${t.signInErrorRateLimited} (${outcome.retryAfterSeconds}s)`
            : t.signInErrorRateLimited,
        })
      } else if (outcome.status === "network_offline") {
        setBannerState({ tone: "warning", message: t.signInErrorOffline })
      } else {
        setBannerState({ tone: "danger", message: t.signInErrorInvalidCreds })
      }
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

  return (
    <ScreenContainer
      resolvedTheme={resolvedTheme}
      header={
        <AppHeader
          title={t.signInTitle}
          locale={locale}
          resolvedTheme={resolvedTheme}
          onBackPress={onBackToGuest}
          trailing={headerTrailing}
        />
      }
    >
      {/* Brand Lockup & Headline */}
      <View style={[styles.brandBlock, { alignItems: rtl ? "flex-end" : "flex-start" }]}>
        <NileLinkBrandLockup resolvedTheme={resolvedTheme} size="md" />
        <AppText variant="h1" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
          {t.signInTitle}
        </AppText>
        <AppText variant="body" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
          {t.signInSubtitle}
        </AppText>
      </View>

      {pendingDestination && (
        <StateBanner
          tone="info"
          message={`${t.workspacePendingLinkNotice} ${pendingDestination.rawUrl}`}
          locale={locale}
          resolvedTheme={resolvedTheme}
        />
      )}

      {bannerState && (
        <StateBanner
          tone={bannerState.tone}
          title={bannerState.title}
          message={bannerState.message}
          locale={locale}
          resolvedTheme={resolvedTheme}
        />
      )}

      {biometricNotice && (
        <StateBanner
          tone={biometricNotice.tone}
          message={biometricNotice.message}
          locale={locale}
          resolvedTheme={resolvedTheme}
        />
      )}

      {biometricBinding && onRequestBiometricUnlock && (
        <AppCard resolvedTheme={resolvedTheme} variant="subtle">
          <AppText variant="bodyStrong" tone="accent" locale={locale} resolvedTheme={resolvedTheme}>
            {t.biometricQuickUnlockTitle}
          </AppText>
          <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} latinDigits>
            {t.biometricQuickUnlockSubtitle}: {biometricBinding.maskedEmail}
          </AppText>
          <AppButton
            label={t.biometricQuickUnlockBtn}
            variant="secondary"
            trailingGlyph="forward"
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={onRequestBiometricUnlock}
          />
        </AppCard>
      )}

      {/* Credentials Form Card */}
      <AppCard resolvedTheme={resolvedTheme} variant="elevated">
        <AppInput
          label={t.signInIdentifierLabel}
          value={identifier}
          onChangeText={(val) => {
            setIdentifier(val)
            if (idError) setIdError(undefined)
          }}
          placeholder={t.signInIdentifierPlaceholder}
          keyboardType="email-address"
          errorText={resolveValidationMessage(idError)}
          locale={locale}
          resolvedTheme={resolvedTheme}
        />

        <AppInput
          label={t.signInPasswordLabel}
          value={password}
          onChangeText={(val) => {
            setPassword(val)
            if (pwError) setPwError(undefined)
          }}
          placeholder={t.signInPasswordPlaceholder}
          secureTextEntry={!showPassword}
          errorText={resolveValidationMessage(pwError)}
          trailingActionLabel={showPassword ? t.signInHidePassword : t.signInShowPassword}
          onTrailingActionPress={() => setShowPassword((prev) => !prev)}
          locale={locale}
          resolvedTheme={resolvedTheme}
        />

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t.signInForgotPassword}
          onPress={onGoToForgotPassword}
          style={[styles.forgotRow, { alignSelf: rtl ? "flex-start" : "flex-end" }]}
        >
          <AppText variant="bodyStrong" tone="accent" locale={locale} resolvedTheme={resolvedTheme}>
            {t.signInForgotPassword}
          </AppText>
        </Pressable>

        <AppButton
          label={submitting ? t.signInSubmittingButton : t.signInSubmitButton}
          variant="primary"
          loading={submitting}
          trailingGlyph="forward"
          locale={locale}
          resolvedTheme={resolvedTheme}
          onPress={() => void handleSubmit()}
        />
      </AppCard>

      {/* Register & Guest Alternative Paths */}
      <AppCard resolvedTheme={resolvedTheme}>
        <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
          {t.signInNoAccountPrompt}
        </AppText>
        <View style={[styles.pairRow, { flexDirection: rowDirection }]}>
          <AppButton
            label={t.workspaceGoToRegister}
            variant="secondary"
            fullWidth={false}
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={onGoToRegister}
            style={styles.flexOne}
          />
          <AppButton
            label={t.workspaceExploreGuest}
            variant="outline"
            fullWidth={false}
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={onBackToGuest}
            style={styles.flexOne}
          />
        </View>
      </AppCard>

      {/* Strictly Local Browser Preview Scenario Tester (Never Shown on Native Builds) */}
      {Platform.OS === "web" && (
        <AppCard resolvedTheme={resolvedTheme} variant="subtle">
          <AppText variant="bodyStrong" tone="accent" locale={locale} resolvedTheme={resolvedTheme}>
            {t.signInPreviewBannerTitle}
          </AppText>
          <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
            {t.signInPreviewBannerBody}
          </AppText>

          <View style={[styles.pairRow, { flexDirection: rowDirection }]}>
            <AppButton
              label={t.signInPreviewDirectCustomer}
              variant="secondary"
              fullWidth={false}
              locale={locale}
              resolvedTheme={resolvedTheme}
              onPress={() =>
                onAuthenticated({
                  userId: "usr_preview_customer",
                  email: "client@alexexport.test",
                  role: "customer_admin",
                  firstName: "Mohamed",
                  lastName: "Preview",
                  status: "active",
                  customerId: "cust_preview_a",
                  companyName: "Alexandria Exporting (Preview)",
                  accountStatus: "active",
                })
              }
              style={styles.flexOne}
            />
            <AppButton
              label={t.signInPreviewOtpFlow}
              variant="primary"
              fullWidth={false}
              locale={locale}
              resolvedTheme={resolvedTheme}
              onPress={() =>
                onRequireOtp(createPreviewOtpChallenge(identifier || "client@alexexport.test"), {
                  userId: "usr_preview_otp",
                  email: identifier.trim() || "client@alexexport.test",
                  role: "customer_admin",
                  firstName: "Mohamed",
                  lastName: "Preview",
                  status: "active",
                  customerId: "cust_preview_a",
                  companyName: "Alexandria Exporting (Preview)",
                  accountStatus: "active",
                })
              }
              style={styles.flexOne}
            />
          </View>

          <View style={[styles.pairRow, { flexDirection: rowDirection }]}>
            <AppButton
              label={t.signInPreviewDirectStaff}
              variant="outline"
              fullWidth={false}
              locale={locale}
              resolvedTheme={resolvedTheme}
              onPress={() =>
                onAuthenticated({
                  userId: "usr_preview_staff",
                  email: "ops@nilelink.test",
                  role: "staff",
                  firstName: "Karim",
                  lastName: "Operations",
                  status: "active",
                  customerId: null,
                  companyName: "NileLink Logistics Team",
                  accountStatus: "active",
                })
              }
              style={styles.flexOne}
            />
            <AppButton
              label={t.signInPreviewSuspended}
              variant="danger"
              fullWidth={false}
              locale={locale}
              resolvedTheme={resolvedTheme}
              onPress={() =>
                setBannerState({
                  tone: "danger",
                  title: t.signInErrorSuspendedTitle,
                  message: t.signInErrorSuspendedBody,
                })
              }
              style={styles.flexOne}
            />
          </View>
        </AppCard>
      )}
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
    alignItems: "flex-start",
  },
  forgotRow: {
    minHeight: LAYOUT.minTouchTarget,
    justifyContent: "center",
  },
  pairRow: {
    gap: SPACING.sm,
  },
  flexOne: {
    flex: 1,
  },
})
