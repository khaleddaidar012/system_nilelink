/**
 * MOB-018 — Request Details, Live Execution Milestones & Linked Records Screen
 * (100% Pixel-Faithful to Official Figma `Request details` `4:58779..59295`).
 *
 * Guarantees:
 * - Cold-start single-request loading via `GET /api/portal/requests/{id}/tracking`,
 *   `/quotes`, `/invoices`, and `/final-documents` — NEVER downloads all shipments (`export=print`).
 * - Displays exact server stage order & `completedAt` dates; never shows a stage completed
 *   before confirmed on the server.
 * - Strictly separates Request #, UCR, Booking #, and Containers; absent values display
 *   clear empty labels and NEVER fabricate dummy identifiers.
 * - Shows contextual actions ONLY when genuinely available in current server state.
 * - Links Quotes, Invoices, and Documents by their exact server IDs.
 */

import React, { useCallback, useEffect, useState } from "react"
import {
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from "react-native"
import { FigmaActionButton } from "../components/navigation/StickyActionBar"
import {
  ErrorStateView,
  LoadingSkeletonState,
} from "../components/states/SharedStates"
import { BottomSheet, StateBanner, StatusBadge } from "../components/ui"
import { AppIcon } from "../components/ui/AppIcon"
import { AppText } from "../components/ui/AppText"
import { useConnectivityRefresh } from "../offline/useConnectivityRefresh"
import {
  createIsolatedWebPreviewRequestDetails,
  loadSingleRequestDetails,
  type AvailableRequestAction,
  type RequestDetailsData,
} from "../portal/requestDetailsCore"
import { isRtlLocale, type AppLocale } from "../i18n/translations"
import type { NileLinkMobileApiClient } from "../services/apiClient"
import { formatCurrencyAmount, formatDateDMY } from "../theme/formatting"
import {
  getPalette,
  LAYOUT,
  RADIUS,
  type ResolvedTheme,
  type ThemeMode,
} from "../theme/tokens"

export interface RequestDetailsScreenProps {
  apiClient: NileLinkMobileApiClient
  requestId: string
  previewMode?: "full" | "no_ucr"
  locale: AppLocale
  themeMode: ThemeMode
  resolvedTheme: ResolvedTheme
  onChangeLocale: (locale: AppLocale) => void
  onChangeThemeMode: (mode: ThemeMode) => void
  onBack: () => void
  onOpenLinkedQuote?: (quoteId: string) => void
  onOpenLinkedInvoice?: (invoiceId: string) => void
  onOpenLinkedDocument?: (documentId: string) => void
}

function getServiceTitle(serviceKey: string, locale: AppLocale): string {
  const ar = locale === "ar"
  const map: Record<string, { ar: string; en: string }> = {
    sea_freight: { ar: "الشحن البحري", en: "Sea Freight" },
    air_freight: { ar: "الشحن الجوي", en: "Air Freight" },
    land_freight: { ar: "الشحن البري", en: "Land Freight" },
    customs_clearance: { ar: "التخليص الجمركي", en: "Customs Clearance" },
    warehousing: { ar: "التخزين", en: "Warehousing" },
    inland_transportation: { ar: "النقل الداخلي", en: "Inland Transportation" },
  }
  return map[serviceKey] ? (ar ? map[serviceKey]!.ar : map[serviceKey]!.en) : serviceKey
}

function getRequestStatusMeta(status: string, locale: AppLocale): {
  label: string
  tone: "positive" | "warning" | "danger" | "info" | "neutral"
} {
  const ar = locale === "ar"
  switch (status) {
    case "processing":
      return { label: ar ? "قيد التنفيذ" : "Processing", tone: "info" }
    case "quote_provided":
      return { label: ar ? "عرض سعر جاهز" : "Quote ready", tone: "warning" }
    case "quote_accepted":
      return { label: ar ? "تم اعتماد العرض" : "Quote accepted", tone: "positive" }
    case "document_required":
      return { label: ar ? "مطلوب مستندات" : "Docs required", tone: "warning" }
    case "completed":
      return { label: ar ? "مكتمل" : "Completed", tone: "positive" }
    case "cancelled":
      return { label: ar ? "ملغي" : "Cancelled", tone: "danger" }
    default:
      return { label: ar ? "تم الاستلام" : "Submitted", tone: "neutral" }
  }
}

export function RequestDetailsScreen({
  apiClient,
  requestId,
  previewMode = "full",
  locale,
  resolvedTheme,
  onChangeLocale,
  onChangeThemeMode,
  onBack,
  onOpenLinkedQuote,
  onOpenLinkedInvoice,
  onOpenLinkedDocument,
}: RequestDetailsScreenProps) {
  const palette = getPalette(resolvedTheme)
  const heroBg = resolvedTheme === "dark" ? "#1e1c1a" : "#161616"
  const heroText = "#f2eee6"
  const heroMuted = "#b8b0a4"
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"

  const [details, setDetails] = useState<RequestDetailsData | null>(() =>
    Platform.OS === "web"
      ? createIsolatedWebPreviewRequestDetails(locale, previewMode)
      : null,
  )
  const [loading, setLoading] = useState(Platform.OS !== "web")
  const [refreshing, setRefreshing] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [linkedSheet, setLinkedSheet] = useState<{
    title: string
    idLabel: string
    body: string
  } | null>(null)

  useEffect(() => {
    if (Platform.OS === "web") {
      setDetails(createIsolatedWebPreviewRequestDetails(locale, previewMode))
    }
  }, [locale, previewMode])

  const fetchDetails = useCallback(
    async (opts: { isRefresh?: boolean } = {}) => {
      if (opts.isRefresh) setRefreshing(true)
      setLoadError(null)

      if (Platform.OS === "web") {
        await new Promise((r) => setTimeout(r, 150))
        setDetails(createIsolatedWebPreviewRequestDetails(locale, previewMode))
        setLoading(false)
        setRefreshing(false)
        return
      }

      try {
        const data = await loadSingleRequestDetails({
          requestId,
          fetchTracking: (id) => apiClient.getPortalRequestTracking(id),
          fetchQuotes: (id) => apiClient.getPortalRequestQuotes(id),
          fetchInvoices: (id) => apiClient.getPortalRequestInvoices(id),
          fetchFinalDocuments: (id) => apiClient.getPortalRequestFinalDocuments(id),
        })
        setDetails(data)
      } catch (err) {
        setLoadError(
          err instanceof Error
            ? err.message
            : locale === "ar"
              ? "تعذر تحميل تفاصيل الطلب أو السجل غير متاح لحسابك."
              : "Could not load request details or record is unavailable for your account.",
        )
      } finally {
        setLoading(false)
        setRefreshing(false)
      }
    },
    [apiClient, locale, previewMode, requestId],
  )

  useEffect(() => {
    if (Platform.OS !== "web") {
      void fetchDetails()
    }
  }, [fetchDetails])

  useConnectivityRefresh({
    onReconnectOrForeground: () => {
      if (Platform.OS !== "web") {
        void fetchDetails({ isRefresh: true })
      }
    },
  })

  const handleTriggerAction = (action: AvailableRequestAction) => {
    if (action.type === "review_quote" && action.entityId && onOpenLinkedQuote) {
      onOpenLinkedQuote(action.entityId)
      return
    }
    setLinkedSheet({
      title: locale === "ar" ? action.labelAr : action.labelEn,
      idLabel: action.entityId ? `ID: ${action.entityId}` : `Request: ${details?.identifiers.requestNumber ?? requestId}`,
      body: locale === "ar" ? action.hintAr : action.hintEn,
    })
  }

  const statusMeta = details ? getRequestStatusMeta(details.status, locale) : null

  return (
    <View style={[styles.root, { backgroundColor: palette.canvas }]}>
      {/* Top Navigation Header */}
      <View
        style={[
          styles.headerBar,
          { flexDirection: rowDirection, borderBottomColor: palette.border },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={locale === "ar" ? "رجوع" : "Back"}
          onPress={onBack}
          style={[
            styles.circleBtn,
            { backgroundColor: palette.card, borderColor: palette.borderStrong },
          ]}
        >
          <AppIcon name={rtl ? "arrow-right" : "arrow-left"} size={18} color={palette.textPrimary} />
        </Pressable>

        <View style={styles.flexOne}>
          <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
            {locale === "ar" ? "تفاصيل الطلب" : "Request details"}
          </AppText>
          <AppText
            variant="h2"
            tone="primary"
            locale="en"
            resolvedTheme={resolvedTheme}
            latinDigits
            numberOfLines={1}
          >
            {details?.identifiers.requestNumber ?? requestId}
          </AppText>
        </View>

        <View style={[styles.headerControls, { flexDirection: rowDirection }]}>
          <Pressable
            accessibilityRole="button"
            onPress={() => onChangeLocale(locale === "ar" ? "en" : "ar")}
            style={[
              styles.langChip,
              { backgroundColor: palette.card, borderColor: palette.borderStrong },
            ]}
          >
            <AppText variant="caption" tone="primary" locale="en" resolvedTheme={resolvedTheme}>
              {locale === "ar" ? "EN" : "عربي"}
            </AppText>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => onChangeThemeMode(resolvedTheme === "dark" ? "light" : "dark")}
            style={[
              styles.circleBtn,
              { backgroundColor: palette.card, borderColor: palette.borderStrong },
            ]}
          >
            <AppIcon
              name={resolvedTheme === "dark" ? "sun" : "moon"}
              size={16}
              color={palette.textPrimary}
            />
          </Pressable>
        </View>
      </View>

      <ScrollView
        style={styles.root}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void fetchDetails({ isRefresh: true })}
            tintColor={palette.accent}
          />
        }
      >
        {loading ? (
          <LoadingSkeletonState resolvedTheme={resolvedTheme} variant="dashboard" />
        ) : loadError || !details ? (
          <ErrorStateView
            title={locale === "ar" ? "تعذر فتح تفاصيل الطلب" : "Could not open request"}
            description={loadError ?? ""}
            retryLabel={locale === "ar" ? "إعادة المحاولة" : "Retry"}
            locale={locale}
            resolvedTheme={resolvedTheme}
            onRetry={() => void fetchDetails({ isRefresh: true })}
          />
        ) : (
          <>
            {/* ── 1. DARK HERO SUMMARY CARD ───────────────────────────────── */}
            <View style={[styles.heroCard, { backgroundColor: heroBg }]}>
              <View style={[styles.heroTopRow, { flexDirection: rowDirection }]}>
                {statusMeta ? (
                  <StatusBadge
                    label={statusMeta.label}
                    tone={statusMeta.tone}
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                  />
                ) : null}
                <View style={styles.progressPill}>
                  <AppText variant="caption" locale="en" resolvedTheme={resolvedTheme} latinDigits style={styles.progressPillText}>
                    {details.progressPercent}%
                  </AppText>
                </View>
              </View>

              <AppText variant="h2" locale={locale} resolvedTheme={resolvedTheme} style={{ color: heroText }}>
                {details.subject}
              </AppText>

              {details.origin || details.destination ? (
                <View style={[styles.routeRow, { flexDirection: rowDirection }]}>
                  <AppIcon name="ship" size={16} color="#df7b4f" />
                  <AppText variant="bodyStrong" locale={locale} resolvedTheme={resolvedTheme} style={{ color: heroText }}>
                    {details.origin ?? "—"}
                  </AppText>
                  <AppIcon name={rtl ? "arrow-left" : "arrow-right"} size={15} color={heroMuted} />
                  <AppText variant="bodyStrong" locale={locale} resolvedTheme={resolvedTheme} style={{ color: heroText }}>
                    {details.destination ?? "—"}
                  </AppText>
                </View>
              ) : null}

              <AppText variant="caption" locale={locale} resolvedTheme={resolvedTheme} style={{ color: heroMuted }}>
                {locale === "ar"
                  ? `المرحلة الحالية: ${details.currentStageAr ?? statusMeta?.label ?? ""}`
                  : `Current stage: ${details.currentStageEn ?? statusMeta?.label ?? ""}`}
              </AppText>

              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${details.progressPercent}%` }]} />
              </View>
            </View>

            {/* ── 2. AVAILABLE CONTEXTUAL ACTIONS (ONLY WHEN AVAILABLE!) ─── */}
            {details.availableActions.map((act) => (
              <View
                key={act.type}
                style={[
                  styles.actionCard,
                  { backgroundColor: palette.card, borderColor: palette.accent },
                ]}
              >
                <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                  {locale === "ar" ? act.labelAr : act.labelEn}
                </AppText>
                <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                  {locale === "ar" ? act.hintAr : act.hintEn}
                </AppText>
                <FigmaActionButton
                  label={locale === "ar" ? act.labelAr : act.labelEn}
                  variant="primary"
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                  onPress={() => handleTriggerAction(act)}
                />
              </View>
            ))}

            {/* ── 3. SEPARATED IDENTIFIERS: REQUEST #, UCR, BOOKING, CONTAINERS ─ */}
            <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
              <AppText variant="label" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                {locale === "ar" ? "المعرّفات وبيانات الشحنة" : "Identifiers & shipment references"}
              </AppText>

              <View style={[styles.identGrid, { flexDirection: rowDirection }]}>
                <View style={[styles.identCell, { backgroundColor: palette.surface, borderColor: palette.border }]}>
                  <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme}>
                    {locale === "ar" ? "رقم الطلب" : "Request #"}
                  </AppText>
                  <AppText variant="bodyStrong" tone="primary" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                    {details.identifiers.requestNumber}
                  </AppText>
                </View>

                <View style={[styles.identCell, { backgroundColor: palette.surface, borderColor: palette.border }]}>
                  <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme}>
                    {locale === "ar" ? "رقم UCR الجمركي" : "Customs UCR"}
                  </AppText>
                  <AppText
                    variant="bodyStrong"
                    tone={details.identifiers.ucr ? "primary" : "tertiary"}
                    locale={details.identifiers.ucr ? "en" : locale}
                    resolvedTheme={resolvedTheme}
                    latinDigits
                  >
                    {details.identifiers.ucr ?? (locale === "ar" ? "غير مسجل بعد" : "Not provided yet")}
                  </AppText>
                </View>

                <View style={[styles.identCell, { backgroundColor: palette.surface, borderColor: palette.border }]}>
                  <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme}>
                    {locale === "ar" ? "رقم الحجز (Booking)" : "Booking #"}
                  </AppText>
                  <AppText
                    variant="bodyStrong"
                    tone={details.identifiers.bookingNumber ? "primary" : "tertiary"}
                    locale={details.identifiers.bookingNumber ? "en" : locale}
                    resolvedTheme={resolvedTheme}
                    latinDigits
                  >
                    {details.identifiers.bookingNumber ?? (locale === "ar" ? "غير مسجل بعد" : "Not assigned yet")}
                  </AppText>
                </View>

                <View style={[styles.identCell, { backgroundColor: palette.surface, borderColor: palette.border }]}>
                  <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme}>
                    {locale === "ar" ? "الحاويات" : "Containers"}
                  </AppText>
                  <AppText
                    variant="bodyStrong"
                    tone={details.identifiers.containers.length > 0 || details.identifiers.containerCount ? "primary" : "tertiary"}
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    latinDigits
                  >
                    {details.identifiers.containers.length > 0
                      ? `${details.identifiers.containers.length}${details.identifiers.containerSize ? ` · ${details.identifiers.containerSize}` : ""}`
                      : details.identifiers.containerCount
                        ? `${details.identifiers.containerCount}${details.identifiers.containerSize ? ` · ${details.identifiers.containerSize}` : ""}`
                        : locale === "ar"
                          ? "لم تُضف حاويات بعد"
                          : "No containers yet"}
                  </AppText>
                </View>
              </View>

              {details.identifiers.containers.length > 0 ? (
                <View style={[styles.containersWrap, { flexDirection: rowDirection }]}>
                  {details.identifiers.containers.map((cn) => (
                    <View
                      key={cn}
                      style={[
                        styles.containerChip,
                        { backgroundColor: palette.accentSoft, borderColor: palette.accent },
                      ]}
                    >
                      <AppIcon name="container" size={13} color={palette.accent} />
                      <AppText variant="caption" tone="accent" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                        {cn}
                      </AppText>
                    </View>
                  ))}
                </View>
              ) : null}
            </View>

            {/* ── 4. LIVE EXECUTION MILESTONES (EXACT SERVER ORDER) ──────── */}
            <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
              <AppText variant="label" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                {locale === "ar" ? "مراحل التنفيذ والتتبع الحي" : "Live execution milestones"}
              </AppText>

              {details.serviceTracking.map((track) => (
                <View key={track.serviceId} style={styles.trackBlock}>
                  <View style={[styles.trackHeader, { flexDirection: rowDirection }]}>
                    <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                      {`${track.executionOrder}. ${getServiceTitle(track.serviceKey, locale)}`}
                    </AppText>
                    <StatusBadge
                      label={
                        track.isCompleted
                          ? locale === "ar"
                            ? "مكتمل"
                            : "Completed"
                          : track.executionLocked
                            ? locale === "ar"
                              ? "بانتظار الخدمة السابقة"
                              : "Queued"
                            : locale === "ar"
                              ? "قيد التنفيذ"
                              : "Active"
                      }
                      tone={track.isCompleted ? "positive" : track.executionLocked ? "neutral" : "info"}
                      locale={locale}
                      resolvedTheme={resolvedTheme}
                    />
                  </View>

                  <View style={styles.stagesList}>
                    {track.stages.map((st, idx) => {
                      const isDone = st.status === "completed"
                      const isCurrent = st.status === "in_progress"
                      return (
                        <View key={st.stageKey} style={[styles.stageRow, { flexDirection: rowDirection }]}>
                          <View style={styles.stageIndicatorCol}>
                            <View
                              style={[
                                styles.stageDot,
                                {
                                  backgroundColor: isDone
                                    ? palette.positive
                                    : isCurrent
                                      ? palette.accent
                                      : palette.muted,
                                  borderColor: isCurrent ? palette.accent : "transparent",
                                },
                              ]}
                            >
                              {isDone ? <AppIcon name="check-circle" size={12} color="#ffffff" /> : null}
                            </View>
                            {idx < track.stages.length - 1 ? (
                              <View
                                style={[
                                  styles.stageLine,
                                  { backgroundColor: isDone ? palette.positive : palette.border },
                                ]}
                              />
                            ) : null}
                          </View>

                          <View style={[styles.flexOne, styles.stageTextCol]}>
                            <View style={[styles.stageTopLine, { flexDirection: rowDirection }]}>
                              <AppText
                                variant={isCurrent || isDone ? "bodyStrong" : "body"}
                                tone={isDone || isCurrent ? "primary" : "tertiary"}
                                locale={locale}
                                resolvedTheme={resolvedTheme}
                                style={styles.flexOne}
                              >
                                {locale === "ar" ? st.labelAr : st.labelEn}
                              </AppText>
                              {isDone && st.completedAt ? (
                                <AppText variant="caption" tone="positive" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                                  {formatDateDMY(st.completedAt)}
                                </AppText>
                              ) : isCurrent ? (
                                <AppText variant="caption" tone="accent" locale={locale} resolvedTheme={resolvedTheme}>
                                  {locale === "ar" ? "المرحلة الحالية" : "In progress"}
                                </AppText>
                              ) : (
                                <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme}>
                                  {locale === "ar" ? "قادمة" : "Upcoming"}
                                </AppText>
                              )}
                            </View>
                            {st.staffNote ? (
                              <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                                {st.staffNote}
                              </AppText>
                            ) : null}
                          </View>
                        </View>
                      )
                    })}
                  </View>
                </View>
              ))}
            </View>

            {/* ── 5. LINKED RECORDS (QUOTE, INVOICES, FINAL DOCUMENTS BY ID) ─ */}
            <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
              <AppText variant="label" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                {locale === "ar" ? "العروض والفواتير والمستندات المرتبطة" : "Linked quotes, invoices & documents"}
              </AppText>

              {(details.partialErrors.quotes ||
                details.partialErrors.invoices ||
                details.partialErrors.finalDocuments) ? (
                <StateBanner
                  tone="warning"
                  message={
                    locale === "ar"
                      ? "تعذر جلب أحد السجلات المرتبطة مؤقتًا؛ اسحب للتحديث."
                      : "Some linked records could not load temporarily; pull to refresh."
                  }
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                />
              ) : null}

              {/* Linked Quote */}
              {details.quote ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    if (onOpenLinkedQuote) onOpenLinkedQuote(details.quote!.id)
                    else
                      setLinkedSheet({
                        title: details.quote!.quoteNumber,
                        idLabel: `Quote ID: ${details.quote!.id}`,
                        body: formatCurrencyAmount(details.quote!.totalAmount, details.quote!.currency, locale),
                      })
                  }}
                  style={[
                    styles.linkedRow,
                    { flexDirection: rowDirection, backgroundColor: palette.surface, borderColor: palette.border },
                  ]}
                >
                  <View style={[styles.linkedIcon, { backgroundColor: palette.infoSoft }]}>
                    <AppIcon name="quotes" size={17} color={palette.info} />
                  </View>
                  <View style={styles.flexOne}>
                    <AppText variant="bodyStrong" tone="primary" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                      {details.quote.quoteNumber}
                    </AppText>
                    <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} latinDigits>
                      {formatCurrencyAmount(details.quote.totalAmount, details.quote.currency, locale)}
                    </AppText>
                  </View>
                  <AppIcon name={rtl ? "chevron-left" : "chevron-right"} size={16} color={palette.textTertiary} />
                </Pressable>
              ) : null}

              {/* Linked Invoices */}
              {details.invoices.map((inv) => (
                <Pressable
                  key={inv.id}
                  accessibilityRole="button"
                  onPress={() => {
                    if (onOpenLinkedInvoice) onOpenLinkedInvoice(inv.id)
                    else
                      setLinkedSheet({
                        title: inv.invoiceNumber,
                        idLabel: `Invoice ID: ${inv.id}`,
                        body: `${inv.total} ${inv.currency} · ${inv.status}`,
                      })
                  }}
                  style={[
                    styles.linkedRow,
                    { flexDirection: rowDirection, backgroundColor: palette.surface, borderColor: palette.border },
                  ]}
                >
                  <View style={[styles.linkedIcon, { backgroundColor: palette.accentSoft }]}>
                    <AppIcon name="invoice" size={17} color={palette.accent} />
                  </View>
                  <View style={styles.flexOne}>
                    <AppText variant="bodyStrong" tone="primary" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                      {inv.invoiceNumber}
                    </AppText>
                    <AppText variant="caption" tone="secondary" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                      {`${inv.total} ${inv.currency}`}
                    </AppText>
                  </View>
                  <AppIcon name={rtl ? "chevron-left" : "chevron-right"} size={16} color={palette.textTertiary} />
                </Pressable>
              ))}

              {/* Linked Final Documents */}
              {details.finalDocuments.map((doc) => (
                <Pressable
                  key={doc.id}
                  accessibilityRole="button"
                  onPress={() => {
                    if (onOpenLinkedDocument) onOpenLinkedDocument(doc.id)
                    else
                      setLinkedSheet({
                        title: doc.title,
                        idLabel: `Document ID: ${doc.id}`,
                        body: `${doc.fileName} · ${doc.fileUrl}`,
                      })
                  }}
                  style={[
                    styles.linkedRow,
                    { flexDirection: rowDirection, backgroundColor: palette.surface, borderColor: palette.border },
                  ]}
                >
                  <View style={[styles.linkedIcon, { backgroundColor: palette.positiveSoft }]}>
                    <AppIcon name="legal-documents" size={17} color={palette.positive} />
                  </View>
                  <View style={styles.flexOne}>
                    <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                      {doc.title}
                    </AppText>
                    <AppText variant="caption" tone="secondary" locale="en" resolvedTheme={resolvedTheme}>
                      {doc.fileName}
                    </AppText>
                  </View>
                  <AppIcon name={rtl ? "chevron-left" : "chevron-right"} size={16} color={palette.textTertiary} />
                </Pressable>
              ))}

              {!details.quote && details.invoices.length === 0 && details.finalDocuments.length === 0 ? (
                <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme}>
                  {locale === "ar"
                    ? "لم تصدر عروض أسعار أو فواتير أو مستندات نهائية لهذا الطلب بعد."
                    : "No quotes, invoices, or final documents have been issued for this request yet."}
                </AppText>
              ) : null}
            </View>

            {/* ── 6. CHRONOLOGICAL ACTIVITY TIMELINE ─────────────────────── */}
            {details.timeline.length > 0 ? (
              <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
                <AppText variant="label" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                  {locale === "ar" ? "سجل التحديثات والتواريخ" : "Chronological activity log"}
                </AppText>

                {details.timeline.map((ev, idx) => (
                  <View
                    key={ev.id}
                    style={[
                      styles.timelineRow,
                      {
                        flexDirection: rowDirection,
                        borderTopColor: palette.border,
                        borderTopWidth: idx === 0 ? 0 : StyleSheet.hairlineWidth,
                      },
                    ]}
                  >
                    <View style={styles.flexOne}>
                      <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                        {ev.title}
                      </AppText>
                      {ev.comment ? (
                        <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                          {ev.comment}
                        </AppText>
                      ) : null}
                    </View>
                    {ev.createdAt ? (
                      <AppText variant="caption" tone="tertiary" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                        {formatDateDMY(ev.createdAt)}
                      </AppText>
                    ) : null}
                  </View>
                ))}
              </View>
            ) : null}
          </>
        )}
      </ScrollView>

      {/* Linked Entity / Contextual Action Info Sheet */}
      <BottomSheet
        visible={linkedSheet !== null}
        title={linkedSheet?.title ?? ""}
        onClose={() => setLinkedSheet(null)}
        locale={locale}
        resolvedTheme={resolvedTheme}
      >
        {linkedSheet ? (
          <View style={styles.sheetBody}>
            <AppText variant="caption" tone="tertiary" locale="en" resolvedTheme={resolvedTheme}>
              {linkedSheet.idLabel}
            </AppText>
            <AppText variant="body" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
              {linkedSheet.body}
            </AppText>
            <FigmaActionButton
              label={locale === "ar" ? "تم" : "Done"}
              variant="primary"
              locale={locale}
              resolvedTheme={resolvedTheme}
              onPress={() => setLinkedSheet(null)}
            />
          </View>
        ) : null}
      </BottomSheet>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  headerBar: {
    alignItems: "center",
    gap: 12,
    paddingHorizontal: LAYOUT.screenPadding,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerControls: { alignItems: "center", gap: 8 },
  langChip: {
    height: 34,
    paddingHorizontal: 10,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  circleBtn: {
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
    borderRadius: 20,
    padding: 18,
    gap: 12,
  },
  heroTopRow: {
    alignItems: "center",
    justifyContent: "space-between",
  },
  progressPill: {
    backgroundColor: "rgba(223, 123, 79, 0.22)",
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: RADIUS.pill,
  },
  progressPillText: {
    color: "#df7b4f",
    fontWeight: "700",
  },
  routeRow: {
    alignItems: "center",
    gap: 8,
  },
  progressTrack: {
    height: 6,
    borderRadius: RADIUS.pill,
    backgroundColor: "rgba(255,255,255,0.14)",
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    borderRadius: RADIUS.pill,
    backgroundColor: "#df7b4f",
  },
  actionCard: {
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    padding: 14,
    gap: 10,
  },
  card: {
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  identGrid: {
    flexWrap: "wrap",
    gap: 8,
  },
  identCell: {
    width: "48.5%",
    borderRadius: RADIUS.md,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 10,
    gap: 4,
  },
  containersWrap: {
    flexWrap: "wrap",
    gap: 6,
  },
  containerChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  trackBlock: {
    gap: 10,
  },
  trackHeader: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  stagesList: {
    gap: 2,
  },
  stageRow: {
    gap: 10,
    minHeight: 42,
  },
  stageIndicatorCol: {
    width: 20,
    alignItems: "center",
  },
  stageDot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  stageLine: {
    width: 2,
    flex: 1,
    marginVertical: 2,
  },
  stageTextCol: {
    paddingBottom: 12,
    gap: 3,
  },
  stageTopLine: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  linkedRow: {
    alignItems: "center",
    gap: 10,
    padding: 12,
    borderRadius: RADIUS.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  linkedIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  timelineRow: {
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 10,
    paddingTop: 10,
  },
  flexOne: { flex: 1 },
  sheetBody: { gap: 12 },
})
