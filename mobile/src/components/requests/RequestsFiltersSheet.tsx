/**
 * MOB-017 — Requests Filters Bottom Sheet
 * (100% Pixel-Faithful to Official Figma `Requests · Filters (sheet)` `4:57646..58492`).
 *
 * Strictly separates unapplied `draft` filter edits from `applied` filters:
 * - Tapping chips inside the sheet edits `draft` ONLY without triggering network fetches
 *   or changing the underlying list.
 * - Tapping "Cancel" or backdrop discards unapplied `draft` edits.
 * - Tapping "Reset" clears all draft selections to default (`all`).
 * - Tapping "Apply filters" commits `draft` -> `applied` and triggers a single guarded query.
 */

import React, { useEffect, useState } from "react"
import { Modal, Pressable, ScrollView, StyleSheet, View } from "react-native"
import { SafeAreaView } from "react-native-safe-area-context"
import { FigmaActionButton } from "../navigation/StickyActionBar"
import { AppIcon } from "../ui/AppIcon"
import { AppText } from "../ui/AppText"
import {
  countActiveFilters,
  DEFAULT_REQUESTS_FILTERS,
  type RequestOperationFilter,
  type RequestServiceFilter,
  type RequestStatusFilter,
  type ServiceRequestsFilterState,
} from "../../portal/serviceRequestsCore"
import { isRtlLocale, type AppLocale } from "../../i18n/translations"
import { getPalette, RADIUS, type ResolvedTheme } from "../../theme/tokens"

export interface RequestsFiltersSheetProps {
  visible: boolean
  appliedFilters: ServiceRequestsFilterState
  locale: AppLocale
  resolvedTheme: ResolvedTheme
  onApply: (nextFilters: ServiceRequestsFilterState) => void
  onCancel: () => void
}

const STATUS_OPTIONS: ReadonlyArray<{ key: RequestStatusFilter; ar: string; en: string }> = [
  { key: "all", ar: "الكل", en: "All" },
  { key: "active", ar: "نشط فقط", en: "Active only" },
  { key: "document_required", ar: "مطلوب مستندات", en: "Docs required" },
  { key: "quote_provided", ar: "عرض سعر جاهز", en: "Quote ready" },
  { key: "processing", ar: "قيد التنفيذ", en: "Processing" },
  { key: "completed", ar: "مكتمل", en: "Completed" },
  { key: "cancelled", ar: "ملغي", en: "Cancelled" },
]

const OPERATION_OPTIONS: ReadonlyArray<{ key: RequestOperationFilter; ar: string; en: string }> = [
  { key: "all", ar: "الكل", en: "All" },
  { key: "import", ar: "استيراد", en: "Import" },
  { key: "export", ar: "تصدير", en: "Export" },
  { key: "transit", ar: "ترانزيت", en: "Transit" },
]

const SERVICE_OPTIONS: ReadonlyArray<{ key: RequestServiceFilter; ar: string; en: string }> = [
  { key: "all", ar: "كل الخدمات", en: "All services" },
  { key: "sea_freight", ar: "شحن بحري", en: "Sea freight" },
  { key: "air_freight", ar: "شحن جوي", en: "Air freight" },
  { key: "land_freight", ar: "شحن بري", en: "Land freight" },
  { key: "customs_clearance", ar: "تخليص جمركي", en: "Customs clearance" },
  { key: "warehousing", ar: "تخزين", en: "Warehousing" },
  { key: "inland_transportation", ar: "نقل داخلي", en: "Inland transport" },
]

