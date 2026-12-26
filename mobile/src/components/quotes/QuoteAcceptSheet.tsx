/**
 * MOB-021 — Quote Accept Bottom Sheet (Full & Partial Acceptance)
 * (100% Pixel-Faithful to Official Figma `Quote · Accept (sheet)` `4:61364..61667`).
 *
 * - Displays service checklist when quote has multiple items so customer can accept ALL
 *   or a valid subset (partial acceptance) with live selected-total & impact preview.
 * - Canceling closes the sheet with ZERO changes.
 * - Fires gentle native success vibration (`Vibration.vibrate`) on confirmed server acceptance.
 * - Surfaces `409` conflict/expired errors cleanly and refreshes quote state from server.
 */

import React, { useEffect, useMemo, useRef, useState } from "react"
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  Vibration,
  View,
} from "react-native"
import { SafeAreaView } from "react-native-safe-area-context"
import { FigmaActionButton } from "../navigation/StickyActionBar"
import { AppIcon } from "../ui/AppIcon"
import { AppText } from "../ui/AppText"
import { StateBanner } from "../ui/StateBanner"
import {
  buildQuoteAcceptPayload,
  computePartialAcceptanceImpact,
  getOfferedServiceKeys,
  QuoteDecisionCoordinator,
  type QuoteDecisionSuccess,
} from "../../portal/quoteDecisionCore"
import type { CustomerQuoteView } from "../../portal/quotesCore"
import { isRtlLocale, type AppLocale } from "../../i18n/translations"
import type { NileLinkMobileApiClient } from "../../services/apiClient"
import { formatCurrencyAmount } from "../../theme/formatting"
import { getPalette, RADIUS, type ResolvedTheme } from "../../theme/tokens"

export interface QuoteAcceptSheetProps {
  visible: boolean
  quote: CustomerQuoteView
  apiClient: NileLinkMobileApiClient
  simulateConflictPreview?: boolean
  locale: AppLocale
  resolvedTheme: ResolvedTheme
  onCancel: () => void
  onRefreshQuoteNeeded: () => void
  onAccepted: (result: QuoteDecisionSuccess) => void
}

function getServiceLabel(key: string, locale: AppLocale): string {
  const ar = locale === "ar"
  const map: Record<string, { ar: string; en: string }> = {
    sea_freight: { ar: "الشحن البحري", en: "Sea Freight" },
    air_freight: { ar: "الشحن الجوي", en: "Air Freight" },
    land_freight: { ar: "الشحن البري", en: "Land Freight" },
    customs_clearance: { ar: "التخليص الجمركي", en: "Customs Clearance" },
    warehousing: { ar: "التخزين", en: "Warehousing" },
    inland_transportation: { ar: "النقل الداخلي", en: "Inland Transportation" },
  }
  return map[key] ? (ar ? map[key]!.ar : map[key]!.en) : key
}

function triggerAcceptSuccessHaptic(): void {
  if (Platform.OS === "web") return
  try {
    if (Platform.OS === "android") Vibration.vibrate([0, 45, 55, 45])
    else Vibration.vibrate(40)
  } catch {
    // Ignore hardware without vibrator
  }
}

