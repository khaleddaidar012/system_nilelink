/**
 * MOB-035 — NileLink Team Create Quote Screen (`Team · Create quote` · Figma `4:71862..72093`).
 *
 * Guarantees:
 * - Strictly binds `requestId` and `customerId` to the selected request's real company & services.
 * - Separates **Save Draft** (`status: "draft"`, ZERO customer notifications) from
 *   **Publish & Notify Client** (`status: "sent"`, emits ONE notification linking to `nilelink://quotes/{id}`).
 * - Validates non-negative prices with at most 2 decimal places (`parseAmountToMinorUnits`) and
 *   future validity date, while treating the server's returned `totalAmount` as authoritative.
 * - On network interruption, verifies live server record (`GET /api/admin/quotes?requestId=...`)
 *   BEFORE allowing retry so a quote is never duplicated (MOB-035 AC #2).
 */

import React, { useMemo, useRef, useState } from "react"
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native"
import { ErrorStateView } from "../components/states/SharedStates"
import { StateBanner, StatusBadge } from "../components/ui"
import { AppIcon } from "../components/ui/AppIcon"
import { AppText } from "../components/ui/AppText"
import {
  buildQuoteIdempotencyKey,
  createInitialQuoteDraftFromRequest,
  minorUnitsToNumber,
  parseAmountToMinorUnits,
  parseServerQuoteRecord,
  SUPPORTED_QUOTE_CURRENCIES,
  TeamQuoteSaveCoordinator,
  validateTeamQuoteDraft,
  type QuoteCurrencyCode,
  type QuoteLineDraft,
  type ServerQuoteRecord,
  type TeamQuoteDraft,
} from "../staff/teamQuoteBuilderCore"
import {
  getTeamServiceLabel,
  type ReturnedRequestStatusPatch,
  type TeamRequestDetailBundle,
} from "../staff/teamRequestsCore"
import type { StaffCapabilities } from "../staff/teamOverviewCore"
import { isStaffRole, type SessionBootstrapSnapshot } from "../navigation/routingCore"
import { isRtlLocale, type AppLocale } from "../i18n/translations"
import type { NileLinkMobileApiClient } from "../services/apiClient"
import { formatCurrencyAmount } from "../theme/formatting"
import {
  getPalette,
  LAYOUT,
  RADIUS,
  type ResolvedTheme,
  type ThemeMode,
} from "../theme/tokens"

export type CreateQuotePreviewSim = "normal" | "disconnect_recovered" | "disconnect_retry"

export interface TeamCreateQuoteScreenProps {
  apiClient: NileLinkMobileApiClient
  requestBundle: TeamRequestDetailBundle | null
  session: SessionBootstrapSnapshot
  currentStaffUserId?: string | null
  capabilities: StaffCapabilities
  previewSim?: CreateQuotePreviewSim
  locale: AppLocale
  themeMode: ThemeMode
  resolvedTheme: ResolvedTheme
  onChangeLocale: (locale: AppLocale) => void
  onChangeThemeMode: (mode: ThemeMode) => void
  onBack: () => void
  onQuotePublishedOrSaved?: (info: {
    mode: "draft" | "sent"
    quote: ServerQuoteRecord
    requestPatch?: ReturnedRequestStatusPatch
  }) => void
}

function addDaysIso(days: number): string {
  return new Date(Date.now() + days * 86400000).toISOString().slice(0, 10)
}

