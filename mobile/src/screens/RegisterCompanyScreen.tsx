/**
 * MOB-011 — 3-Step Company & Administrator Registration Screen
 * (Aligned to Official NileLink Figma: `Register · Company`, `Register · Administrator`, `Register · Password`).
 *
 * - Step 1: Company Name, Commercial Register #, Tax Card #, Industry, Country, City.
 * - Step 2: First Name, Last Name, Email, International WhatsApp/Phone (searchable country dial
 *   sheet + Arabic digit normalization + single E.164 normalization), optional Username.
 * - Step 3: Password & Confirm (5-rule server complexity checklist), Review Summary with jump
 *   back to Step 1 / Step 2, Terms acceptance, and single-flight `POST /api/auth/register`.
 * - Preserves normal fields across back-navigation & safe draft storage while NEVER saving
 *   passwords in drafts, and maps duplicate email/phone/tax/CR/username errors to the exact field.
 */

import React, { useEffect, useMemo, useRef, useState } from "react"
import { Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native"
import { FigmaBackHeader } from "../components/navigation/GuestHeader"
import { FigmaActionButton, StickyActionBar } from "../components/navigation/StickyActionBar"
import { BottomSheet, StateBanner } from "../components/ui"
import { AppIcon } from "../components/ui/AppIcon"
import { AppText } from "../components/ui/AppText"
import { LegalLinksFooter } from "../components/ui/LegalLinksFooter"
import type { LegalPageKey } from "../portal/legalPagesCore"
import type { AuthenticatedSessionRecord } from "../auth/authSessionCore"
import {
  COUNTRY_DIAL_OPTIONS,
  normalizeResetPhoneInput,
} from "../auth/passwordResetCore"
import {
  applyGuestQuotePrefillToState,
  buildRegisterApiPayload,
  createInitialRegistrationState,
  evaluateRegistrationPassword,
  mapRegistrationServerError,
  normalizeLatinDigits,
  REGISTRATION_COUNTRIES,
  REGISTRATION_INDUSTRIES,
  validateRegistrationStep,
  type RegistrationFieldName,
  type RegistrationFormState,
  type RegistrationStep,
  type RegistrationValidationErrorCode,
} from "../auth/registrationCore"
import {
  clearSafeRegistrationDraft,
  loadSafeRegistrationDraft,
  saveSafeRegistrationDraft,
} from "../auth/registrationDraftStorage"
import type { GuestRegistrationPrefill } from "../guest/quickQuoteCore"
import { isRtlLocale, TRANSLATIONS, type AppLocale } from "../i18n/translations"
import { NileLinkApiError, type NileLinkMobileApiClient } from "../services/apiClient"
import {
  getPalette,
  LAYOUT,
  RADIUS,
  SPACING,
  type ResolvedTheme,
  type ThemeMode,
} from "../theme/tokens"

export interface RegisterCompanyScreenProps {
  apiClient: NileLinkMobileApiClient
  initialStep?: RegistrationStep
  prefill?: GuestRegistrationPrefill | null
  locale: AppLocale
  themeMode: ThemeMode
  resolvedTheme: ResolvedTheme
  onChangeLocale: (locale: AppLocale) => void
  onChangeThemeMode: (mode: ThemeMode) => void
  onBackToGuest: () => void
  onGoToSignIn: () => void
  onOpenLegalPage?: (page: LegalPageKey) => void
  onRegistered: (session: AuthenticatedSessionRecord) => void
}

export function RegisterCompanyScreen({
  apiClient,
  initialStep = 1,
  prefill = null,
  locale,
  resolvedTheme,
  onBackToGuest,
  onGoToSignIn,
  onOpenLegalPage,
  onRegistered,
}: RegisterCompanyScreenProps) {
  const palette = getPalette(resolvedTheme)
  const t = TRANSLATIONS[locale]
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"
  const textAlign = rtl ? "right" : "left"

  const [step, setStep] = useState<RegistrationStep>(initialStep)
  const [form, setForm] = useState<RegistrationFormState>(() =>
    createInitialRegistrationState(prefill),
  )
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<RegistrationFieldName, string>>
  >({})
  const [bannerError, setBannerError] = useState<string | null>(null)
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [registeredSession, setRegisteredSession] =
    useState<AuthenticatedSessionRecord | null>(null)

  // Bottom sheet selectors
  const [industrySheetOpen, setIndustrySheetOpen] = useState(false)
  const [countrySheetOpen, setCountrySheetOpen] = useState(false)
  const [dialSheetOpen, setDialSheetOpen] = useState(false)
  const [dialSearch, setDialSearch] = useState("")

  const submitLockRef = useRef(false)
  const draftLoadedRef = useRef(false)

  // Load safe draft once on mount (password is ALWAYS blank) and merge MOB-009 prefill
  useEffect(() => {
    let mounted = true
    void loadSafeRegistrationDraft().then((saved) => {
      if (!mounted) return
      draftLoadedRef.current = true
      if (saved) {
        setForm((prev) => ({
          ...applyGuestQuotePrefillToState(saved, prefill),
          password: prev.password,
          confirmPassword: prev.confirmPassword,
          acceptedTerms: prev.acceptedTerms,
        }))
      } else if (prefill) {
        setForm((prev) => applyGuestQuotePrefillToState(prev, prefill))
      }
    })
    return () => {
      mounted = false
    }
  }, [prefill])

  // Persist ONLY non-secret regular fields whenever draft fields change (NEVER password)
  useEffect(() => {
    if (!draftLoadedRef.current || registeredSession) return
    void saveSafeRegistrationDraft(form)
  }, [
    form.companyName,
    form.commercialRegisterNumber,
    form.taxCardNumber,
    form.industry,
    form.country,
    form.city,
    form.firstName,
    form.lastName,
    form.email,
    form.dialCode,
    form.localPhone,
    form.username,
    registeredSession,
  ])

  const updateField = <K extends keyof RegistrationFormState>(
    key: K,
    value: RegistrationFormState[K],
  ) => {
    setForm((prev) => ({ ...prev, [key]: value }))
    setBannerError(null)
    if (key in fieldErrors) {
      setFieldErrors((prev) => {
        const copy = { ...prev }
        delete copy[key as RegistrationFieldName]
        return copy
      })
    }
    if (key === "localPhone" || key === "dialCode") {
      setFieldErrors((prev) => {
        if (!prev.phone) return prev
        const copy = { ...prev }
        delete copy.phone
        return copy
      })
    }
  }

  const normalizedPhone = useMemo(
    () => normalizeResetPhoneInput({ dialCode: form.dialCode, rawPhone: form.localPhone }),
    [form.dialCode, form.localPhone],
  )

  const selectedDialCountry = useMemo(
    () =>
      COUNTRY_DIAL_OPTIONS.find((item) => item.dial === form.dialCode) ??
      COUNTRY_DIAL_OPTIONS[0]!,
    [form.dialCode],
  )

  const filteredDialCountries = useMemo(() => {
    const q = dialSearch.trim().toLowerCase()
    if (!q) return COUNTRY_DIAL_OPTIONS
    return COUNTRY_DIAL_OPTIONS.filter(
      (opt) =>
        opt.ar.toLowerCase().includes(q) ||
        opt.en.toLowerCase().includes(q) ||
        opt.dial.includes(q) ||
        opt.code.toLowerCase().includes(q),
    )
  }, [dialSearch])

  const passwordStrength = useMemo(
    () => evaluateRegistrationPassword(form.password),
    [form.password],
  )
  const passwordsMatch =
    form.password.length > 0 &&
    form.confirmPassword.length > 0 &&
    form.password === form.confirmPassword

  const selectedIndustryLabel = useMemo(() => {
    const match = REGISTRATION_INDUSTRIES.find((i) => i.value === form.industry)
    return match ? (locale === "ar" ? match.ar : match.en) : form.industry
  }, [form.industry, locale])

  const selectedCountryLabel = useMemo(() => {
    const match = REGISTRATION_COUNTRIES.find((c) => c.value === form.country)
    return match ? (locale === "ar" ? match.ar : match.en) : form.country
  }, [form.country, locale])

  const translateValidationCode = (code: RegistrationValidationErrorCode): string => {
    const ar: Record<RegistrationValidationErrorCode, string> = {
      company_name_min: "أدخل اسم الشركة (حرفان على الأقل).",
      cr_number_min: "أدخل رقم السجل التجاري (3 أحرف/أرقام على الأقل).",
      tax_number_min: "أدخل رقم البطاقة الضريبية بشكل صحيح.",
      first_name_min: "أدخل الاسم الأول للمسؤول.",
      last_name_min: "أدخل اسم العائلة للمسؤول.",
      email_invalid: "أدخل بريدًا إلكترونيًا صالحًا.",
      phone_invalid: "أدخل رقم هاتف / واتساب دولي صحيح.",
      username_invalid: "اسم المستخدم: 3–30 حرفًا إنجليزيًا أو أرقام أو _ فقط.",
      password_weak: "أكمل جميع متطلبات قوة كلمة المرور الخمسة.",
      password_mismatch: "كلمتا المرور غير متطابقتين.",
      terms_required: "يجب الموافقة على شروط الخدمة للمتابعة.",
    }
    const en: Record<RegistrationValidationErrorCode, string> = {
      company_name_min: "Enter your company name (at least 2 characters).",
      cr_number_min: "Enter a valid Commercial Register number (min 3 chars).",
      tax_number_min: "Enter a valid Tax Card number.",
      first_name_min: "Enter administrator first name.",
      last_name_min: "Enter administrator last name.",
      email_invalid: "Enter a valid email address.",
      phone_invalid: "Enter a valid international WhatsApp / phone number.",
      username_invalid: "Username must be 3–30 English letters, digits, or _.",
      password_weak: "Please satisfy all 5 password strength requirements.",
      password_mismatch: "Passwords do not match.",
      terms_required: "You must accept the terms of service to continue.",
    }
    return locale === "ar" ? ar[code] : en[code]
  }

  const handlePhoneInputChange = (raw: string) => {
    const parsed = normalizeResetPhoneInput({ dialCode: form.dialCode, rawPhone: raw })
    const trimmed = raw.trim()
    if (trimmed.startsWith("+") || trimmed.startsWith("00")) {
      if (parsed.dialCode !== form.dialCode) {
        updateField("dialCode", parsed.dialCode)
      }
      updateField("localPhone", parsed.localNumber)
      return
    }
    updateField("localPhone", parsed.localNumber)
  }

  const handleStepNext = () => {
    setBannerError(null)
    const check = validateRegistrationStep(step, form)
    if (!check.valid) {
      const mapped: Partial<Record<RegistrationFieldName, string>> = {}
      for (const [field, code] of Object.entries(check.errors)) {
        if (code) mapped[field as RegistrationFieldName] = translateValidationCode(code)
      }
      setFieldErrors(mapped)
      return
    }
    setFieldErrors({})
    if (step === 1) setStep(2)
    else if (step === 2) setStep(3)
  }

  const handleBack = () => {
    setBannerError(null)
    if (step === 3) {
      setStep(2)
      return
    }
    if (step === 2) {
      setStep(1)
      return
    }
    onBackToGuest()
  }

  const handleSubmitRegistration = async () => {
    if (submitLockRef.current || submitting) return
    setBannerError(null)

    const built = buildRegisterApiPayload(form)
    if (!built.valid || !built.payload) {
      const mapped: Partial<Record<RegistrationFieldName, string>> = {}
      for (const [field, code] of Object.entries(built.errors)) {
        if (code) mapped[field as RegistrationFieldName] = translateValidationCode(code)
      }
      setFieldErrors(mapped)
      if (built.firstInvalidStep && built.firstInvalidStep !== step) {
        setStep(built.firstInvalidStep)
      }
      return
    }

    submitLockRef.current = true
    setSubmitting(true)
    try {
      // Isolated local web preview simulation (never creates test accounts in production D1)
      if (Platform.OS === "web") {
        await new Promise((resolve) => setTimeout(resolve, 350))
        if (built.payload.email === "taken@nilelink.test") {
          setFieldErrors({
            email:
              locale === "ar"
                ? "هذا البريد الإلكتروني مسجل بالفعل لحساب آخر."
                : "An account with this email address already exists.",
          })
          setStep(2)
          return
        }
        if (built.payload.phone === "+201000000000") {
          setFieldErrors({
            phone:
              locale === "ar"
                ? "رقم الهاتف هذا مسجل بالفعل لحساب آخر."
                : "An account with this phone number already exists.",
          })
          setStep(2)
          return
        }

        const previewRecord: AuthenticatedSessionRecord = {
          userId: `usr_reg_preview_${Date.now()}`,
          email: built.payload.email,
          role: "customer_admin",
          firstName: built.payload.firstName,
          lastName: built.payload.lastName,
          status: "active",
          customerId: `cust_reg_preview_${Date.now()}`,
          companyName: built.payload.companyName,
          accountStatus: "unverified",
        }
        await clearSafeRegistrationDraft()
        setForm((prev) => ({ ...prev, password: "", confirmPassword: "" }))
        setRegisteredSession(previewRecord)
        return
      }

      const res = await apiClient.registerCompanyAccount(built.payload)
      if (!res.success || !res.user) {
        setBannerError(
          locale === "ar"
            ? "تعذر إتمام التسجيل حاليًا. حاول مرة أخرى."
            : "Registration could not be completed. Please try again.",
        )
        return
      }

      const record: AuthenticatedSessionRecord = {
        userId: res.user.id,
        email: res.user.email,
        role: res.user.role,
        firstName: res.user.firstName,
        lastName: res.user.lastName,
        status: "active",
        customerId: res.user.customerId,
        companyName: res.user.companyName ?? built.payload.companyName,
        accountStatus: (res.user.accountStatus as AuthenticatedSessionRecord["accountStatus"]) ?? "unverified",
      }
      await clearSafeRegistrationDraft()
      setForm((prev) => ({ ...prev, password: "", confirmPassword: "" }))
      setRegisteredSession(record)
    } catch (error) {
      if (error instanceof NileLinkApiError) {
        if (error.code === "network_offline") {
          setBannerError(
            locale === "ar"
              ? "لا يوجد اتصال بالإنترنت. تحقق من الشبكة وأعد المحاولة."
              : "You appear to be offline. Check your connection and try again.",
          )
          return
        }
        const serverFieldKey = error.fieldErrors ? Object.keys(error.fieldErrors)[0] : undefined
        const mapped = mapRegistrationServerError({
          serverField: serverFieldKey,
          serverMessage: error.serverMessage,
        })

        const localizedServerMsg: Record<typeof mapped.code, { ar: string; en: string }> = {
          duplicate_email: {
            ar: "هذا البريد الإلكتروني مسجل بالفعل لحساب آخر.",
            en: "An account with this email address already exists.",
          },
          duplicate_phone: {
            ar: "رقم الهاتف هذا مسجل بالفعل لحساب آخر.",
            en: "An account with this phone number already exists.",
          },
          duplicate_username: {
            ar: "اسم المستخدم محجوز بالفعل، اختر اسمًا آخر.",
            en: "This username is already taken.",
          },
          duplicate_cr: {
            ar: "رقم السجل التجاري مسجل بالفعل لشركة أخرى.",
            en: "A company with this Commercial Registration Number is already registered.",
          },
          duplicate_tax: {
            ar: "رقم البطاقة الضريبية مسجل بالفعل لشركة أخرى.",
            en: "A company with this Tax Number is already registered.",
          },
          password_policy: {
            ar: "كلمة المرور لا تستوفي شروط الأمان المطلوبة.",
            en: "Password does not meet security requirements.",
          },
          generic: {
            ar: error.serverMessage || "تعذر إتمام التسجيل. راجع البيانات وحاول مرة أخرى.",
            en: error.serverMessage || "Could not complete registration. Please review your details.",
          },
        }

        if (mapped.field) {
          setFieldErrors({ [mapped.field]: localizedServerMsg[mapped.code][locale] })
          setStep(mapped.step)
          return
        }
        setBannerError(localizedServerMsg[mapped.code][locale])
        return
      }

      setBannerError(
        locale === "ar"
          ? "حدث خطأ غير متوقع أثناء إنشاء الحساب."
          : "An unexpected error occurred during registration.",
      )
    } finally {
      submitLockRef.current = false
      setSubmitting(false)
    }
  }

  // ── SUCCESS SCREEN (Handoff to MOB-012 Channel Verification / Checklist) ──
  if (registeredSession) {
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
            {locale === "ar" ? "تم إنشاء حساب شركتك" : "Company account created"}
          </AppText>
          <AppText
            variant="body"
            tone="secondary"
            locale={locale}
            resolvedTheme={resolvedTheme}
            align="center"
            style={styles.successBody}
          >
            {locale === "ar"
              ? `مرحبًا بك يا ${registeredSession.firstName}. خطوتك التالية هي توثيق البريد الإلكتروني والواتساب لتفعيل حساب ${registeredSession.companyName}.`
              : `Welcome, ${registeredSession.firstName}. Next, verify your email and WhatsApp to activate ${registeredSession.companyName}.`}
          </AppText>
          <View
            style={[
              styles.successMetaPill,
              { backgroundColor: palette.card, borderColor: palette.border },
            ]}
          >
            <AppText
              variant="caption"
              tone="secondary"
              locale="en"
              resolvedTheme={resolvedTheme}
              latinDigits
            >
              {registeredSession.email}
            </AppText>
          </View>
        </View>

        <StickyActionBar resolvedTheme={resolvedTheme}>
          <FigmaActionButton
            label={locale === "ar" ? "متابعة توثيق الحساب" : "Continue to verification"}
            variant="primary"
            icon={rtl ? "arrow-left" : "arrow-right"}
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={() => onRegistered(registeredSession)}
          />
        </StickyActionBar>
      </View>
    )
  }

  const stepHeaderTitle =
    step === 1
      ? locale === "ar"
        ? "الخطوة 1 من 3 · الشركة"
        : "Step 1 of 3 · Company"
      : step === 2
        ? locale === "ar"
          ? "الخطوة 2 من 3 · المسؤول"
          : "Step 2 of 3 · Administrator"
        : locale === "ar"
          ? "الخطوة 3 من 3 · الأمان"
          : "Step 3 of 3 · Security"

  return (
    <View style={[styles.root, { backgroundColor: palette.canvas }]}>
      <FigmaBackHeader
        title={stepHeaderTitle}
        locale={locale}
        resolvedTheme={resolvedTheme}
        onBackPress={handleBack}
      />

      {/* Crisp 3-segment Figma Step Progress Bar */}
      <View style={[styles.progressBarWrap, { flexDirection: rowDirection }]}>
        {([1, 2, 3] as const).map((s) => (
          <View
            key={s}
            style={[
              styles.progressSegment,
              {
                backgroundColor: s <= step ? palette.accent : palette.border,
              },
            ]}
          />
        ))}
      </View>

      <ScrollView
        style={styles.root}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {bannerError ? (
          <StateBanner
            tone="danger"
            message={bannerError}
            locale={locale}
            resolvedTheme={resolvedTheme}
          />
        ) : null}

        {/* ── STEP 1: REGISTER · COMPANY ────────────────────────────────── */}
        {step === 1 && (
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
              <AppIcon name="company" size={24} color={palette.accent} />
            </View>

            <View style={styles.headingBlock}>
              <AppText
                variant="display"
                tone="primary"
                locale={locale}
                resolvedTheme={resolvedTheme}
                style={styles.headline}
              >
                {locale === "ar" ? "بيانات الشركة" : "Company details"}
              </AppText>
              <AppText
                variant="body"
                tone="secondary"
                locale={locale}
                resolvedTheme={resolvedTheme}
              >
                {locale === "ar"
                  ? "أدخل البيانات الرسمية لشركتك كما تظهر في السجل التجاري والبطاقة الضريبية."
                  : "Enter your company's legal details matching your commercial register and tax card."}
              </AppText>
            </View>

            {prefill ? (
              <StateBanner
                tone="info"
                message={
                  locale === "ar"
                    ? "تم نقل بيانات التواصل المسموح بها من طلب عرض السعر — أكمل بيانات شركتك للمتابعة."
                    : "Your contact details from Quick Quote were carried over safely — complete your company details to continue."
                }
                locale={locale}
                resolvedTheme={resolvedTheme}
              />
            ) : null}

            <View style={styles.field}>
              <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                {locale === "ar" ? "اسم الشركة *" : "Company name *"}
              </AppText>
              <View
                style={[
                  styles.inputBox,
                  {
                    backgroundColor: palette.card,
                    borderColor: fieldErrors.companyName ? palette.danger : palette.borderStrong,
                  },
                ]}
              >
                <TextInput
                  value={form.companyName}
                  onChangeText={(val) => updateField("companyName", val)}
                  placeholder={locale === "ar" ? "شركة الدلتا للاستيراد والتصدير" : "Delta Import & Export Co."}
                  placeholderTextColor={palette.textTertiary}
                  style={[styles.textInput, { color: palette.textPrimary, textAlign }]}
                />
              </View>
              {fieldErrors.companyName ? (
                <AppText variant="caption" tone="danger" locale={locale} resolvedTheme={resolvedTheme}>
                  {fieldErrors.companyName}
                </AppText>
              ) : null}
            </View>

            <View style={styles.field}>
              <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                {locale === "ar" ? "رقم السجل التجاري *" : "Commercial Register number *"}
              </AppText>
              <View
                style={[
                  styles.inputBox,
                  {
                    backgroundColor: palette.card,
                    borderColor: fieldErrors.commercialRegisterNumber
                      ? palette.danger
                      : palette.borderStrong,
                  },
                ]}
              >
                <TextInput
                  value={form.commercialRegisterNumber}
                  onChangeText={(val) =>
                    updateField("commercialRegisterNumber", normalizeLatinDigits(val))
                  }
                  placeholder="123456"
                  placeholderTextColor={palette.textTertiary}
                  keyboardType="default"
                  style={[styles.textInput, { color: palette.textPrimary, textAlign }]}
                />
              </View>
              {fieldErrors.commercialRegisterNumber ? (
                <AppText variant="caption" tone="danger" locale={locale} resolvedTheme={resolvedTheme}>
                  {fieldErrors.commercialRegisterNumber}
                </AppText>
              ) : null}
            </View>

            <View style={styles.field}>
              <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                {locale === "ar" ? "رقم البطاقة الضريبية *" : "Tax Card number *"}
              </AppText>
              <View
                style={[
                  styles.inputBox,
                  {
                    backgroundColor: palette.card,
                    borderColor: fieldErrors.taxCardNumber ? palette.danger : palette.borderStrong,
                  },
                ]}
              >
                <TextInput
                  value={form.taxCardNumber}
                  onChangeText={(val) => updateField("taxCardNumber", normalizeLatinDigits(val))}
                  placeholder="123-456-789"
                  placeholderTextColor={palette.textTertiary}
                  style={[styles.textInput, { color: palette.textPrimary, textAlign }]}
                />
              </View>
              {fieldErrors.taxCardNumber ? (
                <AppText variant="caption" tone="danger" locale={locale} resolvedTheme={resolvedTheme}>
                  {fieldErrors.taxCardNumber}
                </AppText>
              ) : null}
            </View>

            {/* Industry Selector Trigger */}
            <View style={styles.field}>
              <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                {locale === "ar" ? "النشاط التجاري" : "Industry"}
              </AppText>
              <Pressable
                accessibilityRole="button"
                onPress={() => setIndustrySheetOpen(true)}
                style={[
                  styles.selectBox,
                  {
                    flexDirection: rowDirection,
                    backgroundColor: palette.card,
                    borderColor: palette.borderStrong,
                  },
                ]}
              >
                <AppText variant="body" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                  {selectedIndustryLabel}
                </AppText>
                <AppIcon name="chevron-down" size={16} color={palette.textSecondary} />
              </Pressable>
            </View>

            {/* Country & City 2-Column Row */}
            <View style={[styles.pairRow, { flexDirection: rowDirection }]}>
              <View style={[styles.field, styles.flexOne]}>
                <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                  {locale === "ar" ? "الدولة" : "Country"}
                </AppText>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setCountrySheetOpen(true)}
                  style={[
                    styles.selectBox,
                    {
                      flexDirection: rowDirection,
                      backgroundColor: palette.card,
                      borderColor: palette.borderStrong,
                    },
                  ]}
                >
                  <AppText variant="body" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                    {selectedCountryLabel}
                  </AppText>
                  <AppIcon name="chevron-down" size={15} color={palette.textSecondary} />
                </Pressable>
              </View>

              <View style={[styles.field, styles.flexOne]}>
                <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                  {locale === "ar" ? "المدينة" : "City"}
                </AppText>
                <View
                  style={[
                    styles.inputBox,
                    { backgroundColor: palette.card, borderColor: palette.borderStrong },
                  ]}
                >
                  <TextInput
                    value={form.city}
                    onChangeText={(val) => updateField("city", val)}
                    placeholder={locale === "ar" ? "دمياط / القاهرة" : "Damietta / Cairo"}
                    placeholderTextColor={palette.textTertiary}
                    style={[styles.textInput, { color: palette.textPrimary, textAlign }]}
                  />
                </View>
              </View>
            </View>
          </>
        )}

        {/* ── STEP 2: REGISTER · ADMINISTRATOR ──────────────────────────── */}
        {step === 2 && (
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
              <AppIcon name="users" size={24} color={palette.accent} />
            </View>

            <View style={styles.headingBlock}>
              <AppText
                variant="display"
                tone="primary"
                locale={locale}
                resolvedTheme={resolvedTheme}
                style={styles.headline}
              >
                {locale === "ar" ? "مسؤول الحساب" : "Account administrator"}
              </AppText>
              <AppText
                variant="body"
                tone="secondary"
                locale={locale}
                resolvedTheme={resolvedTheme}
              >
                {locale === "ar"
                  ? "الشخص المفوّض بإدارة الطلبات وعروض الأسعار والمستندات لشركتك."
                  : "The authorized person managing shipments, quotes, and documents for your company."}
              </AppText>
            </View>

            <View style={[styles.pairRow, { flexDirection: rowDirection }]}>
              <View style={[styles.field, styles.flexOne]}>
                <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                  {locale === "ar" ? "الاسم الأول *" : "First name *"}
                </AppText>
                <View
                  style={[
                    styles.inputBox,
                    {
                      backgroundColor: palette.card,
                      borderColor: fieldErrors.firstName ? palette.danger : palette.borderStrong,
                    },
                  ]}
                >
                  <TextInput
                    value={form.firstName}
                    onChangeText={(val) => updateField("firstName", val)}
                    placeholder={locale === "ar" ? "محمد" : "Mohamed"}
                    placeholderTextColor={palette.textTertiary}
                    style={[styles.textInput, { color: palette.textPrimary, textAlign }]}
                  />
                </View>
                {fieldErrors.firstName ? (
                  <AppText variant="caption" tone="danger" locale={locale} resolvedTheme={resolvedTheme}>
                    {fieldErrors.firstName}
                  </AppText>
                ) : null}
              </View>

              <View style={[styles.field, styles.flexOne]}>
                <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                  {locale === "ar" ? "اسم العائلة *" : "Last name *"}
                </AppText>
                <View
                  style={[
                    styles.inputBox,
                    {
                      backgroundColor: palette.card,
                      borderColor: fieldErrors.lastName ? palette.danger : palette.borderStrong,
                    },
                  ]}
                >
                  <TextInput
                    value={form.lastName}
                    onChangeText={(val) => updateField("lastName", val)}
                    placeholder={locale === "ar" ? "حسن" : "Hassan"}
                    placeholderTextColor={palette.textTertiary}
                    style={[styles.textInput, { color: palette.textPrimary, textAlign }]}
                  />
                </View>
                {fieldErrors.lastName ? (
                  <AppText variant="caption" tone="danger" locale={locale} resolvedTheme={resolvedTheme}>
                    {fieldErrors.lastName}
                  </AppText>
                ) : null}
              </View>
            </View>

            <View style={styles.field}>
              <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                {locale === "ar" ? "البريد الإلكتروني *" : "Email address *"}
              </AppText>
              <View
                style={[
                  styles.inputBox,
                  {
                    backgroundColor: palette.card,
                    borderColor: fieldErrors.email ? palette.danger : palette.borderStrong,
                  },
                ]}
              >
                <TextInput
                  value={form.email}
                  onChangeText={(val) => updateField("email", val)}
                  placeholder="name@company.com"
                  placeholderTextColor={palette.textTertiary}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={[styles.textInput, { color: palette.textPrimary, textAlign }]}
                />
              </View>
              {fieldErrors.email ? (
                <AppText variant="caption" tone="danger" locale={locale} resolvedTheme={resolvedTheme}>
                  {fieldErrors.email}
                </AppText>
              ) : null}
            </View>

            {/* Normalized Single International Phone / WhatsApp */}
            <View style={styles.field}>
              <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                {locale === "ar" ? "رقم الهاتف / واتساب *" : "Phone / WhatsApp *"}
              </AppText>
              <View style={[styles.phoneRow, { flexDirection: rowDirection }]}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setDialSheetOpen(true)}
                  style={[
                    styles.dialButton,
                    { backgroundColor: palette.card, borderColor: palette.borderStrong },
                  ]}
                >
                  <AppText variant="bodyStrong" tone="primary" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                    {selectedDialCountry.dial}
                  </AppText>
                  <AppIcon name="chevron-down" size={14} color={palette.textSecondary} />
                </Pressable>

                <View
                  style={[
                    styles.inputBox,
                    styles.flexOne,
                    {
                      backgroundColor: palette.card,
                      borderColor: fieldErrors.phone ? palette.danger : palette.borderStrong,
                    },
                  ]}
                >
                  <TextInput
                    value={form.localPhone}
                    onChangeText={handlePhoneInputChange}
                    placeholder="10 1234 5678"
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

              {fieldErrors.phone ? (
                <AppText variant="caption" tone="danger" locale={locale} resolvedTheme={resolvedTheme}>
                  {fieldErrors.phone}
                </AppText>
              ) : null}
            </View>

            {/* Optional Username */}
            <View style={styles.field}>
              <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                {locale === "ar" ? "اسم المستخدم (اختياري)" : "Username (optional)"}
              </AppText>
              <View
                style={[
                  styles.inputBox,
                  {
                    backgroundColor: palette.card,
                    borderColor: fieldErrors.username ? palette.danger : palette.borderStrong,
                  },
                ]}
              >
                <TextInput
                  value={form.username}
                  onChangeText={(val) => updateField("username", val)}
                  placeholder="delta_export"
                  placeholderTextColor={palette.textTertiary}
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={[styles.textInput, { color: palette.textPrimary, textAlign }]}
                />
              </View>
              {fieldErrors.username ? (
                <AppText variant="caption" tone="danger" locale={locale} resolvedTheme={resolvedTheme}>
                  {fieldErrors.username}
                </AppText>
              ) : null}
            </View>
          </>
        )}

        {/* ── STEP 3: REGISTER · PASSWORD & REVIEW ──────────────────────── */}
        {step === 3 && (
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
                {locale === "ar" ? "كلمة المرور والمراجعة" : "Password & review"}
              </AppText>
              <AppText
                variant="body"
                tone="secondary"
                locale={locale}
                resolvedTheme={resolvedTheme}
              >
                {locale === "ar"
                  ? "أنشئ كلمة مرور قوية ثم راجع بيانات شركتك قبل إنشاء الحساب."
                  : "Create a strong password and review your details before submitting."}
              </AppText>
            </View>

            <View style={styles.field}>
              <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                {locale === "ar" ? "كلمة المرور *" : "Password *"}
              </AppText>
              <View
                style={[
                  styles.inputBox,
                  {
                    flexDirection: rowDirection,
                    backgroundColor: palette.card,
                    borderColor: fieldErrors.password ? palette.danger : palette.borderStrong,
                  },
                ]}
              >
                <TextInput
                  value={form.password}
                  onChangeText={(val) => updateField("password", val)}
                  placeholder="••••••••••"
                  placeholderTextColor={palette.textTertiary}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  style={[styles.textInput, { color: palette.textPrimary, textAlign }]}
                />
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setShowPassword((prev) => !prev)}
                  style={styles.eyeBtn}
                >
                  <AppIcon
                    name={showPassword ? "eye-off" : "eye"}
                    size={18}
                    color={palette.textSecondary}
                  />
                </Pressable>
              </View>
              {fieldErrors.password ? (
                <AppText variant="caption" tone="danger" locale={locale} resolvedTheme={resolvedTheme}>
                  {fieldErrors.password}
                </AppText>
              ) : null}
            </View>

            <View style={styles.field}>
              <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                {locale === "ar" ? "تأكيد كلمة المرور *" : "Confirm password *"}
              </AppText>
              <View
                style={[
                  styles.inputBox,
                  {
                    flexDirection: rowDirection,
                    backgroundColor: palette.card,
                    borderColor:
                      fieldErrors.confirmPassword ||
                      (form.confirmPassword.length > 0 && !passwordsMatch)
                        ? palette.danger
                        : palette.borderStrong,
                  },
                ]}
              >
                <TextInput
                  value={form.confirmPassword}
                  onChangeText={(val) => updateField("confirmPassword", val)}
                  placeholder="••••••••••"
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
              {fieldErrors.confirmPassword ? (
                <AppText variant="caption" tone="danger" locale={locale} resolvedTheme={resolvedTheme}>
                  {fieldErrors.confirmPassword}
                </AppText>
              ) : null}
            </View>

            {/* 5-Rule Server Password Policy Checklist */}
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

            {/* Pre-Submit Review Summary (No Password Shown) */}
            <View
              style={[
                styles.reviewCard,
                { backgroundColor: palette.card, borderColor: palette.border },
              ]}
            >
              <View style={[styles.reviewHeader, { flexDirection: rowDirection }]}>
                <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                  {locale === "ar" ? "ملخص البيانات قبل الإرسال" : "Review before creating"}
                </AppText>
              </View>

              <View style={[styles.reviewRow, { flexDirection: rowDirection }]}>
                <View style={styles.flexOne}>
                  <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme}>
                    {locale === "ar" ? "الشركة" : "Company"}
                  </AppText>
                  <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme} latinDigits>
                    {form.companyName.trim() || "—"} · CR {form.commercialRegisterNumber || "—"} · Tax{" "}
                    {form.taxCardNumber || "—"}
                  </AppText>
                </View>
                <Pressable accessibilityRole="button" onPress={() => setStep(1)}>
                  <AppText variant="caption" tone="accent" locale={locale} resolvedTheme={resolvedTheme}>
                    {locale === "ar" ? "تعديل" : "Edit"}
                  </AppText>
                </Pressable>
              </View>

              <View style={[styles.reviewDivider, { backgroundColor: palette.border }]} />

              <View style={[styles.reviewRow, { flexDirection: rowDirection }]}>
                <View style={styles.flexOne}>
                  <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme}>
                    {locale === "ar" ? "المسؤول" : "Administrator"}
                  </AppText>
                  <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme} latinDigits>
                    {`${form.firstName} ${form.lastName}`.trim() || "—"} · {form.email || "—"} ·{" "}
                    {normalizedPhone.e164 || "—"}
                  </AppText>
                </View>
                <Pressable accessibilityRole="button" onPress={() => setStep(2)}>
                  <AppText variant="caption" tone="accent" locale={locale} resolvedTheme={resolvedTheme}>
                    {locale === "ar" ? "تعديل" : "Edit"}
                  </AppText>
                </Pressable>
              </View>
            </View>

            {/* Terms Checkbox Row */}
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: form.acceptedTerms }}
              onPress={() => updateField("acceptedTerms", !form.acceptedTerms)}
              style={[
                styles.termsRow,
                {
                  flexDirection: rowDirection,
                  backgroundColor: palette.card,
                  borderColor: fieldErrors.acceptedTerms ? palette.danger : palette.border,
                },
              ]}
            >
              <View
                style={[
                  styles.checkbox,
                  {
                    backgroundColor: form.acceptedTerms ? palette.accent : palette.surface,
                    borderColor: form.acceptedTerms ? palette.accent : palette.borderStrong,
                  },
                ]}
              >
                {form.acceptedTerms ? (
                  <AppIcon
                    name="check-circle"
                    size={14}
                    color={resolvedTheme === "dark" ? "#121110" : "#fbf9f5"}
                  />
                ) : null}
              </View>
              <AppText
                variant="caption"
                tone="secondary"
                locale={locale}
                resolvedTheme={resolvedTheme}
                style={styles.flexOne}
              >
                {locale === "ar"
                  ? "أوافق على شروط الخدمة وسياسة الخصوصية لشركة نايل لينك للخدمات اللوجستية."
                  : "I agree to NileLink Logistics' Terms of Service and Privacy Policy."}
              </AppText>
            </Pressable>
            {fieldErrors.acceptedTerms ? (
              <AppText variant="caption" tone="danger" locale={locale} resolvedTheme={resolvedTheme}>
                {fieldErrors.acceptedTerms}
              </AppText>
            ) : null}
          </>
        )}
      </ScrollView>

      {/* Sticky Bottom Action Bar */}
      <StickyActionBar resolvedTheme={resolvedTheme}>
        {step < 3 ? (
          <FigmaActionButton
            label={
              step === 1
                ? locale === "ar"
                  ? "التالي · بيانات المسؤول"
                  : "Next · Administrator"
                : locale === "ar"
                  ? "التالي · كلمة المرور"
                  : "Next · Password"
            }
            variant="primary"
            icon={rtl ? "arrow-left" : "arrow-right"}
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={handleStepNext}
          />
        ) : (
          <FigmaActionButton
            label={
              submitting
                ? locale === "ar"
                  ? "جارٍ إنشاء الحساب..."
                  : "Creating account..."
                : locale === "ar"
                  ? "إنشاء حساب الشركة"
                  : "Create company account"
            }
            variant="primary"
            icon="check-circle"
            loading={submitting}
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={() => void handleSubmitRegistration()}
          />
        )}

        {step === 1 ? (
          <FigmaActionButton
            label={locale === "ar" ? "لدي حساب بالفعل · تسجيل الدخول" : "Already have an account? Sign in"}
            variant="ghost"
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={onGoToSignIn}
          />
        ) : null}

        {onOpenLegalPage ? (
          <LegalLinksFooter
            locale={locale}
            resolvedTheme={resolvedTheme}
            onOpenLegalPage={onOpenLegalPage}
          />
        ) : null}
      </StickyActionBar>

      {/* Industry Picker Sheet */}
      <BottomSheet
        visible={industrySheetOpen}
        title={locale === "ar" ? "اختر النشاط التجاري" : "Select industry"}
        locale={locale}
        resolvedTheme={resolvedTheme}
        onClose={() => setIndustrySheetOpen(false)}
      >
        <View style={styles.sheetList}>
          {REGISTRATION_INDUSTRIES.map((item) => {
            const active = item.value === form.industry
            return (
              <Pressable
                key={item.value}
                accessibilityRole="button"
                onPress={() => {
                  updateField("industry", item.value)
                  setIndustrySheetOpen(false)
                }}
                style={[
                  styles.sheetRow,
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
                  {locale === "ar" ? item.ar : item.en}
                </AppText>
                {active ? <AppIcon name="check-circle" size={18} color={palette.accent} /> : null}
              </Pressable>
            )
          })}
        </View>
      </BottomSheet>

      {/* Country Picker Sheet */}
      <BottomSheet
        visible={countrySheetOpen}
        title={locale === "ar" ? "اختر الدولة" : "Select country"}
        locale={locale}
        resolvedTheme={resolvedTheme}
        onClose={() => setCountrySheetOpen(false)}
      >
        <View style={styles.sheetList}>
          {REGISTRATION_COUNTRIES.map((item) => {
            const active = item.value === form.country
            return (
              <Pressable
                key={item.value}
                accessibilityRole="button"
                onPress={() => {
                  updateField("country", item.value)
                  setCountrySheetOpen(false)
                }}
                style={[
                  styles.sheetRow,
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
                  {locale === "ar" ? item.ar : item.en}
                </AppText>
                {active ? <AppIcon name="check-circle" size={18} color={palette.accent} /> : null}
              </Pressable>
            )
          })}
        </View>
      </BottomSheet>

      {/* Country Dial Code Search Sheet */}
      <BottomSheet
        visible={dialSheetOpen}
        title={t.forgotCountryPickerTitle}
        subtitle={t.forgotCountryPickerSubtitle}
        locale={locale}
        resolvedTheme={resolvedTheme}
        onClose={() => setDialSheetOpen(false)}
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
            value={dialSearch}
            onChangeText={setDialSearch}
            placeholder={t.forgotCountrySearchPlaceholder}
            placeholderTextColor={palette.textTertiary}
            style={[styles.textInput, { color: palette.textPrimary, textAlign }]}
          />
        </View>
        <View style={styles.sheetList}>
          {filteredDialCountries.map((opt) => {
            const active = opt.dial === form.dialCode
            return (
              <Pressable
                key={opt.code}
                accessibilityRole="button"
                onPress={() => {
                  updateField("dialCode", opt.dial)
                  setDialSheetOpen(false)
                  setDialSearch("")
                }}
                style={[
                  styles.sheetRow,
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
  progressBarWrap: {
    paddingHorizontal: LAYOUT.screenPadding,
    paddingBottom: 6,
    gap: 6,
  },
  progressSegment: {
    flex: 1,
    height: 4,
    borderRadius: RADIUS.pill,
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
    gap: 6,
  },
  headline: {
    fontSize: 28,
    lineHeight: 38,
    fontWeight: "600",
  },
  field: {
    gap: 6,
  },
  pairRow: {
    gap: 10,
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
  selectBox: {
    minHeight: 46,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    alignItems: "center",
    justifyContent: "space-between",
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
  reviewCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    gap: 10,
  },
  reviewHeader: {
    alignItems: "center",
    justifyContent: "space-between",
  },
  reviewRow: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  reviewDivider: {
    height: 1,
    width: "100%",
  },
  termsRow: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    alignItems: "center",
    gap: 10,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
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
  successMetaPill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  sheetList: {
    gap: SPACING.xs,
  },
  sheetRow: {
    minHeight: LAYOUT.minTouchTarget,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "space-between",
  },
  flexOne: {
    flex: 1,
  },
})
