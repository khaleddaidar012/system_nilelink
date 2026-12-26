/**
 * MOB-021 — Quote Decline Bottom Sheet
 * (100% Pixel-Faithful to Official Figma `Quote · Decline (sheet)` `4:61769..62093`).
 *
 * - Presents clear decline reason presets + optional message sent in `POST /api/portal/quotes/{id}/action`.
 * - Canceling closes sheet with ZERO changes.
 * - Handles `409` conflicts / expiration while sheet is open cleanly by refreshing quote state.
 * - On confirmed server decline, notifies parent to refresh Quotes list with the new rejected state.
 */

import React, { useEffect, useRef, useState } from "react"
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native"
import { SafeAreaView } from "react-native-safe-area-context"
import { FigmaActionButton } from "../navigation/StickyActionBar"
import { AppIcon } from "../ui/AppIcon"
import { AppText } from "../ui/AppText"
import { StateBanner } from "../ui/StateBanner"
import {
  buildQuoteDeclinePayload,
  DECLINE_REASON_PRESETS,
  QuoteDecisionCoordinator,
  type QuoteDecisionSuccess,
} from "../../portal/quoteDecisionCore"
import type { CustomerQuoteView } from "../../portal/quotesCore"
import { isRtlLocale, type AppLocale } from "../../i18n/translations"
import type { NileLinkMobileApiClient } from "../../services/apiClient"
import { getPalette, RADIUS, type ResolvedTheme } from "../../theme/tokens"

export interface QuoteDeclineSheetProps {
  visible: boolean
  quote: CustomerQuoteView
  apiClient: NileLinkMobileApiClient
  simulateConflictPreview?: boolean
  locale: AppLocale
  resolvedTheme: ResolvedTheme
  onCancel: () => void
  onRefreshQuoteNeeded: () => void
  onDeclined: (result: QuoteDecisionSuccess) => void
}

export function QuoteDeclineSheet({
  visible,
  quote,
  apiClient,
  simulateConflictPreview = false,
  locale,
  resolvedTheme,
  onCancel,
  onRefreshQuoteNeeded,
  onDeclined,
}: QuoteDeclineSheetProps) {
  const palette = getPalette(resolvedTheme)
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"
  const textAlign = rtl ? "right" : "left"

  const [reasonPreset, setReasonPreset] = useState<string | null>("price")
  const [customMessage, setCustomMessage] = useState("")
  const [busy, setBusy] = useState(false)
  const [banner, setBanner] = useState<{
    tone: "danger" | "warning"
    message: string
  } | null>(null)

  const coordinatorRef = useRef(new QuoteDecisionCoordinator())

  useEffect(() => {
    if (visible) {
      setReasonPreset("price")
      setCustomMessage("")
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
  }, [locale, simulateConflictPreview, visible])

  const handleConfirmDecline = async () => {
    if (busy) return
    setBanner(null)
    setBusy(true)
    try {
      const payload = buildQuoteDeclinePayload({
        reasonPresetKey: reasonPreset,
        customMessage,
        locale,
      })

      const outcome = await coordinatorRef.current.submitDecision({
        quote,
        payload,
        sendDecision: async (qId, body) => {
          if (Platform.OS === "web") {
            await new Promise((r) => setTimeout(r, 200))
            if (simulateConflictPreview) {
              throw Object.assign(new Error("Quote already decided"), { httpStatus: 409 })
            }
            return {
              success: true,
              requestStatus: "quote_pending",
              quote: {
                status: "rejected",
                acceptedServices: [],
                rejectedServices: quote.items.map((i) => i.serviceKey),
                acceptedAmount: 0,
                requestId: quote.request?.id ?? "req_prev_0041",
              },
            }
          }
          return apiClient.submitQuoteDecision(qId, body)
        },
      })

      if (outcome.status === "success") {
        onDeclined(outcome.result)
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
            <View style={styles.heroCenter}>
              <View style={[styles.iconTile, { backgroundColor: palette.dangerSoft }]}>
                <AppIcon name="x" size={24} color={palette.danger} />
              </View>
              <AppText variant="h2" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align="center">
                {locale === "ar" ? "رفض عرض السعر" : "Decline quote"}
              </AppText>
              <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align="center">
                {locale === "ar"
                  ? `سيتم إشعار فريق التسعير برفض ${quote.quoteNumber} لإعداد عرض محدّث إن رغبت.`
                  : `Our pricing team will be notified that ${quote.quoteNumber} was declined and can prepare a revised quote.`}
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

            {/* Decline Reason Chips */}
            <View style={styles.sectionBlock}>
              <AppText variant="label" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                {locale === "ar" ? "سبب الرفض (اختياري)" : "Reason (optional)"}
              </AppText>
              <View style={[styles.chipsWrap, { flexDirection: rowDirection }]}>
                {DECLINE_REASON_PRESETS.map((preset) => {
                  const selected = reasonPreset === preset.key
                  return (
                    <Pressable
                      key={preset.key}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      disabled={busy}
                      onPress={() => setReasonPreset(selected ? null : preset.key)}
                      style={[
                        styles.reasonChip,
                        {
                          backgroundColor: selected ? palette.dangerSoft : palette.surface,
                          borderColor: selected ? palette.danger : palette.borderStrong,
                        },
                      ]}
                    >
                      <AppText
                        variant="caption"
                        locale={locale}
                        resolvedTheme={resolvedTheme}
                        style={{
                          color: selected ? palette.danger : palette.textPrimary,
                          fontWeight: selected ? "700" : "500",
                        }}
                      >
                        {locale === "ar" ? preset.ar : preset.en}
                      </AppText>
                    </Pressable>
                  )
                })}
              </View>
            </View>

            {/* Optional Message */}
            <View style={styles.sectionBlock}>
              <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                {locale === "ar" ? "رسالة إضافية لفريق التسعير" : "Additional note for pricing team"}
              </AppText>
              <TextInput
                value={customMessage}
                onChangeText={setCustomMessage}
                editable={!busy}
                multiline
                numberOfLines={3}
                textAlignVertical="top"
                placeholder={
                  locale === "ar"
                    ? "اكتب ملاحظتك أو السعر/التعديل المطلوب..."
                    : "Share your target price or requested adjustment..."
                }
                placeholderTextColor={palette.textTertiary}
                style={[
                  styles.textarea,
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
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => void handleConfirmDecline()}
              style={[
                styles.dangerCta,
                { backgroundColor: palette.danger, opacity: busy ? 0.6 : 1 },
              ]}
            >
              <AppText variant="bodyStrong" locale={locale} resolvedTheme={resolvedTheme} style={styles.dangerCtaText}>
                {busy
                  ? locale === "ar"
                    ? "جارٍ تسجيل الرفض..."
                    : "Recording decline..."
                  : locale === "ar"
                    ? "تأكيد الرفض"
                    : "Confirm decline"}
              </AppText>
            </Pressable>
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
    maxHeight: "88%",
  },
  handleWrap: { alignItems: "center", marginBottom: 10 },
  handle: { width: 40, height: 5, borderRadius: RADIUS.pill },
  scrollBody: { gap: 14, paddingBottom: 14 },
  heroCenter: { alignItems: "center", gap: 6 },
  iconTile: {
    width: 56,
    height: 56,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  sectionBlock: { gap: 8 },
  chipsWrap: { flexWrap: "wrap", gap: 8 },
  reasonChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  textarea: {
    minHeight: 84,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  footerActions: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 12,
    gap: 8,
  },
  dangerCta: {
    height: 52,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  dangerCtaText: {
    color: "#ffffff",
    fontWeight: "700",
  },
})
