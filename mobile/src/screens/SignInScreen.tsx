/**
 * MOB-005 — Sign In Screen (100% Pixel-Faithful to Figma `4:54267`).
 *
 * Exact Figma structure:
 * - Clean direct-on-canvas layout (`px: 16, gap: 16`, zero cluttered debug boxes)
 * - NileLink logo lockup (`40x40` mark)
 * - 32px Headline `مرحبًا بعودتك` / `Welcome back` + 16px Subtitle
 * - Direct flat inputs: Email/Username & Password with inline Lucide `Eye`/`EyeOff`
 * - Accent text link: `نسيت كلمة المرور؟` / `Forgot password?`
 * - Primary CTA: `تسجيل الدخول` / `Sign in`
 * - `─── أو ───` divider + Secondary Face ID button (`الدخول بالتعرّف على الوجه` + `ScanFace`)
 * - Bottom centered language switcher (`[Globe] English · العربية`)
 */

import React, { useState } from "react"
import { Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native"
import { NileLinkBrandLockup } from "../components/brand/NileLinkBrandLockup"
import { FigmaActionButton } from "../components/navigation/StickyActionBar"
import { AppIcon } from "../components/ui/AppIcon"
import { AppText } from "../components/ui/AppText"
import { LegalLinksFooter } from "../components/ui/LegalLinksFooter"
import { StateBanner } from "../components/ui/StateBanner"
import type { LegalPageKey } from "../portal/legalPagesCore"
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
  onOpenLegalPage?: (page: LegalPageKey) => void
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
  resolvedTheme,
  pendingDestination,
  biometricBinding = null,
  biometricNotice = null,
  onChangeLocale,
  onBackToGuest,
  onGoToForgotPassword,
  onOpenLegalPage,
  onRequestBiometricUnlock,
  onAuthenticated,
  onRequireOtp,
}: SignInScreenProps) {
  const palette = getPalette(resolvedTheme)
  const t = TRANSLATIONS[locale]
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"
  const textAlign = rtl ? "right" : "left"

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

    // Isolated local browser preview: zero real credentials sent to production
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

  return (
    <View style={[styles.root, { backgroundColor: palette.canvas }]}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Top Logo Row */}
        <View style={[styles.logoRow, { flexDirection: rowDirection }]}>
          <Pressable accessibilityRole="button" onPress={onBackToGuest}>
            <NileLinkBrandLockup resolvedTheme={resolvedTheme} size="sm" />
          </Pressable>
          <View style={styles.flexOne} />
        </View>

        {/* Headline & Subtitle */}
        <View style={styles.headingBlock}>
          <AppText
            variant="display"
            tone="primary"
            locale={locale}
            resolvedTheme={resolvedTheme}
            style={styles.headline}
          >
            {locale === "ar" ? "مرحبًا بعودتك" : "Welcome back"}
          </AppText>
          <AppText
            variant="body"
            tone="secondary"
            locale={locale}
            resolvedTheme={resolvedTheme}
            style={styles.subtitle}
          >
            {locale === "ar"
              ? "سجّل الدخول لمتابعة شحناتك وعروض الأسعار والفواتير."
              : "Sign in to follow your shipments, quotes and invoices."}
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

        {/* Email / Username Input */}
        <View style={styles.field}>
          <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
            {locale === "ar" ? "البريد الإلكتروني أو اسم المستخدم" : "Email or username"}
          </AppText>
          <View
            style={[
              styles.inputBox,
              {
                backgroundColor: palette.card,
                borderColor: idError ? palette.danger : palette.borderStrong,
              },
            ]}
          >
            <TextInput
              value={identifier}
              onChangeText={(val) => {
                setIdentifier(val)
                if (idError) setIdError(undefined)
              }}
              placeholder="name@company.com"
              placeholderTextColor={palette.textTertiary}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              style={[styles.textInput, { color: palette.textPrimary, textAlign }]}
            />
          </View>
          {idError ? (
            <AppText variant="caption" tone="danger" locale={locale} resolvedTheme={resolvedTheme}>
              {resolveValidationMessage(idError)}
            </AppText>
          ) : null}
        </View>

        {/* Password Input with Inline Eye Toggle */}
        <View style={styles.field}>
          <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
            {locale === "ar" ? "كلمة المرور" : "Password"}
          </AppText>
          <View
            style={[
              styles.inputBox,
              {
                flexDirection: rowDirection,
                backgroundColor: palette.card,
                borderColor: pwError ? palette.danger : palette.borderStrong,
              },
            ]}
          >
            <TextInput
              value={password}
              onChangeText={(val) => {
                setPassword(val)
                if (pwError) setPwError(undefined)
              }}
              placeholder="••••••••••"
              placeholderTextColor={palette.textTertiary}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoCorrect={false}
              style={[styles.textInput, { color: palette.textPrimary, textAlign }]}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={showPassword ? t.signInHidePassword : t.signInShowPassword}
              onPress={() => setShowPassword((p) => !p)}
              style={styles.eyeBtn}
            >
              <AppIcon
                name={showPassword ? "eye-off" : "eye"}
                size={18}
                color={palette.textSecondary}
              />
            </Pressable>
          </View>
          {pwError ? (
            <AppText variant="caption" tone="danger" locale={locale} resolvedTheme={resolvedTheme}>
              {resolveValidationMessage(pwError)}
            </AppText>
          ) : null}
        </View>

        {/* Forgot Password Link */}
        <Pressable
          accessibilityRole="button"
          onPress={onGoToForgotPassword}
          style={[styles.forgotBtn, { alignSelf: rtl ? "flex-start" : "flex-end" }]}
        >
          <AppText variant="bodyStrong" tone="accent" locale={locale} resolvedTheme={resolvedTheme}>
            {locale === "ar" ? "نسيت كلمة المرور؟" : "Forgot password?"}
          </AppText>
        </Pressable>

        {/* Primary Sign In CTA */}
        <FigmaActionButton
          label={submitting ? t.signInSubmittingButton : locale === "ar" ? "تسجيل الدخول" : "Sign in"}
          variant="primary"
          loading={submitting}
          locale={locale}
          resolvedTheme={resolvedTheme}
          onPress={() => void handleSubmit()}
        />

        {/* Divider: أو / or */}
        <View style={styles.dividerRow}>
          <View style={[styles.dividerLine, { backgroundColor: palette.border }]} />
          <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme}>
            {locale === "ar" ? "أو" : "or"}
          </AppText>
          <View style={[styles.dividerLine, { backgroundColor: palette.border }]} />
        </View>

        {/* Face ID Secondary Button */}
        <FigmaActionButton
          label={
            locale === "ar"
              ? "الدخول بالتعرّف على الوجه"
              : "Sign in with Face ID"
          }
          variant="secondary"
          icon="scan-face"
          locale={locale}
          resolvedTheme={resolvedTheme}
          onPress={() => {
            if (biometricBinding && onRequestBiometricUnlock) {
              onRequestBiometricUnlock()
            } else if (onRequestBiometricUnlock) {
              onRequestBiometricUnlock()
            }
          }}
        />

        {/* Bottom Centered Language Switcher */}
        <Pressable
          accessibilityRole="button"
          onPress={() => onChangeLocale(locale === "ar" ? "en" : "ar")}
          style={[styles.langFooter, { flexDirection: rowDirection }]}
        >
          <AppIcon name="globe" size={16} color={palette.textSecondary} />
          <AppText variant="body" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
            {"English  ·  العربية"}
          </AppText>
        </Pressable>

        {onOpenLegalPage ? (
          <LegalLinksFooter
            locale={locale}
            resolvedTheme={resolvedTheme}
            onOpenLegalPage={onOpenLegalPage}
          />
        ) : null}
      </ScrollView>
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
    paddingBottom: 28,
    gap: 16,
  },
  logoRow: {
    alignItems: "center",
    paddingVertical: 12,
  },
  flexOne: {
    flex: 1,
  },
  headingBlock: {
    gap: 8,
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
    paddingVertical: 11,
  },
  eyeBtn: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  forgotBtn: {
    minHeight: 34,
    justifyContent: "center",
  },
  dividerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  dividerLine: {
    flex: 1,
    height: 1,
  },
  langFooter: {
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 8,
  },
})
