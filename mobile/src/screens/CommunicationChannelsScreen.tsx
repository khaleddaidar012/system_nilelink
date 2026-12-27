/**
 * MOB-028 — Communication Channels (Email & WhatsApp) Screen
 * (Matched to Official Figma `Communication channels` `4:66643`, `4:66703`, `4:66763`, `4:66823`).
 *
 * Guarantees:
 * - Displays Country Dial Code picker (`+20`, `+966`, `+971`, etc.) beside local number,
 *   accepting Arabic-Indic digits (`٠-٩`) and international paste (`+966...`, `0020...`),
 *   emitting a single canonical E.164 value without duplicating country prefixes!
 * - Enforces one unique phone per account: server `409` duplicate rejection NEVER changes
 *   the previous phone number or verification state.
 * - Strictly separates Email & WhatsApp verification: updating WhatsApp sets ONLY
 *   `whatsappVerified: false` (NEVER removes `emailVerified`!), and wrong/cross-channel
 *   OTP codes are strictly rejected!
 */

import React, { useCallback, useEffect, useMemo, useState } from "react"
import {
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native"
import { FigmaBackHeader } from "../components/navigation/GuestHeader"
import { FigmaActionButton } from "../components/navigation/StickyActionBar"
import { BottomSheet, StateBanner, StatusBadge } from "../components/ui"
import { AppIcon } from "../components/ui/AppIcon"
import { AppText } from "../components/ui/AppText"
import { normalizeOtpCodeInput } from "../auth/authSessionCore"
import {
  applyContactChannelUpdateResult,
  COUNTRY_DIAL_OPTIONS,
  createIsolatedWebPreviewChannels,
  normalizeChannelPhoneInput,
  splitPhoneIntoDialAndLocal,
  validateEmailChannelUpdate,
  validateWhatsappChannelUpdate,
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

export type ChannelsPreviewSim = "normal" | "duplicate_phone"

export interface CommunicationChannelsScreenProps {
  apiClient: NileLinkMobileApiClient
  previewSim?: ChannelsPreviewSim
  locale: AppLocale
  themeMode: ThemeMode
  resolvedTheme: ResolvedTheme
  onChangeLocale: (locale: AppLocale) => void
  onChangeThemeMode: (mode: ThemeMode) => void
  onBack: () => void
  onSessionExpired?: () => void
}

const PREVIEW_TAKEN_PHONE = "+966559998877"
const PREVIEW_EMAIL_CODE = "112233"
const PREVIEW_WHATSAPP_CODE = "445566"

export function CommunicationChannelsScreen({
  apiClient,
  previewSim = "normal",
  locale,
  resolvedTheme,
  onChangeLocale,
  onChangeThemeMode,
  onBack,
  onSessionExpired,
}: CommunicationChannelsScreenProps) {
  const palette = getPalette(resolvedTheme)
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"
  const textAlign = rtl ? "right" : "left"
  const ar = locale === "ar"

  const [status, setStatus] = useState<SecurityChannelStatus>(() =>
    createIsolatedWebPreviewChannels(locale),
  )
  const [refreshing, setRefreshing] = useState(false)

  // Email independent update & OTP state
  const [editingEmail, setEditingEmail] = useState(false)
  const [nextEmail, setNextEmail] = useState("")
  const [emailOtp, setEmailOtp] = useState("")
  const [emailBusy, setEmailBusy] = useState(false)
  const [emailError, setEmailError] = useState<string | null>(null)
  const [emailInfo, setEmailInfo] = useState<string | null>(null)

  // WhatsApp independent update & OTP state (Country Dial + Local input)
  const initialSplit = useMemo(() => splitPhoneIntoDialAndLocal("+201001234567"), [])
  const [editingWhatsapp, setEditingWhatsapp] = useState(previewSim === "duplicate_phone")
  const [dialCode, setDialCode] = useState(
    previewSim === "duplicate_phone" ? "+966" : initialSplit.dialCode,
  )
  const [localPhoneInput, setLocalPhoneInput] = useState(
    previewSim === "duplicate_phone" ? "559998877" : "",
  )
  const [dialSheetOpen, setDialSheetOpen] = useState(false)
  const [whatsappOtp, setWhatsappOtp] = useState("")
  const [whatsappBusy, setWhatsappBusy] = useState(false)
  const [whatsappError, setWhatsappError] = useState<string | null>(null)
  const [whatsappInfo, setWhatsappInfo] = useState<string | null>(null)

  const loadServerStatus = useCallback(
    async (opts: { isRefresh?: boolean } = {}) => {
      if (opts.isRefresh) setRefreshing(true)
      if (Platform.OS === "web") {
        await new Promise((r) => setTimeout(r, 120))
        setRefreshing(false)
        return
      }
      try {
        const res = await apiClient.getVerificationStatus()
        const loaded: SecurityChannelStatus = {
          email: res.email || "",
          phone: res.phone || "",
          emailVerified: Boolean(res.emailVerified),
          whatsappVerified: Boolean(res.whatsappVerified),
          firstName: res.firstName || "",
          lastName: res.lastName || "",
        }
        setStatus(loaded)
        const sp = splitPhoneIntoDialAndLocal(loaded.phone)
        setDialCode(sp.dialCode)
      } catch (err) {
        if (err instanceof NileLinkApiError && err.code === "session_expired") {
          onSessionExpired?.()
        }
      } finally {
        setRefreshing(false)
      }
    },
    [apiClient, onSessionExpired],
  )

  useEffect(() => {
    void loadServerStatus()
  }, [loadServerStatus])

  const liveNormalizedPhone = useMemo(
    () => normalizeChannelPhoneInput({ dialCode, rawLocalOrPasted: localPhoneInput }),
    [dialCode, localPhoneInput],
  )

  const activeDialMeta = useMemo(
    () => COUNTRY_DIAL_OPTIONS.find((c) => c.dial === dialCode) ?? COUNTRY_DIAL_OPTIONS[0]!,
    [dialCode],
  )

  const handlePhoneInputChange = (raw: string) => {
    setWhatsappError(null)
    // Auto-update country dial picker when user pastes an international number (`+966...`, `0020...`)
    const trimmed = raw.trim()
    if (trimmed.startsWith("+") || trimmed.startsWith("00")) {
      const norm = normalizeChannelPhoneInput({ dialCode, rawLocalOrPasted: trimmed })
      if (norm.dialCode !== dialCode && COUNTRY_DIAL_OPTIONS.some((c) => c.dial === norm.dialCode)) {
        setDialCode(norm.dialCode)
        setLocalPhoneInput(norm.localNumber)
        return
      }
    }
    setLocalPhoneInput(raw)
  }

  const handleSubmitEmailUpdate = async () => {
    setEmailError(null)
    setEmailInfo(null)
    const check = validateEmailChannelUpdate(nextEmail, status.email, locale)
    if (!check.valid) {
      setEmailError(check.error)
      return
    }
    setEmailBusy(true)
    try {
      if (Platform.OS === "web") {
        await new Promise((r) => setTimeout(r, 220))
        setStatus((prev) =>
          applyContactChannelUpdateResult(prev, {
            ok: true,
            channel: "email",
            newValue: check.normalizedEmail,
          }),
        )
        setEditingEmail(false)
        setNextEmail("")
        setEmailOtp("")
        setEmailInfo(
          ar
            ? `تم تحديث البريد إلى ${check.normalizedEmail} وأصبح غير موثّق حتى تأكيد الرمز (كود المعاينة: ${PREVIEW_EMAIL_CODE}). لم يتأثر توثيق واتساب.`
            : `Email updated to ${check.normalizedEmail} (unverified until confirmed; preview OTP: ${PREVIEW_EMAIL_CODE}). WhatsApp verification unchanged.`,
        )
        return
      }

      const res = await apiClient.updateContactChannel({
        channel: "email",
        newValue: check.normalizedEmail,
      })
      setStatus((prev) =>
        applyContactChannelUpdateResult(prev, {
          ok: true,
          channel: "email",
          newValue: res.newValue || check.normalizedEmail,
        }),
      )
      setEditingEmail(false)
      setNextEmail("")
      setEmailOtp("")
      setEmailInfo(
        ar
          ? "تم تحديث البريد وإرسال رمز تحقق من 6 أرقام. أدخل الرمز لإعادة التوثيق."
          : "Email updated and a 6-digit verification code was sent.",
      )
    } catch (err) {
      setEmailError(
        err instanceof NileLinkApiError && err.serverMessage
          ? err.serverMessage
          : ar
            ? "تعذر تحديث البريد الإلكتروني (قد يكون مستخدمًا لحساب آخر). بقي بريدك السابق دون تغيير."
            : "Could not update email (may already be registered). Previous email unchanged.",
      )
    } finally {
      setEmailBusy(false)
    }
  }

  const handleVerifyEmailOtp = async () => {
    setEmailError(null)
    setEmailInfo(null)
    const clean = normalizeOtpCodeInput(emailOtp)
    if (clean.length !== 6) {
      setEmailError(ar ? "أدخل رمز التحقق المكوّن من 6 أرقام." : "Enter the 6-digit verification code.")
      return
    }
    setEmailBusy(true)
    try {
      if (Platform.OS === "web") {
        await new Promise((r) => setTimeout(r, 200))
        if (clean !== PREVIEW_EMAIL_CODE) {
          setEmailError(
            ar
              ? "رمز البريد الإلكتروني غير صحيح أو يخص قناة أخرى."
              : "Invalid email verification code.",
          )
          return
        }
        setStatus((prev) => ({ ...prev, emailVerified: true }))
        setEmailOtp("")
        setEmailInfo(ar ? "تم توثيق البريد الإلكتروني بنجاح." : "Email verified successfully.")
        return
      }

      const res = await apiClient.verifyChannelOtp({ channel: "email", code: clean })
      setStatus((prev) => ({
        ...prev,
        emailVerified: Boolean(res.emailVerified),
        whatsappVerified: Boolean(res.whatsappVerified),
      }))
      setEmailOtp("")
      setEmailInfo(ar ? "تم توثيق البريد الإلكتروني بنجاح." : "Email verified successfully.")
    } catch (err) {
      setEmailError(
        err instanceof NileLinkApiError && err.serverMessage
          ? err.serverMessage
          : ar
            ? "رمز التحقق غير صحيح أو منتهي الصلاحية."
            : "Invalid or expired verification code.",
      )
    } finally {
      setEmailBusy(false)
    }
  }

  const handleSubmitWhatsappUpdate = async () => {
    setWhatsappError(null)
    setWhatsappInfo(null)
    const check = validateWhatsappChannelUpdate({
      dialCode,
      rawInput: localPhoneInput,
      currentPhone: status.phone,
      locale,
    })
    if (!check.valid) {
      setWhatsappError(check.error)
      return
    }

    setWhatsappBusy(true)
    try {
      if (Platform.OS === "web") {
        await new Promise((r) => setTimeout(r, 240))
        if (previewSim === "duplicate_phone" || check.canonicalE164 === PREVIEW_TAKEN_PHONE) {
          setStatus((prev) =>
            applyContactChannelUpdateResult(prev, {
              ok: false,
              error: "Duplicate phone",
            }),
          )
          setWhatsappError(
            ar
              ? "رفض الخادم (409): هذا الرقم مسجل بالفعل لحساب آخر. بقي رقمك السابق كما هو دون أي تغيير."
              : "Server rejected (409): This phone number is already registered by another account. Your previous number was NOT changed.",
          )
          return
        }
        setStatus((prev) =>
          applyContactChannelUpdateResult(prev, {
            ok: true,
            channel: "whatsapp",
            newValue: check.canonicalE164,
          }),
        )
        setEditingWhatsapp(false)
        setLocalPhoneInput("")
        setWhatsappOtp("")
        setWhatsappInfo(
          ar
            ? `تم حفظ الرقم الموحد ${check.canonicalE164} مرة واحدة وهو غير موثّق الآن حتى إتمام التحقق (كود المعاينة: ${PREVIEW_WHATSAPP_CODE}). لم يتأثر توثيق البريد الإلكتروني.`
            : `Saved single normalized number ${check.canonicalE164} as unverified until confirmed (preview OTP: ${PREVIEW_WHATSAPP_CODE}). Email verification remains untouched.`,
        )
        return
      }

      const res = await apiClient.updateContactChannel({
        channel: "whatsapp",
        newValue: check.canonicalE164,
      })
      setStatus((prev) =>
        applyContactChannelUpdateResult(prev, {
          ok: true,
          channel: "whatsapp",
          newValue: res.newValue || check.canonicalE164,
        }),
      )
      setEditingWhatsapp(false)
      setLocalPhoneInput("")
      setWhatsappOtp("")
      setWhatsappInfo(
        ar
          ? `تم تحديث رقم الواتساب إلى ${res.newValue || check.canonicalE164} وأصبح غير موثّق حتى إدخال رمز التحقق.`
          : `WhatsApp updated to ${res.newValue || check.canonicalE164} (unverified until confirmed).`,
      )
    } catch (err) {
      setWhatsappError(
        err instanceof NileLinkApiError && err.serverMessage
          ? err.serverMessage
          : ar
            ? "تعذر تحديث رقم الواتساب (الرقم مستخدم لحساب آخر أو غير صالح). بقي رقمك السابق كما هو."
            : "Could not update WhatsApp number. Previous number remains unchanged.",
      )
    } finally {
      setWhatsappBusy(false)
    }
  }

  const handleVerifyWhatsappOtp = async () => {
    setWhatsappError(null)
    setWhatsappInfo(null)
    const clean = normalizeOtpCodeInput(whatsappOtp)
    if (clean.length !== 6) {
      setWhatsappError(ar ? "أدخل رمز الواتساب المكوّن من 6 أرقام." : "Enter the 6-digit WhatsApp code.")
      return
    }
    setWhatsappBusy(true)
    try {
      if (Platform.OS === "web") {
        await new Promise((r) => setTimeout(r, 200))
        if (clean !== PREVIEW_WHATSAPP_CODE) {
          setWhatsappError(
            ar
              ? "رمز الواتساب غير صحيح — لا يمكن استخدام رمز البريد أو رمز خاطئ."
              : "Invalid WhatsApp code — cross-channel or wrong codes are rejected.",
          )
          return
        }
        setStatus((prev) => ({ ...prev, whatsappVerified: true }))
        setWhatsappOtp("")
        setWhatsappInfo(ar ? "تم توثيق رقم الواتساب بنجاح." : "WhatsApp verified successfully.")
        return
      }

      const res = await apiClient.verifyChannelOtp({ channel: "whatsapp", code: clean })
      setStatus((prev) => ({
        ...prev,
        emailVerified: Boolean(res.emailVerified),
        whatsappVerified: Boolean(res.whatsappVerified),
      }))
      setWhatsappOtp("")
      setWhatsappInfo(ar ? "تم توثيق رقم الواتساب بنجاح." : "WhatsApp verified successfully.")
    } catch (err) {
      setWhatsappError(
        err instanceof NileLinkApiError && err.serverMessage
          ? err.serverMessage
          : ar
            ? "رمز التحقق غير صحيح أو منتهي الصلاحية."
            : "Invalid or expired verification code.",
      )
    } finally {
      setWhatsappBusy(false)
    }
  }

  return (
    <View style={[styles.root, { backgroundColor: palette.canvas }]}>
      <FigmaBackHeader
        title={ar ? "قنوات التواصل" : "Communication channels"}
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
            ? "توثيق مستقل للبريد والواتساب · رقم واحد فريد لكل حساب"
            : "Independent Email & WhatsApp verification · One unique number per account"}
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
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void loadServerStatus({ isRefresh: true })}
            tintColor={palette.accent}
          />
        }
      >
        {/* ── CHANNEL 1: WHATSAPP NUMBER (Country Dial Code + Local + Paste + Arabic Digits) ── */}
        <View
          style={[
            styles.card,
            {
              backgroundColor: palette.card,
              borderColor: status.whatsappVerified ? palette.positive : palette.border,
            },
          ]}
        >
          <View style={[styles.rowBetween, { flexDirection: rowDirection }]}>
            <View style={[styles.inlineRow, { flexDirection: rowDirection }]}>
              <View
                style={[
                  styles.iconTile,
                  {
                    backgroundColor: status.whatsappVerified
                      ? palette.positiveSoft
                      : palette.warningSoft,
                  },
                ]}
              >
                <AppIcon
                  name="whatsapp"
                  size={18}
                  color={status.whatsappVerified ? palette.positive : palette.warning}
                />
              </View>
              <View>
                <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                  {ar ? "رقم الواتساب" : "WhatsApp number"}
                </AppText>
                <AppText variant="mono" tone="secondary" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                  {status.phone || (ar ? "غير مسجل" : "Not set")}
                </AppText>
              </View>
            </View>
            <StatusBadge
              label={
                status.whatsappVerified
                  ? ar
                    ? "موثّق"
                    : "Verified"
                  : ar
                    ? "غير موثّق"
                    : "Unverified"
              }
              tone={status.whatsappVerified ? "positive" : "warning"}
              locale={locale}
              resolvedTheme={resolvedTheme}
            />
          </View>

          {whatsappError ? (
            <StateBanner
              tone="danger"
              message={whatsappError}
              locale={locale}
              resolvedTheme={resolvedTheme}
            />
          ) : null}

          {whatsappInfo ? (
            <StateBanner
              tone="info"
              message={whatsappInfo}
              locale={locale}
              resolvedTheme={resolvedTheme}
            />
          ) : null}

          {/* Independent WhatsApp OTP Confirmation when unverified */}
          {!status.whatsappVerified && !editingWhatsapp ? (
            <View style={styles.verifyBox}>
              <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                {ar
                  ? "أدخل رمز التحقق المكوّن من 6 أرقام لتوثيق رقم الواتساب الجديد:"
                  : "Enter the 6-digit verification code to verify your new WhatsApp number:"}
              </AppText>
              <View style={[styles.otpRow, { flexDirection: rowDirection }]}>
                <View
                  style={[
                    styles.inputBox,
                    styles.flexOne,
                    { backgroundColor: palette.surface, borderColor: palette.borderStrong },
                  ]}
                >
                  <TextInput
                    value={whatsappOtp}
                    onChangeText={(v) => setWhatsappOtp(normalizeOtpCodeInput(v))}
                    keyboardType="number-pad"
                    maxLength={6}
                    placeholder={ar ? "رمز من 6 أرقام" : "6-digit code"}
                    placeholderTextColor={palette.textTertiary}
                    style={[styles.textInput, { color: palette.textPrimary, textAlign }]}
                  />
                </View>
                <FigmaActionButton
                  label={ar ? "تأكيد" : "Verify"}
                  variant="primary"
                  loading={whatsappBusy}
                  disabled={whatsappOtp.length !== 6 || whatsappBusy}
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                  onPress={() => void handleVerifyWhatsappOtp()}
                />
              </View>
            </View>
          ) : null}

          {editingWhatsapp ? (
            <View style={styles.editBlock}>
              <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                {ar
                  ? "اختر مفتاح الدولة وأدخل الرقم (يقبل الأرقام العربية ٠-٩ واللصق الدولي مثل +966... أو 0020...)"
                  : "Select country dial code and enter number (accepts Arabic digits & international paste like +966... or 0020...)"}
              </AppText>

              {/* Country Dial Code beside Local Number */}
              <View style={[styles.phoneRow, { flexDirection: "row" }]}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setDialSheetOpen(true)}
                  style={[
                    styles.dialSelector,
                    { backgroundColor: palette.surface, borderColor: palette.borderStrong },
                  ]}
                >
                  <AppText variant="mono" tone="primary" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                    {activeDialMeta.code} {activeDialMeta.dial}
                  </AppText>
                  <AppIcon name="chevron-down" size={15} color={palette.textTertiary} />
                </Pressable>

                <View
                  style={[
                    styles.inputBox,
                    styles.flexOne,
                    { backgroundColor: palette.surface, borderColor: palette.borderStrong },
                  ]}
                >
                  <TextInput
                    value={localPhoneInput}
                    onChangeText={handlePhoneInputChange}
                    keyboardType="phone-pad"
                    placeholder={dialCode === "+966" ? "55 123 4567" : "100 123 4567"}
                    placeholderTextColor={palette.textTertiary}
                    style={[styles.textInput, { color: palette.textPrimary, textAlign: "left" }]}
                  />
                </View>
              </View>

              {/* Single canonical E.164 preview */}
              {localPhoneInput.trim().length > 0 ? (
                <View
                  style={[
                    styles.canonicalPreview,
                    {
                      flexDirection: rowDirection,
                      backgroundColor: palette.surface,
                      borderColor: liveNormalizedPhone.isValid ? palette.positive : palette.border,
                    },
                  ]}
                >
                  <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                    {ar ? "الرقم الموحد المحفوظ:" : "Single normalized E.164:"}
                  </AppText>
                  <AppText
                    variant="mono"
                    tone={liveNormalizedPhone.isValid ? "positive" : "danger"}
                    locale="en"
                    resolvedTheme={resolvedTheme}
                    latinDigits
                  >
                    {liveNormalizedPhone.e164 || "—"}
                  </AppText>
                </View>
              ) : null}

              <View style={[styles.actionPair, { flexDirection: rowDirection }]}>
                <View style={styles.flexOne}>
                  <FigmaActionButton
                    label={ar ? "حفظ الرقم وإرسال رمز التوثيق" : "Save number & send code"}
                    variant="primary"
                    loading={whatsappBusy}
                    disabled={!liveNormalizedPhone.isValid || whatsappBusy}
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    onPress={() => void handleSubmitWhatsappUpdate()}
                  />
                </View>
                <FigmaActionButton
                  label={ar ? "إلغاء" : "Cancel"}
                  variant="secondary"
                  disabled={whatsappBusy}
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                  onPress={() => {
                    setEditingWhatsapp(false)
                    setWhatsappError(null)
                  }}
                />
              </View>
            </View>
          ) : (
            <FigmaActionButton
              label={ar ? "تغيير رقم الواتساب" : "Change WhatsApp number"}
              variant="secondary"
              locale={locale}
              resolvedTheme={resolvedTheme}
              onPress={() => {
                setEditingWhatsapp(true)
                setWhatsappError(null)
                setWhatsappInfo(null)
              }}
            />
          )}
        </View>

        {/* ── CHANNEL 2: BUSINESS EMAIL (Strictly Independent from WhatsApp!) ── */}
        <View
          style={[
            styles.card,
            {
              backgroundColor: palette.card,
              borderColor: status.emailVerified ? palette.positive : palette.border,
            },
          ]}
        >
          <View style={[styles.rowBetween, { flexDirection: rowDirection }]}>
            <View style={[styles.inlineRow, { flexDirection: rowDirection }]}>
              <View
                style={[
                  styles.iconTile,
                  {
                    backgroundColor: status.emailVerified
                      ? palette.positiveSoft
                      : palette.warningSoft,
                  },
                ]}
              >
                <AppIcon
                  name="send"
                  size={18}
                  color={status.emailVerified ? palette.positive : palette.warning}
                />
              </View>
              <View style={styles.flexOne}>
                <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                  {ar ? "البريد الإلكتروني" : "Business email"}
                </AppText>
                <AppText
                  variant="caption"
                  tone="secondary"
                  locale="en"
                  resolvedTheme={resolvedTheme}
                  latinDigits
                  numberOfLines={1}
                  style={{ textAlign }}
                >
                  {status.email || "—"}
                </AppText>
              </View>
            </View>
            <StatusBadge
              label={
                status.emailVerified
                  ? ar
                    ? "موثّق"
                    : "Verified"
                  : ar
                    ? "غير موثّق"
                    : "Unverified"
              }
              tone={status.emailVerified ? "positive" : "warning"}
              locale={locale}
              resolvedTheme={resolvedTheme}
            />
          </View>

          {emailError ? (
            <StateBanner
              tone="danger"
              message={emailError}
              locale={locale}
              resolvedTheme={resolvedTheme}
            />
          ) : null}

          {emailInfo ? (
            <StateBanner
              tone="info"
              message={emailInfo}
              locale={locale}
              resolvedTheme={resolvedTheme}
            />
          ) : null}

          {/* Independent Email OTP Confirmation when unverified */}
          {!status.emailVerified && !editingEmail ? (
            <View style={styles.verifyBox}>
              <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                {ar
                  ? "أدخل رمز التحقق المرسل إلى بريدك الإلكتروني:"
                  : "Enter the 6-digit code sent to your new email:"}
              </AppText>
              <View style={[styles.otpRow, { flexDirection: rowDirection }]}>
                <View
                  style={[
                    styles.inputBox,
                    styles.flexOne,
                    { backgroundColor: palette.surface, borderColor: palette.borderStrong },
                  ]}
                >
                  <TextInput
                    value={emailOtp}
                    onChangeText={(v) => setEmailOtp(normalizeOtpCodeInput(v))}
                    keyboardType="number-pad"
                    maxLength={6}
                    placeholder={ar ? "رمز من 6 أرقام" : "6-digit code"}
                    placeholderTextColor={palette.textTertiary}
                    style={[styles.textInput, { color: palette.textPrimary, textAlign }]}
                  />
                </View>
                <FigmaActionButton
                  label={ar ? "تأكيد" : "Verify"}
                  variant="primary"
                  loading={emailBusy}
                  disabled={emailOtp.length !== 6 || emailBusy}
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                  onPress={() => void handleVerifyEmailOtp()}
                />
              </View>
            </View>
          ) : null}

          {editingEmail ? (
            <View style={styles.editBlock}>
              <View
                style={[
                  styles.inputBox,
                  { backgroundColor: palette.surface, borderColor: palette.borderStrong },
                ]}
              >
                <TextInput
                  value={nextEmail}
                  onChangeText={(v) => {
                    setNextEmail(v)
                    if (emailError) setEmailError(null)
                  }}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  placeholder="name@company.com"
                  placeholderTextColor={palette.textTertiary}
                  style={[styles.textInput, { color: palette.textPrimary, textAlign: "left" }]}
                />
              </View>
              <View style={[styles.actionPair, { flexDirection: rowDirection }]}>
                <View style={styles.flexOne}>
                  <FigmaActionButton
                    label={ar ? "حفظ البريد وإرسال الرمز" : "Save email & send code"}
                    variant="primary"
                    loading={emailBusy}
                    disabled={!nextEmail.trim() || emailBusy}
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    onPress={() => void handleSubmitEmailUpdate()}
                  />
                </View>
                <FigmaActionButton
                  label={ar ? "إلغاء" : "Cancel"}
                  variant="secondary"
                  disabled={emailBusy}
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                  onPress={() => {
                    setEditingEmail(false)
                    setEmailError(null)
                  }}
                />
              </View>
            </View>
          ) : (
            <FigmaActionButton
              label={ar ? "تغيير البريد الإلكتروني" : "Change email address"}
              variant="secondary"
              locale={locale}
              resolvedTheme={resolvedTheme}
              onPress={() => {
                setEditingEmail(true)
                setEmailError(null)
                setEmailInfo(null)
              }}
            />
          )}
        </View>
      </ScrollView>

      {/* Country Dial Code Bottom Sheet (Egypt, Saudi Arabia, UAE & Global) */}
      <BottomSheet
        visible={dialSheetOpen}
        title={ar ? "اختر مفتاح الدولة" : "Select country dial code"}
        locale={locale}
        resolvedTheme={resolvedTheme}
        onClose={() => setDialSheetOpen(false)}
      >
        <ScrollView style={styles.dialList} showsVerticalScrollIndicator={false}>
          {COUNTRY_DIAL_OPTIONS.map((opt) => {
            const active = opt.dial === dialCode
            return (
              <Pressable
                key={opt.code}
                accessibilityRole="button"
                onPress={() => {
                  setDialCode(opt.dial)
                  setDialSheetOpen(false)
                }}
                style={[
                  styles.dialRow,
                  {
                    flexDirection: rowDirection,
                    backgroundColor: active ? palette.accentSoft : "transparent",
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
                  {ar ? opt.ar : opt.en}
                </AppText>
                <AppText variant="mono" tone={active ? "accent" : "secondary"} locale="en" resolvedTheme={resolvedTheme} latinDigits>
                  {opt.dial}
                </AppText>
              </Pressable>
            )
          })}
        </ScrollView>
      </BottomSheet>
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
  card: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 15,
    gap: 12,
  },
  rowBetween: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  inlineRow: {
    flex: 1,
    alignItems: "center",
    gap: 10,
  },
  iconTile: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  verifyBox: {
    gap: 8,
  },
  otpRow: {
    alignItems: "center",
    gap: 8,
  },
  editBlock: {
    gap: 10,
  },
  phoneRow: {
    alignItems: "center",
    gap: 8,
  },
  dialSelector: {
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
    justifyContent: "center",
  },
  textInput: {
    fontSize: 14,
    paddingVertical: 10,
  },
  canonicalPreview: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  actionPair: {
    alignItems: "center",
    gap: 8,
  },
  dialList: {
    maxHeight: 340,
  },
  dialRow: {
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 8,
    alignItems: "center",
    justifyContent: "space-between",
  },
  flexOne: {
    flex: 1,
  },
})
