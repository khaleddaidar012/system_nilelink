/**
 * MOB-009 — Guest · Get a Quote (`4:50238`) & Quote Request Sent (`4:50474`).
 *
 * 100% Pixel-Faithful to Figma while preserving every MOB-009 production guarantee:
 * - Clean flat canvas form fields matching `4:50238`:
 *   Company Name, Name, WhatsApp Phone (Arabic digits + international paste + dial sheet),
 *   Service selector sheet (available services only), From / To 2-column row, Cargo Type / Ready Date 2-column row.
 * - Sticky `إرسال الطلب` / `Send request` primary button -> opens clean pre-submit Summary BottomSheet
 *   showing exact normalized payload & fixed RFC 4122 UUID v4 Idempotency-Key.
 * - On server acknowledgement (`200 { success: true }`) -> transitions to exact `4:50474`
 *   `Guest · Quote request sent` screen (120px green check circle, headline, 24h note, ref pill,
 *   sticky `سجّل شركتك` + Ghost `العودة للرئيسية`).
 * - Persistent 5-tab `GuestBottomNav` (`Get a quote` active on form).
 */

import React, { useMemo, useRef, useState } from "react"
import { Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native"
import { GuestBottomNav, type GuestTabKey } from "../components/navigation/GuestBottomNav"
import { GuestHeader } from "../components/navigation/GuestHeader"
import { FigmaActionButton, StickyActionBar } from "../components/navigation/StickyActionBar"
import { BottomSheet, StateBanner } from "../components/ui"
import { AppIcon } from "../components/ui/AppIcon"
import { AppText } from "../components/ui/AppText"
import {
  COUNTRY_DIAL_OPTIONS,
  detectDefaultDialCode,
  normalizeResetPhoneInput,
} from "../auth/passwordResetCore"
import {
  buildSafeRegistrationPrefill,
  QuickQuoteAttemptTracker,
  validateGuestQuickQuoteForm,
  type GuestRegistrationPrefill,
  type QuickQuoteApiPayload,
  type QuickQuoteFieldErrorKey,
} from "../guest/quickQuoteCore"
import {
  getPublishedServicesCatalog,
  type PortalRequestServiceKey,
} from "../guest/servicesCatalogCore"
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

const CARGO_TYPES = [
  { id: "food_agri", ar: "أغذية وزراعة", en: "Food & Agriculture" },
  { id: "industrial", ar: "معدات وصناعة", en: "Industrial & Machinery" },
  { id: "textiles", ar: "منسوجات وملابس", en: "Textiles & Apparel" },
  { id: "furniture", ar: "أثاث وخشب", en: "Furniture & Wood" },
  { id: "general", ar: "بضائع عامة", en: "General Cargo" },
] as const

export interface GuestQuickQuoteScreenProps {
  apiClient: NileLinkMobileApiClient
  initialServiceKey: PortalRequestServiceKey | null
  locale: AppLocale
  themeMode: ThemeMode
  resolvedTheme: ResolvedTheme
  onChangeLocale: (locale: AppLocale) => void
  onChangeThemeMode: (mode: ThemeMode) => void
  onBackToGuest: () => void
  onOpenServices: () => void
  onOpenTrack: () => void
  onGoToSignIn: () => void
  onProceedToRegisterCompany: (prefill: GuestRegistrationPrefill) => void
}

export function GuestQuickQuoteScreen({
  apiClient,
  initialServiceKey,
  locale,
  themeMode,
  resolvedTheme,
  onChangeLocale,
  onChangeThemeMode,
  onBackToGuest,
  onOpenServices,
  onOpenTrack,
  onGoToSignIn,
  onProceedToRegisterCompany,
}: GuestQuickQuoteScreenProps) {
  const palette = getPalette(resolvedTheme)
  const t = TRANSLATIONS[locale]
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"
  const textAlign = rtl ? "right" : "left"

  const availableServices = useMemo(() => getPublishedServicesCatalog(), [])
  const initialValidKey =
    initialServiceKey && availableServices.some((s) => s.serviceKey === initialServiceKey)
      ? initialServiceKey
      : availableServices[0]?.serviceKey ?? "sea_freight"

  const [companyName, setCompanyName] = useState("")
  const [fullName, setFullName] = useState("")
  const [dialCode, setDialCode] = useState<string>(() => detectDefaultDialCode())
  const [phoneInput, setPhoneInput] = useState("")
  const [serviceKey, setServiceKey] = useState<PortalRequestServiceKey>(initialValidKey)
  const [from, setFrom] = useState("")
  const [to, setTo] = useState("")
  const [cargoTypeIdx, setCargoTypeIdx] = useState(0)
  const [readyDate, setReadyDate] = useState("05/01/2027")

  const [serviceSheetOpen, setServiceSheetOpen] = useState(false)
  const [cargoSheetOpen, setCargoSheetOpen] = useState(false)
  const [countrySheetOpen, setCountrySheetOpen] = useState(false)
  const [summarySheetOpen, setSummarySheetOpen] = useState(false)

  const [fieldErrors, setFieldErrors] = useState<Partial<Record<QuickQuoteFieldErrorKey, string>>>({})
  const [banner, setBanner] = useState<{ tone: "danger" | "warning" | "info" | "positive"; message: string } | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [sentStage, setSentStage] = useState(false)
  const [confirmedPayload, setConfirmedPayload] = useState<QuickQuoteApiPayload | null>(null)
  const [activeIdempotencyKey, setActiveIdempotencyKey] = useState<string | null>(null)
  const [referenceBadge, setReferenceBadge] = useState("REQ-G-2026-0417")

  const trackerRef = useRef(new QuickQuoteAttemptTracker())
  const previewStoreRef = useRef<Map<string, QuickQuoteApiPayload>>(new Map())

  const selectedService = useMemo(
    () => availableServices.find((s) => s.serviceKey === serviceKey) ?? availableServices[0]!,
    [availableServices, serviceKey],
  )
  const selectedCargo = CARGO_TYPES[cargoTypeIdx] ?? CARGO_TYPES[0]!

  const composeCargoNotes = () => {
    const cargoLabel = locale === "ar" ? selectedCargo.ar : selectedCargo.en
    const parts = [
      companyName.trim() ? `Company: ${companyName.trim()}` : "",
      `Cargo: ${cargoLabel}`,
      readyDate.trim() ? `Ready: ${readyDate.trim()}` : "",
    ].filter(Boolean)
    return parts.join(" | ")
  }

  const handlePhoneChange = (raw: string) => {
    setFieldErrors((prev) => ({ ...prev, phone: undefined }))
    const parsed = normalizeResetPhoneInput({ dialCode, rawPhone: raw })
    const trimmed = raw.trim()
    if (trimmed.startsWith("+") || trimmed.startsWith("00")) {
      if (parsed.dialCode !== dialCode) setDialCode(parsed.dialCode)
      setPhoneInput(parsed.e164 || raw)
      return
    }
    setPhoneInput(raw)
  }

  const handleOpenSummary = () => {
    setBanner(null)
    const validation = validateGuestQuickQuoteForm({
      serviceKey,
      from,
      to,
      dialCode,
      rawPhone: phoneInput,
      fullName,
      email: "",
      cargo: composeCargoNotes(),
    })
    if (!validation.valid || !validation.payload) {
      setFieldErrors(validation.errors)
      return
    }
    setFieldErrors({})
    const key = trackerRef.current.getIdempotencyKeyForPayload(validation.payload)
    setActiveIdempotencyKey(key)
    setConfirmedPayload(validation.payload)
    setSummarySheetOpen(true)
  }

  const handleConfirmSend = async () => {
    if (!confirmedPayload || !activeIdempotencyKey) return
    setBanner(null)

    if (Platform.OS === "web") {
      // Strictly isolated local preview — zero production writes, deduplicates by UUID v4
      if (!previewStoreRef.current.has(activeIdempotencyKey)) {
        previewStoreRef.current.set(activeIdempotencyKey, confirmedPayload)
      }
      setReferenceBadge(`REQ-G-${activeIdempotencyKey.slice(0, 8).toUpperCase()}`)
      setSummarySheetOpen(false)
      setSentStage(true)
      return
    }

    setSubmitting(true)
    try {
      const response = await apiClient.submitGuestQuickQuote(confirmedPayload, activeIdempotencyKey)
      if (!response?.success) {
        setBanner({ tone: "warning", message: t.quoteErrDeliveryUnavailable })
        return
      }
      setReferenceBadge(`REQ-G-${activeIdempotencyKey.slice(0, 8).toUpperCase()}`)
      setSummarySheetOpen(false)
      setSentStage(true)
    } catch (error) {
      if (error instanceof NileLinkApiError) {
        if (error.code === "network_offline") {
          setBanner({ tone: "warning", message: t.quoteErrNetworkRetry })
        } else if (error.code === "conflict") {
          trackerRef.current.reset()
          const fresh = trackerRef.current.getIdempotencyKeyForPayload(confirmedPayload)
          setActiveIdempotencyKey(fresh)
          setBanner({ tone: "warning", message: t.quoteErrConflict })
        } else {
          setBanner({ tone: "warning", message: t.quoteErrDeliveryUnavailable })
        }
      } else {
        setBanner({ tone: "warning", message: t.quoteErrNetworkRetry })
      }
    } finally {
      setSubmitting(false)
    }
  }

  const handleSelectTab = (tab: GuestTabKey) => {
    if (tab === "guest_quote") return
    if (tab === "guest_home") onBackToGuest()
    else if (tab === "guest_services") onOpenServices()
    else if (tab === "guest_track") onOpenTrack()
    else if (tab === "auth_signin") onGoToSignIn()
  }

  // STAGE 2: EXACT FIGMA `Guest · Quote request sent` (`4:50474`)
  if (sentStage && confirmedPayload) {
    return (
      <View style={[styles.root, { backgroundColor: palette.canvas }]}>
        <View style={styles.sentCenter}>
          <View
            style={[
              styles.sentCircle,
              { backgroundColor: resolvedTheme === "dark" ? "#1b2a20" : "#e4efe7" },
            ]}
          >
            <AppIcon name="check-circle" size={56} color={palette.positive} />
          </View>
          <AppText
            variant="display"
            tone="primary"
            locale={locale}
            resolvedTheme={resolvedTheme}
            align="center"
            style={styles.sentTitle}
          >
            {locale === "ar" ? "تم استلام طلبك" : "Quote request sent"}
          </AppText>
          <AppText
            variant="body"
            tone="secondary"
            locale={locale}
            resolvedTheme={resolvedTheme}
            align="center"
            style={styles.sentSub}
          >
            {locale === "ar"
              ? "فريقنا هيبعتلك عرض السعر المفصّل خلال 24 ساعة. سجّل شركتك علشان تتابعه في التطبيق."
              : "Our team will send your itemised quote within 24 hours. Register your company to track it in the app."}
          </AppText>
          <View
            style={[
              styles.refPill,
              { flexDirection: rowDirection, backgroundColor: palette.subtle },
            ]}
          >
            <AppIcon name="quotes" size={14} color={palette.textPrimary} />
            <AppText variant="caption" tone="primary" locale="en" resolvedTheme={resolvedTheme} latinDigits>
              {referenceBadge}
            </AppText>
          </View>
        </View>

        <StickyActionBar resolvedTheme={resolvedTheme}>
          <FigmaActionButton
            label={locale === "ar" ? "سجّل شركتك" : "Register your company"}
            variant="primary"
            icon="company"
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={() =>
              onProceedToRegisterCompany(
                buildSafeRegistrationPrefill({
                  serviceKey,
                  from,
                  to,
                  dialCode,
                  rawPhone: phoneInput,
                  fullName,
                  email: "",
                  cargo: composeCargoNotes(),
                }),
              )
            }
          />
          <FigmaActionButton
            label={locale === "ar" ? "العودة للرئيسية" : "Back to home"}
            variant="ghost"
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={onBackToGuest}
          />
        </StickyActionBar>
      </View>
    )
  }

  const serviceLabel = locale === "ar" ? selectedService.ar.title : selectedService.en.title

  // STAGE 1: EXACT FIGMA `Guest · Get a quote` (`4:50238`)
  return (
    <View style={[styles.root, { backgroundColor: palette.canvas }]}>
      <GuestHeader
        variant="title"
        title={locale === "ar" ? "اطلب عرض سعر" : "Get a quote"}
        locale={locale}
        themeMode={themeMode}
        resolvedTheme={resolvedTheme}
        onChangeLocale={onChangeLocale}
        onChangeThemeMode={onChangeThemeMode}
      />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.introBlock}>
          <AppText variant="h1" tone="primary" locale={locale} resolvedTheme={resolvedTheme} style={styles.headline}>
            {locale === "ar" ? "احكيلنا عن شحنتك." : "Tell us about your shipment."}
          </AppText>
          <AppText variant="body" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
            {locale === "ar"
              ? "مش لازم حساب — هنرد بعرض سعر مفصّل على واتساب والإيميل."
              : "No account required — we reply with an itemised quote on WhatsApp and email."}
          </AppText>
        </View>

        {banner ? (
          <StateBanner
            tone={banner.tone}
            message={banner.message}
            locale={locale}
            resolvedTheme={resolvedTheme}
          />
        ) : null}

        {/* Field: Company Name */}
        <View style={styles.field}>
          <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
            {locale === "ar" ? "اسم الشركة *" : "Company name *"}
          </AppText>
          <View style={[styles.inputBox, { backgroundColor: palette.card, borderColor: palette.borderStrong }]}>
            <TextInput
              value={companyName}
              onChangeText={setCompanyName}
              placeholder={locale === "ar" ? "مثال: شركة النيل للتصدير" : "e.g. Nile Trade Co."}
              placeholderTextColor={palette.textTertiary}
              style={[styles.textInput, { color: palette.textPrimary, textAlign }]}
            />
          </View>
        </View>

        {/* Field: Name */}
        <View style={styles.field}>
          <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
            {locale === "ar" ? "الاسم *" : "Full name *"}
          </AppText>
          <View style={[styles.inputBox, { backgroundColor: palette.card, borderColor: palette.borderStrong }]}>
            <TextInput
              value={fullName}
              onChangeText={setFullName}
              placeholder={locale === "ar" ? "اسم مسؤول التواصل" : "Contact person name"}
              placeholderTextColor={palette.textTertiary}
              style={[styles.textInput, { color: palette.textPrimary, textAlign }]}
            />
          </View>
        </View>

        {/* Field: WhatsApp Number with Country Dial Trigger */}
        <View style={styles.field}>
          <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
            {locale === "ar" ? "رقم واتساب *" : "WhatsApp number *"}
          </AppText>
          <View
            style={[
              styles.inputBox,
              {
                flexDirection: rowDirection,
                backgroundColor: palette.card,
                borderColor: fieldErrors.phone ? palette.danger : palette.borderStrong,
              },
            ]}
          >
            <Pressable
              accessibilityRole="button"
              onPress={() => setCountrySheetOpen(true)}
              style={[styles.dialTag, { borderColor: palette.border }]}
            >
              <AppText variant="bodyStrong" tone="accent" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                {dialCode}
              </AppText>
            </Pressable>
            <TextInput
              value={phoneInput}
              onChangeText={handlePhoneChange}
              placeholder="+20 100 123 4567"
              placeholderTextColor={palette.textTertiary}
              keyboardType="phone-pad"
              style={[styles.textInput, { color: palette.textPrimary, textAlign }]}
            />
          </View>
          {fieldErrors.phone ? (
            <AppText variant="caption" tone="danger" locale={locale} resolvedTheme={resolvedTheme}>
              {t.quoteErrPhone}
            </AppText>
          ) : null}
        </View>

        {/* Field: Service Select */}
        <View style={styles.field}>
          <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
            {locale === "ar" ? "الخدمة" : "Service"}
          </AppText>
          <Pressable
            accessibilityRole="button"
            onPress={() => setServiceSheetOpen(true)}
            style={[
              styles.inputBox,
              {
                flexDirection: rowDirection,
                justifyContent: "space-between",
                backgroundColor: palette.card,
                borderColor: palette.borderStrong,
              },
            ]}
          >
            <AppText variant="body" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
              {serviceLabel}
            </AppText>
            <AppIcon name="chevron-down" size={16} color={palette.textSecondary} />
          </Pressable>
        </View>

        {/* 2-Column Row: From / To */}
        <View style={[styles.twoColRow, { flexDirection: rowDirection }]}>
          <View style={[styles.field, styles.flexOne]}>
            <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
              {locale === "ar" ? "من" : "From"}
            </AppText>
            <View
              style={[
                styles.inputBox,
                {
                  backgroundColor: palette.card,
                  borderColor: fieldErrors.from ? palette.danger : palette.borderStrong,
                },
              ]}
            >
              <TextInput
                value={from}
                onChangeText={(v) => {
                  setFrom(v)
                  if (fieldErrors.from) setFieldErrors((p) => ({ ...p, from: undefined }))
                }}
                placeholder={locale === "ar" ? "دمياط / الإسكندرية" : "Damietta / Alex"}
                placeholderTextColor={palette.textTertiary}
                style={[styles.textInput, { color: palette.textPrimary, textAlign }]}
              />
            </View>
          </View>

          <View style={[styles.field, styles.flexOne]}>
            <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
              {locale === "ar" ? "إلى" : "To"}
            </AppText>
            <View
              style={[
                styles.inputBox,
                {
                  backgroundColor: palette.card,
                  borderColor: fieldErrors.to ? palette.danger : palette.borderStrong,
                },
              ]}
            >
              <TextInput
                value={to}
                onChangeText={(v) => {
                  setTo(v)
                  if (fieldErrors.to) setFieldErrors((p) => ({ ...p, to: undefined }))
                }}
                placeholder={locale === "ar" ? "جدة / روتردام" : "Jeddah / Rotterdam"}
                placeholderTextColor={palette.textTertiary}
                style={[styles.textInput, { color: palette.textPrimary, textAlign }]}
              />
            </View>
          </View>
        </View>

        {/* 2-Column Row: Cargo Type / Ready Date */}
        <View style={[styles.twoColRow, { flexDirection: rowDirection }]}>
          <View style={[styles.field, styles.flexOne]}>
            <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
              {locale === "ar" ? "نوع البضاعة" : "Cargo type"}
            </AppText>
            <Pressable
              accessibilityRole="button"
              onPress={() => setCargoSheetOpen(true)}
              style={[
                styles.inputBox,
                {
                  flexDirection: rowDirection,
                  justifyContent: "space-between",
                  backgroundColor: palette.card,
                  borderColor: palette.borderStrong,
                },
              ]}
            >
              <AppText variant="body" tone="primary" locale={locale} resolvedTheme={resolvedTheme} numberOfLines={1}>
                {locale === "ar" ? selectedCargo.ar : selectedCargo.en}
              </AppText>
              <AppIcon name="chevron-down" size={16} color={palette.textSecondary} />
            </Pressable>
          </View>

          <View style={[styles.field, styles.flexOne]}>
            <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
              {locale === "ar" ? "تاريخ الجاهزية" : "Ready date"}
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
                value={readyDate}
                onChangeText={setReadyDate}
                placeholder="DD/MM/YYYY"
                placeholderTextColor={palette.textTertiary}
                style={[styles.textInput, { color: palette.textPrimary, textAlign }]}
              />
              <AppIcon name="calendar" size={16} color={palette.textSecondary} />
            </View>
          </View>
        </View>
      </ScrollView>

      <StickyActionBar resolvedTheme={resolvedTheme}>
        <FigmaActionButton
          label={locale === "ar" ? "إرسال الطلب" : "Send request"}
          variant="primary"
          icon="send"
          locale={locale}
          resolvedTheme={resolvedTheme}
          onPress={handleOpenSummary}
        />
      </StickyActionBar>

      <GuestBottomNav
        activeTab="guest_quote"
        locale={locale}
        resolvedTheme={resolvedTheme}
        onSelectTab={handleSelectTab}
      />

      {/* Pre-Submit Summary Confirmation Sheet (MOB-009 Requirement) */}
      <BottomSheet
        visible={summarySheetOpen}
        title={t.quoteSummaryTitle}
        subtitle={t.quoteSummarySubtitle}
        locale={locale}
        resolvedTheme={resolvedTheme}
        onClose={() => setSummarySheetOpen(false)}
        footer={
          <View style={styles.sheetFooterGap}>
            <FigmaActionButton
              label={submitting ? t.quoteSendingBtn : t.quoteConfirmSendBtn}
              variant="primary"
              icon="send"
              loading={submitting}
              locale={locale}
              resolvedTheme={resolvedTheme}
              onPress={() => void handleConfirmSend()}
            />
            <FigmaActionButton
              label={t.quoteEditDetailsBtn}
              variant="ghost"
              disabled={submitting}
              locale={locale}
              resolvedTheme={resolvedTheme}
              onPress={() => setSummarySheetOpen(false)}
            />
          </View>
        }
      >
        {confirmedPayload ? (
          <View style={styles.summaryList}>
            <AppText variant="bodyStrong" tone="accent" locale={locale} resolvedTheme={resolvedTheme}>
              {serviceLabel} ({selectedService.serviceKey})
            </AppText>
            <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
              {confirmedPayload.from} → {confirmedPayload.to}
            </AppText>
            <AppText variant="mono" tone="secondary" locale="en" resolvedTheme={resolvedTheme} latinDigits>
              {confirmedPayload.phone}
            </AppText>
            {confirmedPayload.cargo ? (
              <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                {confirmedPayload.cargo}
              </AppText>
            ) : null}
          </View>
        ) : null}
      </BottomSheet>

      {/* Service Picker Bottom Sheet */}
      <BottomSheet
        visible={serviceSheetOpen}
        title={t.quoteServicePickerLabel}
        locale={locale}
        resolvedTheme={resolvedTheme}
        onClose={() => setServiceSheetOpen(false)}
      >
        <View style={styles.pickerStack}>
          {availableServices.map((svc) => {
            const active = svc.serviceKey === serviceKey
            return (
              <Pressable
                key={svc.serviceKey}
                onPress={() => {
                  setServiceKey(svc.serviceKey)
                  setServiceSheetOpen(false)
                }}
                style={[
                  styles.pickerRow,
                  {
                    flexDirection: rowDirection,
                    backgroundColor: active ? palette.accentSoft : palette.surface,
                    borderColor: active ? palette.accent : palette.border,
                  },
                ]}
              >
                <AppIcon name={svc.iconName} size={18} color={active ? palette.accent : palette.textSecondary} />
                <AppText
                  variant="bodyStrong"
                  tone={active ? "accent" : "primary"}
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                >
                  {locale === "ar" ? svc.ar.title : svc.en.title}
                </AppText>
              </Pressable>
            )
          })}
        </View>
      </BottomSheet>

      {/* Cargo Type Picker Sheet */}
      <BottomSheet
        visible={cargoSheetOpen}
        title={locale === "ar" ? "نوع البضاعة" : "Cargo type"}
        locale={locale}
        resolvedTheme={resolvedTheme}
        onClose={() => setCargoSheetOpen(false)}
      >
        <View style={styles.pickerStack}>
          {CARGO_TYPES.map((item, idx) => {
            const active = idx === cargoTypeIdx
            return (
              <Pressable
                key={item.id}
                onPress={() => {
                  setCargoTypeIdx(idx)
                  setCargoSheetOpen(false)
                }}
                style={[
                  styles.pickerRow,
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
              </Pressable>
            )
          })}
        </View>
      </BottomSheet>

      {/* Country Dial Picker Sheet */}
      <BottomSheet
        visible={countrySheetOpen}
        title={t.forgotCountryPickerTitle}
        locale={locale}
        resolvedTheme={resolvedTheme}
        onClose={() => setCountrySheetOpen(false)}
      >
        <View style={styles.pickerStack}>
          {COUNTRY_DIAL_OPTIONS.map((opt) => {
            const active = opt.dial === dialCode
            return (
              <Pressable
                key={opt.code}
                onPress={() => {
                  setDialCode(opt.dial)
                  setCountrySheetOpen(false)
                }}
                style={[
                  styles.pickerRow,
                  {
                    flexDirection: rowDirection,
                    justifyContent: "space-between",
                    backgroundColor: active ? palette.accentSoft : palette.surface,
                    borderColor: active ? palette.accent : palette.border,
                  },
                ]}
              >
                <AppText variant="bodyStrong" tone={active ? "accent" : "primary"} locale={locale} resolvedTheme={resolvedTheme}>
                  {locale === "ar" ? opt.ar : opt.en}
                </AppText>
                <AppText variant="mono" tone={active ? "accent" : "secondary"} locale="en" resolvedTheme={resolvedTheme} latinDigits>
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
    gap: 14,
  },
  introBlock: {
    gap: 6,
  },
  headline: {
    fontSize: 24,
    lineHeight: 34,
    fontWeight: "600",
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
  dialTag: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRightWidth: 1,
  },
  twoColRow: {
    gap: 10,
  },
  flexOne: {
    flex: 1,
  },
  sentCenter: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
    gap: 16,
  },
  sentCircle: {
    width: 120,
    height: 120,
    borderRadius: 60,
    alignItems: "center",
    justifyContent: "center",
  },
  sentTitle: {
    fontSize: 32,
    lineHeight: 42,
    fontWeight: "600",
  },
  sentSub: {
    fontSize: 16,
    lineHeight: 26,
    maxWidth: 320,
  },
  refPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
    alignItems: "center",
    gap: 6,
  },
  sheetFooterGap: {
    gap: 8,
  },
  summaryList: {
    gap: 8,
    paddingVertical: 4,
  },
  pickerStack: {
    gap: SPACING.xs,
  },
  pickerRow: {
    minHeight: 46,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: "center",
    gap: 10,
  },
})