export function RequestsFiltersSheet({
  visible,
  appliedFilters,
  locale,
  resolvedTheme,
  onApply,
  onCancel,
}: RequestsFiltersSheetProps) {
  const palette = getPalette(resolvedTheme)
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"

  // Draft state isolated strictly from applied filters until user confirms Apply
  const [draft, setDraft] = useState<ServiceRequestsFilterState>(appliedFilters)

  useEffect(() => {
    if (visible) {
      setDraft({ ...appliedFilters })
    }
  }, [visible, appliedFilters])

  const draftCount = countActiveFilters(draft)

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onCancel}
      statusBarTranslucent
    >
      <View style={styles.modalRoot}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={locale === "ar" ? "إغلاق الفلاتر" : "Close filters"}
          onPress={onCancel}
          style={styles.scrim}
        />

        <SafeAreaView
          edges={["bottom", "left", "right"]}
          style={[styles.sheet, { backgroundColor: palette.card }]}
        >
          {/* Handle bar */}
          <View style={styles.handleWrap}>
            <View style={[styles.handle, { backgroundColor: palette.muted }]} />
          </View>

          {/* Header: Title + Reset Draft */}
          <View style={[styles.headerRow, { flexDirection: rowDirection }]}>
            <View style={[styles.headerLeft, { flexDirection: rowDirection }]}>
              <AppText variant="h2" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                {locale === "ar" ? "تصفية الطلبات" : "Filter requests"}
              </AppText>
              {draftCount > 0 ? (
                <View style={[styles.countBadge, { backgroundColor: palette.accentSoft }]}>
                  <AppText variant="caption" tone="accent" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                    {draftCount}
                  </AppText>
                </View>
              ) : null}
            </View>

            <Pressable
              accessibilityRole="button"
              onPress={() => setDraft({ ...DEFAULT_REQUESTS_FILTERS })}
              style={styles.resetBtn}
            >
              <AppIcon name="refresh-cw" size={14} color={palette.accent} />
              <AppText variant="caption" tone="accent" locale={locale} resolvedTheme={resolvedTheme}>
                {locale === "ar" ? "إعادة ضبط" : "Reset"}
              </AppText>
            </Pressable>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.bodyScroll}
          >
            {/* Group 1: Status */}
            <View style={styles.groupBlock}>
              <AppText variant="label" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                {locale === "ar" ? "حالة الطلب" : "Request status"}
              </AppText>
              <View style={[styles.chipsWrap, { flexDirection: rowDirection }]}>
                {STATUS_OPTIONS.map((opt) => {
                  const selected = draft.status === opt.key
                  return (
                    <Pressable
                      key={opt.key}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      onPress={() => setDraft((prev) => ({ ...prev, status: opt.key }))}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: selected ? palette.accent : palette.surface,
                          borderColor: selected ? palette.accent : palette.borderStrong,
                        },
                      ]}
                    >
                      <AppText
                        variant="caption"
                        locale={locale}
                        resolvedTheme={resolvedTheme}
                        style={{
                          color: selected ? palette.accentOnFill : palette.textPrimary,
                          fontWeight: selected ? "700" : "500",
                        }}
                      >
                        {locale === "ar" ? opt.ar : opt.en}
                      </AppText>
                    </Pressable>
                  )
                })}
              </View>
            </View>

            {/* Group 2: Operation Type */}
            <View style={styles.groupBlock}>
              <AppText variant="label" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                {locale === "ar" ? "نوع العملية" : "Operation type"}
              </AppText>
              <View style={[styles.chipsWrap, { flexDirection: rowDirection }]}>
                {OPERATION_OPTIONS.map((opt) => {
                  const selected = draft.operationType === opt.key
                  return (
                    <Pressable
                      key={opt.key}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      onPress={() => setDraft((prev) => ({ ...prev, operationType: opt.key }))}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: selected ? palette.accent : palette.surface,
                          borderColor: selected ? palette.accent : palette.borderStrong,
                        },
                      ]}
                    >
                      <AppText
                        variant="caption"
                        locale={locale}
                        resolvedTheme={resolvedTheme}
                        style={{
                          color: selected ? palette.accentOnFill : palette.textPrimary,
                          fontWeight: selected ? "700" : "500",
                        }}
                      >
                        {locale === "ar" ? opt.ar : opt.en}
                      </AppText>
                    </Pressable>
                  )
                })}
              </View>
            </View>

            {/* Group 3: Service Type */}
            <View style={styles.groupBlock}>
              <AppText variant="label" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                {locale === "ar" ? "الخدمة اللوجستية" : "Logistics service"}
              </AppText>
              <View style={[styles.chipsWrap, { flexDirection: rowDirection }]}>
                {SERVICE_OPTIONS.map((opt) => {
                  const selected = draft.serviceKey === opt.key
                  return (
                    <Pressable
                      key={opt.key}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      onPress={() => setDraft((prev) => ({ ...prev, serviceKey: opt.key }))}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: selected ? palette.accent : palette.surface,
                          borderColor: selected ? palette.accent : palette.borderStrong,
                        },
                      ]}
                    >
                      <AppText
                        variant="caption"
                        locale={locale}
                        resolvedTheme={resolvedTheme}
                        style={{
                          color: selected ? palette.accentOnFill : palette.textPrimary,
                          fontWeight: selected ? "700" : "500",
                        }}
                      >
                        {locale === "ar" ? opt.ar : opt.en}
                      </AppText>
                    </Pressable>
                  )
                })}
              </View>
            </View>
          </ScrollView>

          {/* Footer: Apply vs Cancel (Cancel discards unapplied draft edits) */}
          <View style={[styles.footerActions, { borderTopColor: palette.border }]}>
            <FigmaActionButton
              label={
                draftCount > 0
                  ? locale === "ar"
                    ? `تطبيق الفلاتر (${draftCount})`
                    : `Apply filters (${draftCount})`
                  : locale === "ar"
                    ? "تطبيق الفلاتر"
                    : "Apply filters"
              }
              variant="primary"
              locale={locale}
              resolvedTheme={resolvedTheme}
              onPress={() => onApply({ ...draft })}
            />
            <FigmaActionButton
              label={locale === "ar" ? "إلغاء" : "Cancel"}
              variant="ghost"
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
  modalRoot: {
    flex: 1,
    justifyContent: "flex-end",
  },
  scrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(8, 8, 8, 0.50)",
  },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 12,
    paddingHorizontal: 20,
    paddingBottom: 12,
    maxHeight: "88%",
  },
  handleWrap: {
    alignItems: "center",
    marginBottom: 12,
  },
  handle: {
    width: 40,
    height: 5,
    borderRadius: RADIUS.pill,
  },
  headerRow: {
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 14,
  },
  headerLeft: {
    alignItems: "center",
    gap: 8,
  },
  countBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADIUS.pill,
  },
  resetBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingVertical: 4,
    paddingHorizontal: 6,
  },
  bodyScroll: {
    gap: 18,
    paddingBottom: 16,
  },
  groupBlock: {
    gap: 10,
  },
  chipsWrap: {
    flexWrap: "wrap",
    gap: 8,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  footerActions: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 12,
    gap: 8,
  },
})
