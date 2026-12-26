/**
 * MOB-022 — Invoice Details & Authorized PDF Download Screen
 * (Matched to Official Figma `Invoice details` `4:62838..63072`).
 *
 * Guarantees:
 * - Opens directly by `invoiceId` (`GET /api/portal/invoices/{id}`, falling back gracefully to
 *   `GET /api/portal/financials` if needed) — works from notification deep links.
 * - Displays exact server total, paid, remaining balance, itemized lines/groups, and payment
 *   history (including partial payments recorded on the web portal).
 * - NEVER exposes internal staff notes (`internalNotes`) and NEVER includes a payment gateway.
 * - Downloads/opens the official PDF exclusively from `/api/portal/invoices/{id}/pdf` with a
 *   clear Retry button on failure.
 * - Offline cached snapshots ALWAYS display their exact `cachedAtIso` last-updated timestamp.
 */

import React, { useCallback, useEffect, useState } from "react"
import {
  AppState,
  Linking,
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
import { StateBanner, StatusBadge } from "../components/ui"
import { AppIcon } from "../components/ui/AppIcon"
import { AppText } from "../components/ui/AppText"
import { useConnectivityRefresh } from "../offline/useConnectivityRefresh"
import { mobileOfflineCache } from "../offline/offlineStorage"
import { subscribePortalLiveEvents } from "../notifications/portalEventsClient"
import {
  createIsolatedWebPreviewFinancials,
  formatCachedSnapshotTimestamp,
  parsePortalFinancialsResponse,
  parsePortalInvoiceDetailResponse,
  type CustomerInvoiceView,
  type PortalFinancialsData,
} from "../portal/invoicesCore"
import { getInvoiceDocTypeLabel, getInvoiceStatusMeta } from "./InvoicesListScreen"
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

export type InvoiceDetailPreviewSim = "normal" | "pdf_error" | "cached"

export interface InvoiceDetailsScreenProps {
  apiClient: NileLinkMobileApiClient
  invoiceId: string
  accountScopeUserId?: string | null
  previewSim?: InvoiceDetailPreviewSim
  locale: AppLocale
  themeMode: ThemeMode
  resolvedTheme: ResolvedTheme
  onChangeLocale: (locale: AppLocale) => void
  onChangeThemeMode: (mode: ThemeMode) => void
  onBack: () => void
  onOpenLinkedRequest?: (requestId: string) => void
}

function getPaymentMethodLabel(method: string, locale: AppLocale): string {
  const ar = locale === "ar"
  const map: Record<string, { ar: string; en: string }> = {
    bank_transfer: { ar: "تحويل بنكي", en: "Bank transfer" },
    cash: { ar: "نقدي", en: "Cash" },
    check: { ar: "شيك بنكي", en: "Cheque" },
    cheque: { ar: "شيك بنكي", en: "Cheque" },
    instapay: { ar: "إنستاباي", en: "InstaPay" },
    vodafone_cash: { ar: "محفظة إلكترونية", en: "Mobile wallet" },
  }
  return map[method] ? (ar ? map[method]!.ar : map[method]!.en) : method
}

export function InvoiceDetailsScreen({
  apiClient,
  invoiceId,
  accountScopeUserId = null,
  previewSim = "normal",
  locale,
  resolvedTheme,
  onChangeLocale,
  onChangeThemeMode,
  onBack,
  onOpenLinkedRequest,
}: InvoiceDetailsScreenProps) {
  const palette = getPalette(resolvedTheme)
  const heroBg = resolvedTheme === "dark" ? "#1e1c1a" : "#161616"
  const heroText = "#f2eee6"
  const heroMuted = "#b8b0a4"
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"

  const resolvePreviewInvoice = useCallback((): CustomerInvoiceView => {
    const dataset = createIsolatedWebPreviewFinancials(locale)
    return dataset.invoices.find((i) => i.id === invoiceId) ?? dataset.invoices[0]!
  }, [invoiceId, locale])

  const [invoice, setInvoice] = useState<CustomerInvoiceView | null>(() =>
    Platform.OS === "web" ? resolvePreviewInvoice() : null,
  )
  const [cachedAtIso, setCachedAtIso] = useState<string | null>(() =>
    Platform.OS === "web" && previewSim === "cached" ? "2026-12-26T18:15:00.000Z" : null,
  )
  const [loading, setLoading] = useState(Platform.OS !== "web")
  const [refreshing, setRefreshing] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [pdfBusy, setPdfBusy] = useState(false)
  const [pdfFeedback, setPdfFeedback] = useState<{
    tone: "positive" | "danger"
    message: string
    retryable?: boolean
  } | null>(() =>
    Platform.OS === "web" && previewSim === "pdf_error"
      ? {
          tone: "danger",
          retryable: true,
          message:
            locale === "ar"
              ? "تعذر تنزيل ملف PDF للفاتورة بسبب انقطاع الاتصال بالخادم — اضغط إعادة المحاولة."
              : "Could not download the invoice PDF due to a connection issue — tap Retry.",
        }
      : null,
  )

  useEffect(() => {
    if (Platform.OS === "web") {
      setInvoice(resolvePreviewInvoice())
      setCachedAtIso(previewSim === "cached" ? "2026-12-26T18:15:00.000Z" : null)
      setPdfFeedback(
        previewSim === "pdf_error"
          ? {
              tone: "danger",
              retryable: true,
              message:
                locale === "ar"
                  ? "تعذر تنزيل ملف PDF للفاتورة بسبب انقطاع الاتصال بالخادم — اضغط إعادة المحاولة."
                  : "Could not download the invoice PDF due to a connection issue — tap Retry.",
            }
          : null,
      )
    }
  }, [locale, previewSim, resolvePreviewInvoice])

  const fetchInvoice = useCallback(
    async (opts: { isRefresh?: boolean } = {}) => {
      if (opts.isRefresh) setRefreshing(true)
      setLoadError(null)

      if (Platform.OS === "web") {
        await new Promise((r) => setTimeout(r, 140))
        setInvoice(resolvePreviewInvoice())
        setCachedAtIso(previewSim === "cached" ? "2026-12-26T18:15:00.000Z" : null)
        setLoading(false)
        setRefreshing(false)
        return
      }

      const scopeId = accountScopeUserId ?? apiClient.scopeGuard.getScope()?.userId ?? null
      try {
        let resolved: CustomerInvoiceView | null = null
        try {
          const detailRaw = await apiClient.getPortalInvoice(invoiceId)
          resolved = parsePortalInvoiceDetailResponse(detailRaw, Date.now())
        } catch (detailErr) {
          // Graceful compatibility fallback ONLY if endpoint isn't deployed yet (404/405) — NEVER on 403!
          const status = (detailErr as { httpStatus?: number } | null)?.httpStatus
          if (status === 405) {
            const listRaw = await apiClient.listPortalFinancials()
            const parsed = parsePortalFinancialsResponse(listRaw, Date.now())
            resolved = parsed.invoices.find((i) => i.id === invoiceId) ?? null
          } else {
            throw detailErr
          }
        }

        if (!resolved) {
          throw new Error(
            locale === "ar"
              ? "الفاتورة غير موجودة أو لا تملك صلاحية عرضها."
              : "Invoice not found or access denied.",
          )
        }
        setInvoice(resolved)
        setCachedAtIso(null)
      } catch (err) {
        // Offline / transient fallback from encrypted account-scoped cache WITH last-updated timestamp!
        const code = (err as { code?: string } | null)?.code
        if (scopeId && (code === "network_offline" || code === "server_error")) {
          const cached = await mobileOfflineCache.read<PortalFinancialsData>(scopeId, "invoices")
          const matched = cached.snapshot?.data.invoices.find((i) => i.id === invoiceId) ?? null
          if (cached.source === "cache" && cached.snapshot && matched) {
            setInvoice(matched)
            setCachedAtIso(cached.snapshot.cachedAtIso)
            setLoadError(null)
            setLoading(false)
            setRefreshing(false)
            return
          }
        }
        setLoadError(
          err instanceof Error
            ? err.message
            : locale === "ar"
              ? "تعذر فتح الفاتورة أو لا تملك صلاحية الوصول إليها."
              : "Could not open this invoice or access is restricted.",
        )
      } finally {
        setLoading(false)
        setRefreshing(false)
      }
    },
    [accountScopeUserId, apiClient, invoiceId, locale, previewSim, resolvePreviewInvoice],
  )

  useEffect(() => {
    if (Platform.OS !== "web") {
      void fetchInvoice()
    }
  }, [fetchInvoice])

  useEffect(() => {
    if (Platform.OS === "web") return
    const sub = AppState.addEventListener("change", (next) => {
      if (next === "active") void fetchInvoice({ isRefresh: true })
    })
    return () => sub.remove()
  }, [fetchInvoice])

  useEffect(() => {
    if (Platform.OS === "web") return
    return subscribePortalLiveEvents({
      url: apiClient.getPortalEventsUrl(),
      onEvent: (ev) => {
        if (ev === "notification" || ev === "account_updated" || ev === "request_updated") {
          void fetchInvoice({ isRefresh: true })
        }
      },
      onReconnectRefetch: () => {
        void fetchInvoice({ isRefresh: true })
      },
    })
  }, [apiClient, fetchInvoice])

  useConnectivityRefresh({
    onReconnectOrForeground: () => {
      if (Platform.OS !== "web") void fetchInvoice({ isRefresh: true })
    },
  })

  const handleOpenInvoicePdf = async () => {
    if (!invoice || pdfBusy) return
    setPdfBusy(true)
    setPdfFeedback(null)

    try {
      if (Platform.OS === "web") {
        await new Promise((r) => setTimeout(r, 260))
        if (previewSim === "pdf_error") {
          throw new Error(
            locale === "ar"
              ? "فشل تنزيل PDF للفاتورة — تحقق من الاتصال وأعد المحاولة."
              : "Invoice PDF download failed — check connection and retry.",
          )
        }
        setPdfFeedback({
          tone: "positive",
          message:
            locale === "ar"
              ? `تم تجهيز ملف PDF الرسمي للفاتورة ${invoice.displayNumber} من المسار المصرح /api/portal/invoices/${invoice.id}/pdf.`
              : `Authorized PDF ready for ${invoice.displayNumber} via /api/portal/invoices/${invoice.id}/pdf.`,
        })
        return
      }

      // 1. Verify authenticated PDF download directly from the authorized backend route
      const downloaded = await apiClient.downloadPortalInvoicePdf(invoice.id, locale)
      // 2. Hand off the verified authorized PDF URL to the OS viewer/downloader
      const canOpen = await Linking.canOpenURL(downloaded.url).catch(() => true)
      if (canOpen) {
        await Linking.openURL(downloaded.url)
      }
      setPdfFeedback({
        tone: "positive",
        message:
          locale === "ar"
            ? `تم فتح ملف الفاتورة (${downloaded.filename}) بنجاح.`
            : `Opened invoice PDF (${downloaded.filename}).`,
      })
    } catch (err) {
      setPdfFeedback({
        tone: "danger",
        retryable: true,
        message:
          err instanceof Error
            ? err.message
            : locale === "ar"
              ? "تعذر تنزيل ملف PDF للفاتورة حاليًا."
              : "Could not download the invoice PDF right now.",
      })
    } finally {
      setPdfBusy(false)
    }
  }

  const statusMeta = invoice ? getInvoiceStatusMeta(invoice.status, locale) : null
  const paidPct =
    invoice && invoice.totalAmount > 0
      ? Math.min(100, Math.round((invoice.paidAmount / invoice.totalAmount) * 100))
      : 0

  return (
    <View style={[styles.root, { backgroundColor: palette.canvas }]}>
      {/* Header */}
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
            {invoice ? getInvoiceDocTypeLabel(invoice.documentType, locale) : locale === "ar" ? "تفاصيل الفاتورة" : "Invoice details"}
          </AppText>
          <AppText variant="h2" tone="primary" locale="en" resolvedTheme={resolvedTheme} latinDigits numberOfLines={1}>
            {invoice?.displayNumber ?? invoiceId}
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
            onRefresh={() => void fetchInvoice({ isRefresh: true })}
            tintColor={palette.accent}
          />
        }
      >
        {/* Offline Cached Snapshot Banner (MOB-022 AC #2) */}
        {cachedAtIso ? (
          <StateBanner
            tone="warning"
            message={formatCachedSnapshotTimestamp(cachedAtIso, locale)}
            locale={locale}
            resolvedTheme={resolvedTheme}
          />
        ) : null}

        {loading ? (
          <LoadingSkeletonState resolvedTheme={resolvedTheme} variant="dashboard" />
        ) : loadError || !invoice ? (
          <ErrorStateView
            title={locale === "ar" ? "تعذر فتح الفاتورة" : "Could not open invoice"}
            description={loadError ?? ""}
            retryLabel={locale === "ar" ? "إعادة المحاولة" : "Retry"}
            locale={locale}
            resolvedTheme={resolvedTheme}
            onRetry={() => void fetchInvoice({ isRefresh: true })}
          />
        ) : (
          <>
            {/* Dark Obsidian Balance Hero Card */}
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
                <View style={styles.currencyTag}>
                  <AppText variant="caption" locale="en" resolvedTheme={resolvedTheme} style={styles.currencyTagText}>
                    {invoice.currency}
                  </AppText>
                </View>
              </View>

              <View style={styles.balanceWrap}>
                <AppText variant="caption" locale={locale} resolvedTheme={resolvedTheme} style={{ color: heroMuted }}>
                  {locale === "ar" ? "المبلغ المتبقي المستحق" : "Remaining balance due"}
                </AppText>
                <AppText variant="display" locale="en" resolvedTheme={resolvedTheme} latinDigits style={{ color: heroText }}>
                  {formatCurrencyAmount(invoice.remainingAmount, invoice.currency, locale)}
                </AppText>
              </View>

              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${paidPct}%` }]} />
              </View>

              <View style={[styles.heroSplit, { flexDirection: rowDirection }]}>
                <View style={styles.flexOne}>
                  <AppText variant="caption" locale={locale} resolvedTheme={resolvedTheme} style={{ color: heroMuted }}>
                    {locale === "ar" ? "إجمالي الفاتورة" : "Invoice total"}
                  </AppText>
                  <AppText variant="bodyStrong" locale="en" resolvedTheme={resolvedTheme} latinDigits style={{ color: heroText }}>
                    {formatCurrencyAmount(invoice.totalAmount, invoice.currency, locale)}
                  </AppText>
                </View>
                <View style={styles.flexOne}>
                  <AppText variant="caption" locale={locale} resolvedTheme={resolvedTheme} style={{ color: heroMuted }}>
                    {locale === "ar" ? "المدفوع حتى الآن" : "Paid to date"}
                  </AppText>
                  <AppText variant="bodyStrong" locale="en" resolvedTheme={resolvedTheme} latinDigits style={{ color: "#4fb477" }}>
                    {formatCurrencyAmount(invoice.paidAmount, invoice.currency, locale)}
                  </AppText>
                </View>
              </View>

              <View style={[styles.datesRow, { flexDirection: rowDirection }]}>
                {invoice.issueDate ? (
                  <AppText variant="caption" locale={locale} resolvedTheme={resolvedTheme} latinDigits style={{ color: heroMuted }}>
                    {locale === "ar"
                      ? `تاريخ الإصدار: ${formatDateDMY(invoice.issueDate)}`
                      : `Issued: ${formatDateDMY(invoice.issueDate)}`}
                  </AppText>
                ) : null}
                {invoice.dueDate ? (
                  <AppText
                    variant="caption"
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    latinDigits
                    style={{ color: invoice.isOverdue ? "#f08585" : heroMuted }}
                  >
                    {locale === "ar"
                      ? `الاستحقاق: ${formatDateDMY(invoice.dueDate)}`
                      : `Due: ${formatDateDMY(invoice.dueDate)}`}
                  </AppText>
                ) : null}
              </View>
            </View>

            {/* PDF Download Feedback + Retry Banner */}
            {pdfFeedback ? (
              <View style={styles.feedbackWrap}>
                <StateBanner
                  tone={pdfFeedback.tone}
                  message={pdfFeedback.message}
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                />
                {pdfFeedback.retryable ? (
                  <FigmaActionButton
                    label={locale === "ar" ? "إعادة محاولة تنزيل PDF" : "Retry PDF download"}
                    variant="secondary"
                    icon="refresh-cw"
                    loading={pdfBusy}
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    onPress={() => void handleOpenInvoicePdf()}
                  />
                ) : null}
              </View>
            ) : null}

            {/* Linked Request / Shipment Card */}
            {invoice.shipment?.requestId || invoice.shipment?.trackingNumber ? (
              <Pressable
                accessibilityRole="button"
                disabled={!invoice.shipment?.requestId || !onOpenLinkedRequest}
                onPress={() => {
                  if (invoice.shipment?.requestId) onOpenLinkedRequest?.(invoice.shipment.requestId)
                }}
                style={[
                  styles.linkedCard,
                  { flexDirection: rowDirection, backgroundColor: palette.card, borderColor: palette.border },
                ]}
              >
                <View style={[styles.iconTile, { backgroundColor: palette.accentSoft }]}>
                  <AppIcon name="ship" size={18} color={palette.accent} />
                </View>
                <View style={styles.flexOne}>
                  <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                    {locale === "ar" ? "الطلب والشحنة المرتبطة" : "Linked request & shipment"}
                  </AppText>
                  <AppText variant="bodyStrong" tone="primary" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                    {invoice.shipment.trackingNumber ?? invoice.shipment.requestId}
                  </AppText>
                  {invoice.shipment.origin || invoice.shipment.destination ? (
                    <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme}>
                      {`${invoice.shipment.origin ?? "—"} → ${invoice.shipment.destination ?? "—"}`}
                    </AppText>
                  ) : null}
                </View>
                {invoice.shipment.requestId && onOpenLinkedRequest ? (
                  <AppIcon name={rtl ? "chevron-left" : "chevron-right"} size={17} color={palette.textTertiary} />
                ) : null}
              </Pressable>
            ) : null}

            {/* Itemized Line Items / Accounting Stage Groups */}
            <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
              <AppText variant="label" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                {locale === "ar" ? "بنود الفاتورة" : "Invoice items"}
              </AppText>

              {invoice.groups.length > 0
                ? invoice.groups.map((grp, gIdx) => (
                    <View
                      key={`${grp.stage}_${gIdx}`}
                      style={[
                        styles.itemRowBlock,
                        {
                          borderTopColor: palette.border,
                          borderTopWidth: gIdx === 0 ? 0 : StyleSheet.hairlineWidth,
                        },
                      ]}
                    >
                      <View style={[styles.rowBetween, { flexDirection: rowDirection }]}>
                        <AppText variant="bodyStrong" tone="accent" locale={locale} resolvedTheme={resolvedTheme}>
                          {grp.stage}
                        </AppText>
                        <AppText variant="bodyStrong" tone="primary" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                          {formatCurrencyAmount(grp.total, invoice.currency, locale)}
                        </AppText>
                      </View>
                      {grp.items.map((it, iIdx) => (
                        <View key={`${gIdx}_${iIdx}`} style={[styles.rowBetween, { flexDirection: rowDirection }]}>
                          <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} style={styles.flexOne}>
                            {it.description}
                          </AppText>
                          <AppText variant="caption" tone="primary" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                            {formatCurrencyAmount(it.amount, invoice.currency, locale)}
                          </AppText>
                        </View>
                      ))}
                    </View>
                  ))
                : invoice.items.map((item, idx) => (
                    <View
                      key={`${item.description}_${idx}`}
                      style={[
                        styles.itemRowBlock,
                        {
                          borderTopColor: palette.border,
                          borderTopWidth: idx === 0 ? 0 : StyleSheet.hairlineWidth,
                        },
                      ]}
                    >
                      <View style={[styles.rowBetween, { flexDirection: rowDirection }]}>
                        <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme} style={styles.flexOne}>
                          {item.description}
                        </AppText>
                        <AppText variant="bodyStrong" tone="primary" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                          {formatCurrencyAmount(item.total, invoice.currency, locale)}
                        </AppText>
                      </View>
                      <AppText variant="caption" tone="tertiary" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                        {`${item.quantity} × ${formatCurrencyAmount(item.unitPrice, invoice.currency, locale)}`}
                      </AppText>
                    </View>
                  ))}

              {/* Exact Financial Totals */}
              <View style={[styles.totalsBlock, { borderTopColor: palette.borderStrong }]}>
                <View style={[styles.rowBetween, { flexDirection: rowDirection }]}>
                  <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                    {locale === "ar" ? "المجموع الفرعي" : "Subtotal"}
                  </AppText>
                  <AppText variant="caption" tone="primary" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                    {formatCurrencyAmount(invoice.subtotal, invoice.currency, locale)}
                  </AppText>
                </View>

                {invoice.discount > 0 ? (
                  <View style={[styles.rowBetween, { flexDirection: rowDirection }]}>
                    <AppText variant="caption" tone="positive" locale={locale} resolvedTheme={resolvedTheme}>
                      {locale === "ar" ? "الخصم" : "Discount"}
                    </AppText>
                    <AppText variant="caption" tone="positive" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                      {`-${formatCurrencyAmount(invoice.discount, invoice.currency, locale)}`}
                    </AppText>
                  </View>
                ) : null}

                {invoice.tax > 0 ? (
                  <View style={[styles.rowBetween, { flexDirection: rowDirection }]}>
                    <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} latinDigits>
                      {locale === "ar"
                        ? `الضريبة (${invoice.taxRate}%)`
                        : `Tax (${invoice.taxRate}%)`}
                    </AppText>
                    <AppText variant="caption" tone="primary" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                      {formatCurrencyAmount(invoice.tax, invoice.currency, locale)}
                    </AppText>
                  </View>
                ) : null}

                {invoice.additionalCharges > 0 ? (
                  <View style={[styles.rowBetween, { flexDirection: rowDirection }]}>
                    <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                      {locale === "ar" ? "رسوم إضافية" : "Additional charges"}
                    </AppText>
                    <AppText variant="caption" tone="primary" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                      {formatCurrencyAmount(invoice.additionalCharges, invoice.currency, locale)}
                    </AppText>
                  </View>
                ) : null}

                <View style={[styles.rowBetween, styles.finalTotalRow, { flexDirection: rowDirection, borderTopColor: palette.border }]}>
                  <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                    {locale === "ar" ? "إجمالي الفاتورة" : "Total amount"}
                  </AppText>
                  <AppText variant="h2" tone="primary" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                    {formatCurrencyAmount(invoice.totalAmount, invoice.currency, locale)}
                  </AppText>
                </View>
              </View>
            </View>

            {/* Recorded Payments History (Partial & Full Payments) */}
            <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
              <View style={[styles.rowBetween, { flexDirection: rowDirection }]}>
                <AppText variant="label" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                  {locale === "ar"
                    ? `سجل الدفعات (${invoice.payments.length})`
                    : `Payment history (${invoice.payments.length})`}
                </AppText>
                <AppText variant="caption" tone="positive" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                  {formatCurrencyAmount(invoice.paidAmount, invoice.currency, locale)}
                </AppText>
              </View>

              {invoice.payments.length === 0 ? (
                <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme}>
                  {locale === "ar"
                    ? "لم تُسجَّل أي دفعات على هذه الفاتورة حتى الآن."
                    : "No payments have been recorded on this invoice yet."}
                </AppText>
              ) : (
                invoice.payments.map((pay, idx) => (
                  <View
                    key={pay.id}
                    style={[
                      styles.paymentRow,
                      {
                        flexDirection: rowDirection,
                        borderTopColor: palette.border,
                        borderTopWidth: idx === 0 ? 0 : StyleSheet.hairlineWidth,
                      },
                    ]}
                  >
                    <View style={[styles.payIcon, { backgroundColor: palette.positiveSoft }]}>
                      <AppIcon name="check-circle" size={16} color={palette.positive} />
                    </View>
                    <View style={styles.flexOne}>
                      <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                        {getPaymentMethodLabel(pay.paymentMethod, locale)}
                      </AppText>
                      <AppText variant="caption" tone="tertiary" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                        {[
                          pay.paymentDate ? formatDateDMY(pay.paymentDate) : null,
                          pay.referenceNumber,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </AppText>
                    </View>
                    <AppText variant="bodyStrong" tone="positive" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                      {formatCurrencyAmount(pay.amount, pay.currency, locale)}
                    </AppText>
                  </View>
                ))
              )}
            </View>

            {/* Customer-Visible Notes (NEVER internalNotes) */}
            {invoice.notes ? (
              <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
                <AppText variant="label" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                  {locale === "ar" ? "ملاحظات الفاتورة" : "Invoice notes"}
                </AppText>
                <AppText variant="body" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                  {invoice.notes}
                </AppText>
              </View>
            ) : null}

            {/* Read-Only Bank Transfer Reference (NO Payment Gateway per MOB-022!) */}
            {invoice.issuer?.bankName && invoice.remainingAmount > 0 ? (
              <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
                <AppText variant="label" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                  {locale === "ar" ? "بيانات التحويل البنكي (للمرجع فقط)" : "Bank transfer reference"}
                </AppText>
                <View style={styles.bankLines}>
                  <AppText variant="bodyStrong" tone="primary" locale="en" resolvedTheme={resolvedTheme}>
                    {invoice.issuer.bankName}
                  </AppText>
                  {invoice.issuer.bankAccountName ? (
                    <AppText variant="caption" tone="secondary" locale="en" resolvedTheme={resolvedTheme}>
                      {invoice.issuer.bankAccountName}
                    </AppText>
                  ) : null}
                  {invoice.issuer.bankIban ? (
                    <AppText variant="caption" tone="secondary" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                      {`IBAN: ${invoice.issuer.bankIban}`}
                    </AppText>
                  ) : null}
                  {invoice.issuer.bankSwift ? (
                    <AppText variant="caption" tone="tertiary" locale="en" resolvedTheme={resolvedTheme}>
                      {`SWIFT: ${invoice.issuer.bankSwift}`}
                    </AppText>
                  ) : null}
                </View>
              </View>
            ) : null}
          </>
        )}
      </ScrollView>

      {/* Sticky Authorized PDF Action Footer (No Payment Gateway!) */}
      {invoice ? (
        <View
          style={[
            styles.footerBar,
            { backgroundColor: palette.surface, borderTopColor: palette.border },
          ]}
        >
          <FigmaActionButton
            label={
              pdfBusy
                ? locale === "ar"
                  ? "جارٍ تجهيز ملف PDF..."
                  : "Preparing invoice PDF..."
                : locale === "ar"
                  ? "فتح / تحميل الفاتورة PDF"
                  : "Open / Download Invoice PDF"
            }
            variant="primary"
            icon="invoice"
            loading={pdfBusy}
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={() => void handleOpenInvoicePdf()}
          />
        </View>
      ) : null}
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
    paddingBottom: 28,
  },
  heroCard: {
    borderRadius: 20,
    padding: 18,
    gap: 12,
  },
  heroTopRow: { alignItems: "center", justifyContent: "space-between" },
  currencyTag: {
    backgroundColor: "rgba(223, 123, 79, 0.22)",
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: RADIUS.pill,
  },
  currencyTagText: { color: "#df7b4f", fontWeight: "700" },
  balanceWrap: { gap: 4 },
  progressTrack: {
    height: 6,
    borderRadius: RADIUS.pill,
    backgroundColor: "rgba(255,255,255,0.14)",
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    borderRadius: RADIUS.pill,
    backgroundColor: "#4fb477",
  },
  heroSplit: { gap: 12 },
  datesRow: { justifyContent: "space-between", flexWrap: "wrap", gap: 8 },
  feedbackWrap: { gap: 10 },
  linkedCard: {
    alignItems: "center",
    gap: 12,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    padding: 14,
  },
  iconTile: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  card: {
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  itemRowBlock: { paddingTop: 10, gap: 4 },
  rowBetween: { alignItems: "center", justifyContent: "space-between", gap: 8 },
  totalsBlock: {
    borderTopWidth: 1,
    paddingTop: 12,
    gap: 6,
  },
  finalTotalRow: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 10,
    marginTop: 4,
  },
  paymentRow: {
    alignItems: "center",
    gap: 10,
    paddingTop: 10,
  },
  payIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  bankLines: { gap: 3 },
  footerBar: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: LAYOUT.screenPadding,
    paddingVertical: 12,
  },
  flexOne: { flex: 1 },
})