export function TeamCreateQuoteScreen({
  apiClient,
  requestBundle,
  session,
  currentStaffUserId = "staff_me",
  capabilities,
  previewSim = "normal",
  locale,
  themeMode,
  resolvedTheme,
  onChangeLocale,
  onChangeThemeMode,
  onBack,
  onQuotePublishedOrSaved,
}: TeamCreateQuoteScreenProps) {
  const palette = getPalette(resolvedTheme)
  const heroBg = resolvedTheme === "dark" ? "#1e1c1a" : "#161616"
  const heroText = "#f2eee6"
  const heroMuted = "#b8b0a4"
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"
  const textAlign = rtl ? "right" : "left"
  const ar = locale === "ar"

  const coordinatorRef = useRef<TeamQuoteSaveCoordinator>(new TeamQuoteSaveCoordinator())

  const [draft, setDraft] = useState<TeamQuoteDraft | null>(() => {
    if (!requestBundle) return null
    const base = createInitialQuoteDraftFromRequest(requestBundle, 7)
    // Pre-fill sample prices in isolated web preview for immediate review
    if (Platform.OS === "web") {
      return {
        ...base,
        items: base.items.map((item, idx) => ({
          ...item,
          basePriceText: idx === 0 ? "18500" : "42000",
          additionalChargesText: idx === 0 ? "1500" : "2500",
          discountText: idx === 0 ? "500" : "0",
        })),
      }
    }
    return base
  })
  const [intentNonce, setIntentNonce] = useState<string>(() => `q_${Date.now()}`)
  const [submittingMode, setSubmittingMode] = useState<"draft" | "sent" | null>(null)
  const [webSimMode, setWebSimMode] = useState<CreateQuotePreviewSim>(previewSim)
  const [resultBanner, setResultBanner] = useState<{
    tone: "positive" | "info" | "warning" | "danger"
    title: string
    message: string
  } | null>(null)
  const [confirmedQuote, setConfirmedQuote] = useState<ServerQuoteRecord | null>(null)

  const isAuthorized = Platform.OS === "web" || isStaffRole(session.role)

  const allowedServiceIds = useMemo(
    () => (requestBundle ? requestBundle.orderedTrackingServices.map((s) => s.id) : []),
    [requestBundle],
  )

  const liveValidation = useMemo(() => {
    if (!requestBundle || !draft) return null
    return validateTeamQuoteDraft({
      draft,
      expectedRequestCustomerId: requestBundle.request.customer.id,
      allowedRequestServiceIds: allowedServiceIds,
      capabilities,
    })
  }, [allowedServiceIds, capabilities, draft, requestBundle])

  if (!isAuthorized || !requestBundle || !draft) {
    return (
      <View style={[styles.root, { backgroundColor: palette.canvas, justifyContent: "center", padding: 16 }]}>
        <ErrorStateView
          title={ar ? "غير متاح" : "Unavailable"}
          description={
            ar
              ? "اختر طلبًا صالحًا من قائمة طلبات الفريق لإعداد عرض سعر."
              : "Select a valid request from the team queue to create a quote."
          }
          retryLabel={ar ? "العودة" : "Go Back"}
          onRetry={onBack}
          locale={locale}
          resolvedTheme={resolvedTheme}
        />
      </View>
    )
  }

  const updateLine = (requestServiceId: string, patch: Partial<QuoteLineDraft>) => {
    setDraft((prev) => {
      if (!prev) return prev
      return {
        ...prev,
        items: prev.items.map((item) =>
          item.requestServiceId === requestServiceId ? { ...item, ...patch } : item,
        ),
      }
    })
    setResultBanner(null)
  }

  const handleSubmit = async (mode: "draft" | "sent") => {
    if (submittingMode !== null) return
    setResultBanner(null)

    const totalMinor = liveValidation?.valid
      ? Math.round(liveValidation.previewTotalAmount * 100)
      : 0
    const idemKey = buildQuoteIdempotencyKey({
      userId: currentStaffUserId ?? "staff",
      requestId: draft.requestId,
      customerId: draft.customerId,
      mode,
      totalMinor,
      currency: draft.currency,
      intentNonce,
    })

    setSubmittingMode(mode)
    const outcome = await coordinatorRef.current.submit({
      mode,
      draft,
      expectedRequestCustomerId: requestBundle.request.customer.id,
      allowedRequestServiceIds: allowedServiceIds,
      capabilities,
      idempotencyKey: idemKey,
      saveToServer: async (payload, key) => {
        if (Platform.OS === "web") {
          await new Promise((r) => setTimeout(r, 180))
          if (webSimMode === "disconnect_recovered" || webSimMode === "disconnect_retry") {
            throw new Error("Simulated network drop during send")
          }
          const serverTotal = payload.items.reduce((acc, it) => acc + it.finalPrice, 0)
          return {
            success: true,
            replayed: false,
            quote: {
              _id: draft.quoteId ?? "qt_prev_new_035",
              quoteNumber: "QT-2026-0051",
              status: payload.status,
              totalAmount: Number(serverTotal.toFixed(2)),
              currency: payload.currency,
              validUntil: payload.validUntil,
              lastIdempotencyKey: key,
            },
          }
        }
        return apiClient.saveAdminQuote(payload, key)
      },
      checkExistingQuoteForRequest: async (reqId) => {
        if (Platform.OS === "web") {
          await new Promise((r) => setTimeout(r, 120))
          if (webSimMode === "disconnect_recovered" && liveValidation?.valid) {
            return {
              id: "qt_prev_recovered_035",
              quoteNumber: "QT-2026-0051",
              status: mode,
              totalAmount: liveValidation.previewTotalAmount,
              currency: draft.currency,
              validUntil: `${draft.validUntilDate}T23:59:59.000Z`,
              lastIdempotencyKey: idemKey,
            }
          }
          return null
        }
        const existingRes = await apiClient.getAdminQuoteForRequest(reqId)
        return parseServerQuoteRecord(existingRes.quote)
      },
    })
    setSubmittingMode(null)

    if (outcome.status === "ignored_in_flight") return

    if (outcome.status === "validation_failed") {
      setResultBanner({
        tone: "warning",
        title: ar ? "تحقق من بيانات العرض" : "Check Quote Fields",
        message: ar ? outcome.messageAr : outcome.messageEn,
      })
      return
    }

    if (outcome.status === "recovered_after_disconnect") {
      setConfirmedQuote(outcome.quote)
      setDraft((prev) => (prev ? { ...prev, quoteId: outcome.quote.id } : prev))
      setResultBanner({
        tone: "positive",
        title: ar ? "تم استرداد العرض المحفوظ دون تكرار" : "Recovered Saved Quote (No Duplicate)",
        message: ar
          ? `انقطع الاتصال لكننا تحققنا من السجل على الخادم ووجدنا العرض ${outcome.quote.quoteNumber} محفوظًا بالفعل بإجمالي ${formatCurrencyAmount(outcome.quote.totalAmount, outcome.quote.currency, locale)}.`
          : `Connection dropped, but server verification confirmed ${outcome.quote.quoteNumber} is already saved (${formatCurrencyAmount(outcome.quote.totalAmount, outcome.quote.currency, locale)}).`,
      })
      onQuotePublishedOrSaved?.({
        mode: outcome.mode,
        quote: outcome.quote,
        ...(outcome.mode === "sent"
          ? {
              requestPatch: {
                id: requestBundle.request.id,
                status: "quote_provided",
                updatedAt: new Date().toISOString(),
              },
            }
          : {}),
      })
      return
    }

    if (outcome.status === "uncertain_safe_to_retry") {
      if (Platform.OS === "web") setWebSimMode("normal")
      setResultBanner({
        tone: "warning",
        title: ar ? "تم فحص السجل قبل إعادة الإرسال" : "Verified Record Before Retry",
        message: ar ? outcome.messageAr : outcome.messageEn,
      })
      return
    }

    if (outcome.status === "error") {
      setResultBanner({
        tone: "danger",
        title: ar ? "تعذر حفظ العرض" : "Could Not Save Quote",
        message: ar ? outcome.messageAr : outcome.messageEn,
      })
      return
    }

    // Saved cleanly!
    setConfirmedQuote(outcome.quote)
    setDraft((prev) => (prev ? { ...prev, quoteId: outcome.quote.id } : prev))
    setIntentNonce(`q_${Date.now()}`)

    setResultBanner({
      tone: outcome.mode === "sent" ? "positive" : "info",
      title:
        outcome.mode === "sent"
          ? ar
            ? `تم نشر عرض السعر ${outcome.quote.quoteNumber}`
            : `Published Quote ${outcome.quote.quoteNumber}`
          : ar
            ? `تم حفظ المسودة ${outcome.quote.quoteNumber}`
            : `Saved Draft ${outcome.quote.quoteNumber}`,
      message:
        outcome.mode === "sent"
          ? ar
            ? `إجمالي الخادم المعتمد: ${formatCurrencyAmount(outcome.quote.totalAmount, outcome.quote.currency, locale)}. تم إرسال تنبيه واحد للعميل يفتح معرّف العرض مباشرة.`
            : `Authoritative server total: ${formatCurrencyAmount(outcome.quote.totalAmount, outcome.quote.currency, locale)}. Sent one deep-linked notification to customer.`
          : ar
            ? `تم حفظ المسودة بنجاح (${formatCurrencyAmount(outcome.quote.totalAmount, outcome.quote.currency, locale)}) — لم يُرسل أي تنبيه للعميل بعد.`
            : `Draft saved (${formatCurrencyAmount(outcome.quote.totalAmount, outcome.quote.currency, locale)}) — zero customer notifications sent.`,
    })

    onQuotePublishedOrSaved?.({
      mode: outcome.mode,
      quote: outcome.quote,
      ...(outcome.mode === "sent"
        ? {
            requestPatch: {
              id: requestBundle.request.id,
              status: "quote_provided",
              updatedAt: new Date().toISOString(),
            },
          }
        : {}),
    })
  }

  return (
    <View style={[styles.root, { backgroundColor: palette.canvas }]}>
      {/* Top Bar */}
      <View
        style={[
          styles.header,
          { flexDirection: rowDirection, borderBottomColor: palette.border },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          onPress={onBack}
          style={[
            styles.iconButton,
            { backgroundColor: palette.card, borderColor: palette.borderStrong },
          ]}
        >
          <AppIcon
            name={rtl ? "arrow-right" : "arrow-left"}
            size={18}
            color={palette.textPrimary}
          />
        </Pressable>

        <View style={{ flex: 1, alignItems: rtl ? "flex-end" : "flex-start" }}>
          <AppText variant="title" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
            {ar ? "إنشاء عرض سعر" : "Create Quote"}
          </AppText>
          <AppText variant="mono" tone="accent" locale="en" resolvedTheme={resolvedTheme} latinDigits>
            {requestBundle.request.trackingNumber}
          </AppText>
        </View>

        <View style={[styles.headerActions, { flexDirection: rowDirection }]}>
          <Pressable
            onPress={() => onChangeLocale(ar ? "en" : "ar")}
            style={[
              styles.iconButton,
              { backgroundColor: palette.card, borderColor: palette.borderStrong },
            ]}
          >
            <AppText variant="caption" tone="primary" locale="en" resolvedTheme={resolvedTheme}>
              {ar ? "EN" : "AR"}
            </AppText>
          </Pressable>
          <Pressable
            onPress={() => onChangeThemeMode(resolvedTheme === "dark" ? "light" : "dark")}
            style={[
              styles.iconButton,
              { backgroundColor: palette.card, borderColor: palette.borderStrong },
            ]}
          >
            <AppIcon
              name={resolvedTheme === "dark" ? "sun" : "moon"}
              size={18}
              color={palette.textPrimary}
            />
          </Pressable>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* Obsidian Request & Locked Company Binding Card */}
        <View style={[styles.heroCard, { backgroundColor: heroBg }]}>
          <View style={[styles.heroTopRow, { flexDirection: rowDirection }]}>
            <StatusBadge
              label={
                confirmedQuote
                  ? `${confirmedQuote.quoteNumber} · ${confirmedQuote.status === "sent" ? (ar ? "منشور" : "Published") : ar ? "مسودة" : "Draft"}`
                  : ar
                    ? "تسعير طلب محدد"
                    : "REQUEST QUOTE"
              }
              tone={confirmedQuote?.status === "sent" ? "positive" : "info"}
              locale={locale}
              resolvedTheme="dark"
            />
            <AppText variant="mono" locale="en" resolvedTheme="dark" latinDigits style={{ color: heroMuted }}>
              {requestBundle.request.customer.customerCode ?? ""}
            </AppText>
          </View>

          <AppText variant="h2" locale={locale} resolvedTheme="dark" align={textAlign} style={{ color: heroText }}>
            {requestBundle.request.customer.companyName}
          </AppText>
          <AppText variant="body" locale={locale} resolvedTheme="dark" align={textAlign} style={{ color: heroMuted }}>
            {requestBundle.request.subject}
          </AppText>
        </View>

        {/* Web Preview Sim Toggle */}
        {Platform.OS === "web" ? (
          <View style={[styles.simRow, { flexDirection: rowDirection }]}>
            {(
              [
                { id: "normal", ar: "إرسال طبيعي", en: "Normal Send" },
                { id: "disconnect_recovered", ar: "انقطاع (محفوظ مسبقًا)", en: "Drop (Already Saved)" },
                { id: "disconnect_retry", ar: "انقطاع (فحص ثم إعادة)", en: "Drop (Safe Retry)" },
              ] as const
            ).map((opt) => {
              const active = webSimMode === opt.id
              return (
                <Pressable
                  key={opt.id}
                  onPress={() => {
                    setWebSimMode(opt.id)
                    setResultBanner(null)
                  }}
                  style={[
                    styles.simChip,
                    {
                      backgroundColor: active ? palette.accentSoft : palette.surface,
                      borderColor: active ? palette.accent : palette.border,
                    },
                  ]}
                >
                  <AppText
                    variant="caption"
                    tone={active ? "accent" : "secondary"}
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    style={{ fontSize: 11, fontWeight: active ? "700" : "500" }}
                  >
                    {ar ? opt.ar : opt.en}
                  </AppText>
                </Pressable>
              )
            })}
          </View>
        ) : null}

        {/* Outcome / Validation Banner */}
        {resultBanner ? (
          <StateBanner
            tone={resultBanner.tone}
            title={resultBanner.title}
            message={resultBanner.message}
            locale={locale}
            resolvedTheme={resolvedTheme}
          />
        ) : liveValidation && !liveValidation.valid ? (
          <StateBanner
            tone="warning"
            message={ar ? liveValidation.messageAr : liveValidation.messageEn}
            locale={locale}
            resolvedTheme={resolvedTheme}
          />
        ) : null}

        {/* Currency & Validity Card */}
        <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
          <AppText variant="title" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
            {ar ? "العملة وصلاحية العرض" : "Currency & Validity"}
          </AppText>

          <View style={[styles.currencyRow, { flexDirection: rowDirection }]}>
            {SUPPORTED_QUOTE_CURRENCIES.map((cur: QuoteCurrencyCode) => {
              const selected = draft.currency === cur
              return (
                <Pressable
                  key={cur}
                  onPress={() => setDraft((prev) => (prev ? { ...prev, currency: cur } : prev))}
                  style={[
                    styles.currencyPill,
                    {
                      backgroundColor: selected ? palette.accent : palette.surface,
                      borderColor: selected ? palette.accent : palette.borderStrong,
                    },
                  ]}
                >
                  <AppText
                    variant="bodyStrong"
                    locale="en"
                    resolvedTheme={resolvedTheme}
                    style={{ color: selected ? "#ffffff" : palette.textPrimary }}
                  >
                    {cur}
                  </AppText>
                </Pressable>
              )
            })}
          </View>

          <View style={{ gap: 6 }}>
            <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign} style={{ fontWeight: "700" }}>
              {ar ? "صالح حتى تاريخ (YYYY-MM-DD) *" : "VALID UNTIL (YYYY-MM-DD) *"}
            </AppText>
            <TextInput
              value={draft.validUntilDate}
              onChangeText={(validUntilDate) =>
                setDraft((prev) => (prev ? { ...prev, validUntilDate } : prev))
              }
              placeholder="YYYY-MM-DD"
              placeholderTextColor={palette.textTertiary}
              style={[
                styles.input,
                { backgroundColor: palette.surface, borderColor: palette.borderStrong, color: palette.textPrimary },
              ]}
            />
            <View style={[styles.quickRow, { flexDirection: rowDirection }]}>
              {[7, 14, 30].map((days) => (
                <Pressable
                  key={days}
                  onPress={() =>
                    setDraft((prev) => (prev ? { ...prev, validUntilDate: addDaysIso(days) } : prev))
                  }
                  style={[
                    styles.quickChip,
                    { backgroundColor: palette.surface, borderColor: palette.border },
                  ]}
                >
                  <AppText variant="caption" tone="accent" locale={locale} resolvedTheme={resolvedTheme} style={{ fontWeight: "600" }}>
                    {ar ? `+${days} يوم` : `+${days}d`}
                  </AppText>
                </Pressable>
              ))}
            </View>
          </View>
        </View>

        {/* Request Services Pricing Lines */}
        <View style={{ gap: 12 }}>
          <AppText variant="title" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
            {ar ? "بنود الخدمات من الطلب" : "Request Service Line Items"}
          </AppText>

          {draft.items.map((line) => {
            const baseM = parseAmountToMinorUnits(line.basePriceText, false)
            const addM = parseAmountToMinorUnits(line.additionalChargesText, true)
            const discM = parseAmountToMinorUnits(line.discountText, true)
            const lineFinal =
              baseM !== null && addM !== null && discM !== null && baseM + addM - discM >= 0
                ? minorUnitsToNumber(baseM + addM - discM)
                : null

            return (
              <View
                key={line.requestServiceId}
                style={[
                  styles.card,
                  {
                    backgroundColor: palette.card,
                    borderColor: line.included ? palette.accent : palette.border,
                    opacity: line.included ? 1 : 0.65,
                  },
                ]}
              >
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: line.included }}
                  onPress={() => updateLine(line.requestServiceId, { included: !line.included })}
                  style={[styles.lineHeader, { flexDirection: rowDirection }]}
                >
                  <View
                    style={[
                      styles.checkbox,
                      {
                        backgroundColor: line.included ? palette.accent : palette.surface,
                        borderColor: line.included ? palette.accent : palette.borderStrong,
                      },
                    ]}
                  >
                    {line.included ? <AppIcon name="check-circle" size={14} color="#ffffff" /> : null}
                  </View>
                  <AppText
                    variant="bodyStrong"
                    tone="primary"
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    style={{ flex: 1 }}
                    align={textAlign}
                  >
                    {getTeamServiceLabel(line.serviceKey, locale)}
                  </AppText>
                  {line.included && lineFinal !== null ? (
                    <AppText variant="bodyStrong" tone="accent" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                      {formatCurrencyAmount(lineFinal, draft.currency, locale)}
                    </AppText>
                  ) : null}
                </Pressable>

                {line.included ? (
                  <View style={{ gap: 10 }}>
                    <View style={[styles.priceGrid, { flexDirection: rowDirection }]}>
                      <View style={{ flex: 1, gap: 4 }}>
                        <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                          {ar ? "السعر الأساسي *" : "Base Price *"}
                        </AppText>
                        <TextInput
                          value={line.basePriceText}
                          onChangeText={(basePriceText) =>
                            updateLine(line.requestServiceId, { basePriceText })
                          }
                          keyboardType="decimal-pad"
                          placeholder="0.00"
                          placeholderTextColor={palette.textTertiary}
                          style={[
                            styles.input,
                            { backgroundColor: palette.surface, borderColor: palette.borderStrong, color: palette.textPrimary },
                          ]}
                        />
                      </View>
                      <View style={{ flex: 1, gap: 4 }}>
                        <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                          {ar ? "رسوم إضافية" : "Extra Charges"}
                        </AppText>
                        <TextInput
                          value={line.additionalChargesText}
                          onChangeText={(additionalChargesText) =>
                            updateLine(line.requestServiceId, { additionalChargesText })
                          }
                          keyboardType="decimal-pad"
                          placeholder="0"
                          placeholderTextColor={palette.textTertiary}
                          style={[
                            styles.input,
                            { backgroundColor: palette.surface, borderColor: palette.borderStrong, color: palette.textPrimary },
                          ]}
                        />
                      </View>
                      <View style={{ flex: 1, gap: 4 }}>
                        <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                          {ar ? "الخصم" : "Discount"}
                        </AppText>
                        <TextInput
                          value={line.discountText}
                          onChangeText={(discountText) =>
                            updateLine(line.requestServiceId, { discountText })
                          }
                          keyboardType="decimal-pad"
                          placeholder="0"
                          placeholderTextColor={palette.textTertiary}
                          style={[
                            styles.input,
                            { backgroundColor: palette.surface, borderColor: palette.borderStrong, color: palette.textPrimary },
                          ]}
                        />
                      </View>
                    </View>

                    <TextInput
                      value={line.note}
                      onChangeText={(note) => updateLine(line.requestServiceId, { note })}
                      placeholder={
                        ar ? "ملاحظة على البند (اختياري)..." : "Line item note (optional)..."
                      }
                      placeholderTextColor={palette.textTertiary}
                      style={[
                        styles.input,
                        {
                          backgroundColor: palette.surface,
                          borderColor: palette.border,
                          color: palette.textPrimary,
                          textAlign,
                        },
                      ]}
                    />
                  </View>
                ) : null}
              </View>
            )
          })}
        </View>

        {/* General Notes + Server-Authoritative Total Summary */}
        <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
          <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign} style={{ fontWeight: "700" }}>
            {ar ? "ملاحظات وشروط العرض للعميل" : "QUOTATION NOTES & TERMS"}
          </AppText>
          <TextInput
            value={draft.notes}
            onChangeText={(notes) => setDraft((prev) => (prev ? { ...prev, notes } : prev))}
            multiline
            numberOfLines={3}
            placeholder={
              ar
                ? "شروط الدفع، مدة التخليص، أو أي ملاحظات للعميل..."
                : "Payment terms, transit notes, or customer remarks..."
            }
            placeholderTextColor={palette.textTertiary}
            style={[
              styles.textArea,
              { backgroundColor: palette.surface, borderColor: palette.borderStrong, color: palette.textPrimary, textAlign },
            ]}
          />

          {/* Total Summary Box */}
          <View
            style={[
              styles.totalBox,
              {
                flexDirection: rowDirection,
                backgroundColor: palette.surface,
                borderColor: palette.borderStrong,
              },
            ]}
          >
            <View style={{ flex: 1 }}>
              <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                {confirmedQuote
                  ? ar
                    ? "الإجمالي المعتمد من الخادم"
                    : "Server Authoritative Total"
                  : ar
                    ? "الإجمالي التقديري قبل الحفظ"
                    : "Estimated Preview Total"}
              </AppText>
              <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                {ar ? "يحسب الخادم الإجمالي النهائي المعتمد" : "Server computes the final authoritative total"}
              </AppText>
            </View>
            <AppText variant="h1" tone="accent" locale="en" resolvedTheme={resolvedTheme} latinDigits>
              {confirmedQuote
                ? formatCurrencyAmount(confirmedQuote.totalAmount, confirmedQuote.currency, locale)
                : liveValidation?.valid
                  ? formatCurrencyAmount(liveValidation.previewTotalAmount, draft.currency, locale)
                  : "—"}
            </AppText>
          </View>

          {/* SEPARATE Save Draft vs Publish Buttons (MOB-035) */}
          <View style={{ gap: 10 }}>
            <Pressable
              accessibilityRole="button"
              disabled={submittingMode !== null || !liveValidation?.valid}
              onPress={() => void handleSubmit("draft")}
              style={[
                styles.draftBtn,
                {
                  backgroundColor: palette.surface,
                  borderColor:
                    submittingMode !== null || !liveValidation?.valid
                      ? palette.border
                      : palette.accent,
                },
              ]}
            >
              <AppText
                variant="bodyStrong"
                tone={submittingMode !== null || !liveValidation?.valid ? "tertiary" : "accent"}
                locale={locale}
                resolvedTheme={resolvedTheme}
              >
                {submittingMode === "draft"
                  ? ar
                    ? "جارٍ حفظ المسودة..."
                    : "Saving draft..."
                  : ar
                    ? "حفظ كمسودة (بدون تنبيه للعميل)"
                    : "Save Draft (No Client Notification)"}
              </AppText>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              disabled={submittingMode !== null || !liveValidation?.valid}
              onPress={() => void handleSubmit("sent")}
              style={[
                styles.publishBtn,
                {
                  backgroundColor:
                    submittingMode !== null || !liveValidation?.valid
                      ? palette.muted
                      : palette.accent,
                },
              ]}
            >
              <AppIcon name="send" size={17} color="#ffffff" />
              <AppText variant="bodyStrong" locale={locale} resolvedTheme="dark" style={{ color: "#ffffff" }}>
                {submittingMode === "sent"
                  ? ar
                    ? "جارٍ نشر العرض..."
                    : "Publishing quote..."
                  : ar
                    ? "نشر عرض السعر وإبلاغ العميل"
                    : "Publish Quote & Notify Client"}
              </AppText>
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  header: {
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: LAYOUT.screenPadding,
    paddingVertical: 10,
    borderBottomWidth: 1,
    gap: 10,
  },
  headerActions: {
    alignItems: "center",
    gap: 6,
  },
  iconButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  scrollContent: {
    padding: LAYOUT.screenPadding,
    gap: 14,
    paddingBottom: 32,
  },
  heroCard: {
    borderRadius: RADIUS.xl,
    padding: 18,
    gap: 8,
  },
  heroTopRow: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  simRow: {
    flexWrap: "wrap",
    gap: 6,
  },
  simChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  card: {
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    padding: 14,
    gap: 12,
  },
  currencyRow: {
    gap: 8,
  },
  currencyPill: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    alignItems: "center",
  },
  quickRow: {
    flexWrap: "wrap",
    gap: 8,
  },
  quickChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  lineHeader: {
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
  priceGrid: {
    gap: 8,
  },
  input: {
    borderWidth: 1,
    borderRadius: RADIUS.md,
    paddingHorizontal: 10,
    height: 42,
    fontSize: 14,
  },
  textArea: {
    borderWidth: 1,
    borderRadius: RADIUS.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 74,
    fontSize: 14,
    textAlignVertical: "top",
  },
  totalBox: {
    alignItems: "center",
    justifyContent: "space-between",
    padding: 12,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    gap: 10,
  },
  draftBtn: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 13,
    borderRadius: RADIUS.md,
    borderWidth: 1.5,
  },
  publishBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 14,
    borderRadius: RADIUS.md,
  },
})