export function QuoteAcceptSheet({
  visible,
  quote,
  apiClient,
  simulateConflictPreview = false,
  locale,
  resolvedTheme,
  onCancel,
  onRefreshQuoteNeeded,
  onAccepted,
}: QuoteAcceptSheetProps) {
  const palette = getPalette(resolvedTheme)
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"
  const textAlign = rtl ? "right" : "left"

  const offeredKeys = useMemo(() => getOfferedServiceKeys(quote), [quote])
  const [selectedKeys, setSelectedKeys] = useState<string[]>(offeredKeys)
  const [note, setNote] = useState("")
  const [busy, setBusy] = useState(false)
  const [banner, setBanner] = useState<{
    tone: "danger" | "warning"
    message: string
  } | null>(null)

  const coordinatorRef = useRef(new QuoteDecisionCoordinator())

  useEffect(() => {
    if (visible) {
      setSelectedKeys(offeredKeys)
      setNote("")
      setBanner(
        simulateConflictPreview
          ? {
              tone: "warning",
              message:
                locale === "ar"
                  ? "تنبيه: تم حسم هذا العرض على الموقع أو انتهت صلاحيته أثناء فتح النافذة. سيمنع الخادم قرارًا ثانيًا ويحدّث الحالة."
                  : "Notice: this quote was decided on the web portal or expired while this sheet was open. The server blocks a second decision and refreshes state.",
            }
          : null,
      )
    }
  }, [locale, offeredKeys, simulateConflictPreview, visible])

  const impact = useMemo(
    () => computePartialAcceptanceImpact(quote, selectedKeys),
    [quote, selectedKeys],
  )

  const toggleKey = (key: string) => {
    setBanner(null)
    setSelectedKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    )
  }

  const handleConfirm = async () => {
    if (busy) return
    setBanner(null)
    setBusy(true)
    try {
      const payload = buildQuoteAcceptPayload({
        quote,
        selectedServiceKeys: selectedKeys,
        message: note,
      })

      const outcome = await coordinatorRef.current.submitDecision({
        quote,
        payload,
        sendDecision: async (qId, body) => {
          if (Platform.OS === "web") {
            await new Promise((r) => setTimeout(r, 220))
            if (simulateConflictPreview) {
              throw Object.assign(new Error("Quote already decided"), { httpStatus: 409 })
            }
            const rejected = offeredKeys.filter((k) => !(body.acceptedServices ?? offeredKeys).includes(k))
            return {
              success: true,
              requestStatus: "quote_accepted",
              quote: {
                status: rejected.length > 0 ? "partially_accepted" : "accepted",
                acceptedServices: body.acceptedServices ?? offeredKeys,
                rejectedServices: rejected,
                acceptedAmount: impact.selectedTotal,
                requestId: quote.request?.id ?? "req_prev_0041",
              },
            }
          }
          return apiClient.submitQuoteDecision(qId, body)
        },
      })

      if (outcome.status === "success") {
        triggerAcceptSuccessHaptic()
        onAccepted(outcome.result)
        return
      }

      if (outcome.status === "conflict_or_expired" || outcome.status === "uncertain_check_first") {
        setBanner({
          tone: "warning",
          message: locale === "ar" ? outcome.messageAr : outcome.messageEn,
        })
        onRefreshQuoteNeeded()
        return
      }

      setBanner({
        tone: "danger",
        message: locale === "ar" ? outcome.messageAr : outcome.messageEn,
      })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={busy ? undefined : onCancel}
      statusBarTranslucent
    >
      <View style={styles.modalRoot}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={locale === "ar" ? "إغلاق" : "Close"}
          onPress={busy ? undefined : onCancel}
          style={styles.scrim}
        />

        <SafeAreaView
          edges={["bottom", "left", "right"]}
          style={[styles.sheet, { backgroundColor: palette.card }]}
        >
          <View style={styles.handleWrap}>
            <View style={[styles.handle, { backgroundColor: palette.muted }]} />
          </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollBody}>
            {/* Header Icon + Title */}
            <View style={styles.heroCenter}>
              <View style={[styles.iconTile, { backgroundColor: palette.positiveSoft }]}>
                <AppIcon name="check-circle" size={26} color={palette.positive} />
              </View>
              <AppText variant="h2" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align="center">
                {locale === "ar" ? "تأكيد قبول عرض السعر" : "Confirm quote acceptance"}
              </AppText>
              <AppText variant="caption" tone="secondary" locale="en" resolvedTheme={resolvedTheme} align="center" latinDigits>
                {`${quote.quoteNumber} · ${formatCurrencyAmount(impact.selectedTotal, impact.currency, locale)}`}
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

            {/* Partial / Full Service Selection Checklist */}
            {quote.items.length > 0 ? (
              <View style={styles.sectionBlock}>
                <AppText variant="label" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                  {quote.items.length > 1
                    ? locale === "ar"
                      ? "الخدمات المشمولة في القبول (يمكنك القبول الجزئي)"
                      : "Services to accept (partial acceptance supported)"
                    : locale === "ar"
                      ? "الخدمة المعتمدة"
                      : "Included service"}
                </AppText>

                {quote.items.map((item) => {
                  const checked = selectedKeys.includes(item.serviceKey)
                  const canToggle = quote.items.length > 1
                  return (
                    <Pressable
                      key={item.id}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked }}
                      disabled={!canToggle || busy}
                      onPress={() => toggleKey(item.serviceKey)}
                      style={[
                        styles.serviceRow,
                        {
                          flexDirection: rowDirection,
                          backgroundColor: palette.surface,
                          borderColor: checked ? palette.positive : palette.border,
                        },
                      ]}
                    >
                      <View
                        style={[
                          styles.checkbox,
                          {
                            backgroundColor: checked ? palette.positive : "transparent",
                            borderColor: checked ? palette.positive : palette.borderStrong,
                          },
                        ]}
                      >
                        {checked ? <AppIcon name="check-circle" size={13} color="#ffffff" /> : null}
                      </View>
                      <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme} style={styles.flexOne}>
                        {getServiceLabel(item.serviceKey, locale)}
                      </AppText>
                      <AppText variant="bodyStrong" tone={checked ? "primary" : "tertiary"} locale="en" resolvedTheme={resolvedTheme} latinDigits>
                        {formatCurrencyAmount(item.finalPrice, item.currency, locale)}
                      </AppText>
                    </Pressable>
                  )
                })}
              </View>
            ) : null}

            {/* Impact Summary Box */}
            <View style={[styles.impactBox, { backgroundColor: palette.surface, borderColor: palette.border }]}>
              <View style={[styles.impactRow, { flexDirection: rowDirection }]}>
                <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                  {impact.isPartial
                    ? locale === "ar"
                      ? "إجمالي الخدمات المختارة (قبول جزئي)"
                      : "Selected services total (partial)"
                    : locale === "ar"
                      ? "الإجمالي المعتمد"
                      : "Accepted total"}
                </AppText>
                <AppText variant="h2" tone="positive" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                  {formatCurrencyAmount(impact.selectedTotal, impact.currency, locale)}
                </AppText>
              </View>
              <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                {impact.isPartial
                  ? locale === "ar"
                    ? `سيتم تفعيل ${impact.selectedServices.length} خدمة والبدء في التنفيذ، وإلغاء ${impact.unselectedServices.length} خدمة غير مختارة من الطلب.`
                    : `${impact.selectedServices.length} service(s) will be activated for execution, and ${impact.unselectedServices.length} unselected service(s) will be cancelled.`
                  : locale === "ar"
                    ? "بتأكيد القبول ينتقل الطلب مباشرة لمرحلة التنفيذ وتظهر الخدمات المعتمدة على حسابك."
                    : "Confirming acceptance advances your request directly into execution with all approved services active."}
              </AppText>
            </View>

            {/* Optional Note */}
            <View style={styles.sectionBlock}>
              <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                {locale === "ar" ? "ملاحظة اختيارية لفريق التشغيل" : "Optional note for operations team"}
              </AppText>
              <TextInput
                value={note}
                onChangeText={setNote}
                editable={!busy}
                placeholder={locale === "ar" ? "أضف أي ملاحظات قبل بدء التنفيذ..." : "Add any instructions before execution..."}
                placeholderTextColor={palette.textTertiary}
                style={[
                  styles.noteInput,
                  {
                    backgroundColor: palette.surface,
                    borderColor: palette.borderStrong,
                    color: palette.textPrimary,
                    textAlign,
                  },
                ]}
              />
            </View>
          </ScrollView>

          <View style={[styles.footerActions, { borderTopColor: palette.border }]}>
            <FigmaActionButton
              label={
                busy
                  ? locale === "ar"
                    ? "جارٍ تثبيت القبول..."
                    : "Confirming acceptance..."
                  : locale === "ar"
                    ? "تأكيد القبول"
                    : "Confirm acceptance"
              }
              variant="primary"
              icon="check-circle"
              loading={busy}
              disabled={busy || !impact.canSubmit}
              locale={locale}
              resolvedTheme={resolvedTheme}
              onPress={() => void handleConfirm()}
            />
            <FigmaActionButton
              label={locale === "ar" ? "إلغاء" : "Cancel"}
              variant="ghost"
              disabled={busy}
              locale={locale}
              resolvedTheme={resolvedTheme}
              onPress={onCancel}
            />
          </View>
        </SafeAreaView>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  modalRoot: { flex: 1, justifyContent: "flex-end" },
  scrim: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(8, 8, 8, 0.55)" },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 12,
    paddingHorizontal: 20,
    paddingBottom: 12,
    maxHeight: "90%",
  },
  handleWrap: { alignItems: "center", marginBottom: 10 },
  handle: { width: 40, height: 5, borderRadius: RADIUS.pill },
  scrollBody: { gap: 14, paddingBottom: 14 },
  heroCenter: { alignItems: "center", gap: 6 },
  iconTile: {
    width: 58,
    height: 58,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  sectionBlock: { gap: 8 },
  serviceRow: {
    alignItems: "center",
    gap: 10,
    padding: 12,
    borderRadius: RADIUS.md,
    borderWidth: 1,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  impactBox: {
    borderRadius: RADIUS.md,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
    gap: 6,
  },
  impactRow: { alignItems: "center", justifyContent: "space-between", gap: 8 },
  noteInput: {
    height: 44,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  footerActions: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 12,
    gap: 8,
  },
  flexOne: { flex: 1 },
})
