/**
 * MOB-059 — MailEnable Final Recipient-Server Delivery Tracking Modal/Panel.
 *
 * Displays strictly honest, sanitized per-recipient (`To` & `CC`) SMTP/MTA handoff
 * outcomes without ever showing raw MailEnable logs or claiming read/Inbox proof:
 * - Unconnected / Server Integration Pending: clear amber banner + all To/CC as "No Evidence".
 * - Connected Telemetry: distinguishes Destination Server Accepted (MX), Intermediate Relay Only,
 *   Temporarily Deferred (4xx), Permanently Rejected (5xx), and No Evidence per To & CC.
 * - Permanent Honesty Notice: destination server acceptance is NOT proof of reading or Inbox placement.
 */

import React from "react"
import { Modal, Pressable, ScrollView, StyleSheet, View } from "react-native"
import { AppIcon } from "../ui/AppIcon"
import { AppText } from "../ui/AppText"
import { StateBanner, StatusBadge } from "../ui"
import { isRtlLocale, type AppLocale } from "../../i18n/translations"
import {
  getMailEnableHopBadge,
  getMailEnableStatusBadge,
  MAILENABLE_INTEGRATION_CONTRACT,
  summarizeMailEnableDelivery,
  type MailEnableDeliveryPreviewSim,
  type MailEnableDeliveryReport,
} from "../../staff/mailEnableDeliveryCore"
import { getPalette, LAYOUT, RADIUS, type ResolvedTheme } from "../../theme/tokens"

export interface MailEnableDeliveryModalProps {
  visible: boolean
  report: MailEnableDeliveryReport | null
  loading?: boolean
  locale: AppLocale
  resolvedTheme: ResolvedTheme
  onClose: () => void
  onRefresh?: () => void
  /** Web preview state switcher so reviewers can inspect all MOB-059 states cleanly. */
  previewSim?: MailEnableDeliveryPreviewSim
  onSelectPreviewSim?: (sim: MailEnableDeliveryPreviewSim) => void
}

const PREVIEW_OPTIONS: readonly {
  id: Exclude<MailEnableDeliveryPreviewSim, "none">
  ar: string
  en: string
}[] = [
  { id: "unconnected", ar: "بانتظار MailEnable", en: "Unconnected" },
  { id: "mixed_to_cc", ar: "حالات To وCC", en: "Mixed To/CC" },
  { id: "relay_only", ar: "وسيط فقط", en: "Relay Only" },
  { id: "all_destination_accepted", ar: "قبول خادم الوجهة", en: "Dest. Accepted" },
]

export function MailEnableDeliveryModal({
  visible,
  report,
  loading = false,
  locale,
  resolvedTheme,
  onClose,
  onRefresh,
  previewSim,
  onSelectPreviewSim,
}: MailEnableDeliveryModalProps) {
  const palette = getPalette(resolvedTheme)
  const ar = locale === "ar"
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"
  const textAlign = rtl ? "right" : "left"

  const summary = summarizeMailEnableDelivery(report)
  const toRecipients = report?.recipients.filter((r) => r.role === "to") ?? []
  const ccRecipients = report?.recipients.filter((r) => r.role === "cc") ?? []

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <Pressable style={styles.dismissOverlay} onPress={onClose} />
        <View
          style={[
            styles.sheet,
            { backgroundColor: palette.canvas, borderColor: palette.borderStrong },
          ]}
        >
          {/* Sheet Header */}
          <View
            style={[
              styles.header,
              {
                flexDirection: rowDirection,
                backgroundColor: palette.card,
                borderBottomColor: palette.border,
              },
            ]}
          >
            <View style={{ flex: 1, alignItems: rtl ? "flex-end" : "flex-start" }}>
              <AppText variant="title" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                {ar ? "تتبّع خادم المستلم (MailEnable)" : "Recipient Server Tracking (MailEnable)"}
              </AppText>
              <AppText variant="caption" tone="secondary" locale="en" resolvedTheme={resolvedTheme}>
                MOB-059 · SMTP / MTA Hop Verification (Zero Raw Logs)
              </AppText>
            </View>
            <View style={[styles.headerActions, { flexDirection: rowDirection }]}>
              {onRefresh ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={ar ? "تحديث الحالة" : "Refresh status"}
                  onPress={onRefresh}
                  style={[
                    styles.iconBtn,
                    { backgroundColor: palette.surface, borderColor: palette.borderStrong },
                  ]}
                >
                  <AppIcon name="refresh-cw" size={16} color={palette.textPrimary} />
                </Pressable>
              ) : null}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={ar ? "إغلاق" : "Close"}
                onPress={onClose}
                style={[
                  styles.iconBtn,
                  { backgroundColor: palette.surface, borderColor: palette.borderStrong },
                ]}
              >
                <AppIcon name="x" size={16} color={palette.textPrimary} />
              </Pressable>
            </View>
          </View>

          <ScrollView contentContainerStyle={styles.scrollContent}>
            {/* Isolated Web Preview State Selector */}
            {onSelectPreviewSim && previewSim && previewSim !== "none" ? (
              <View style={[styles.previewRow, { flexDirection: rowDirection }]}>
                {PREVIEW_OPTIONS.map((opt) => {
                  const active = previewSim === opt.id
                  return (
                    <Pressable
                      key={opt.id}
                      onPress={() => onSelectPreviewSim(opt.id)}
                      style={[
                        styles.previewChip,
                        {
                          backgroundColor: active ? palette.accent : palette.card,
                          borderColor: active ? palette.accent : palette.borderStrong,
                        },
                      ]}
                    >
                      <AppText
                        variant="caption"
                        locale={locale}
                        resolvedTheme={resolvedTheme}
                        style={{
                          color: active ? "#ffffff" : palette.textPrimary,
                          fontWeight: "700",
                          fontSize: 11,
                        }}
                      >
                        {ar ? opt.ar : opt.en}
                      </AppText>
                    </Pressable>
                  )
                })}
              </View>
            ) : null}

            {/* Mandatory Email-Protocol Honesty Notice */}
            <StateBanner
              tone={
                !report || !report.mailEnableConnected
                  ? "warning"
                  : summary.rejectedCount > 0
                    ? "danger"
                    : summary.deferredCount > 0 || summary.relayOnlyCount > 0
                      ? "warning"
                      : "info"
              }
              message={
                !report || !report.mailEnableConnected
                  ? ar
                    ? "تكامل خادم MailEnable غير مربوط بعد — لا يتم عرض أي تأكيد تسليم وهمي. جميع المستلمين بحالة «لا يتوفر دليل» حتى يُربط الخادم."
                    : "MailEnable server integration is not connected yet — zero fake delivery confirmations are shown. All recipients remain 'No Evidence'."
                  : ar
                    ? report.disclaimerAr
                    : report.disclaimerEn
              }
              locale={locale}
              resolvedTheme={resolvedTheme}
            />

            {/* Correlation Metadata Card (Safe IDs Only — Zero Raw Logs) */}
            {report ? (
              <View
                style={[
                  styles.card,
                  { backgroundColor: palette.card, borderColor: palette.border, gap: 8 },
                ]}
              >
                <View style={[styles.rowBetween, { flexDirection: rowDirection }]}>
                  <AppText
                    variant="bodyStrong"
                    tone="primary"
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                  >
                    {ar ? "ربط معرّف الإرسال بمسار MTA" : "Send & MTA Correlation"}
                  </AppText>
                  <StatusBadge
                    label={
                      report.mailEnableConnected
                        ? ar
                          ? "MailEnable متصل"
                          : "MailEnable Live"
                        : ar
                          ? "بانتظار تكامل الخادم"
                          : "Server Pending"
                    }
                    tone={report.mailEnableConnected ? "positive" : "warning"}
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                  />
                </View>
                <AppText variant="caption" tone="secondary" locale="en" resolvedTheme={resolvedTheme}>
                  {`Request ID: ${report.sendRequestId}`}
                </AppText>
                {report.messageId ? (
                  <AppText variant="caption" tone="secondary" locale="en" resolvedTheme={resolvedTheme}>
                    {`Message-ID: ${report.messageId}`}
                  </AppText>
                ) : null}

                {/* Summary Counters */}
                <View style={[styles.counterRow, { flexDirection: rowDirection }]}>
                  {[
                    {
                      label: ar ? "قبول الوجهة" : "Dest. OK",
                      val: summary.destinationAcceptedCount,
                      color: palette.positive,
                    },
                    {
                      label: ar ? "وسيط فقط" : "Relay Only",
                      val: summary.relayOnlyCount,
                      color: palette.warning,
                    },
                    {
                      label: ar ? "مؤجلة 4xx" : "Deferred",
                      val: summary.deferredCount,
                      color: palette.warning,
                    },
                    {
                      label: ar ? "مرفوضة 5xx" : "Rejected",
                      val: summary.rejectedCount,
                      color: palette.danger,
                    },
                    {
                      label: ar ? "بلا دليل" : "No Evidence",
                      val: summary.noEvidenceCount,
                      color: palette.textSecondary,
                    },
                  ].map((c) => (
                    <View
                      key={c.label}
                      style={[
                        styles.counterChip,
                        { backgroundColor: palette.surface, borderColor: palette.border },
                      ]}
                    >
                      <AppText
                        variant="bodyStrong"
                        locale="en"
                        resolvedTheme={resolvedTheme}
                        style={{ color: c.color, fontSize: 14 }}
                      >
                        {String(c.val)}
                      </AppText>
                      <AppText
                        variant="caption"
                        tone="secondary"
                        locale={locale}
                        resolvedTheme={resolvedTheme}
                        style={{ fontSize: 10 }}
                      >
                        {c.label}
                      </AppText>
                    </View>
                  ))}
                </View>

                {!report.mailEnableConnected ? (
                  <View
                    style={[
                      styles.prereqBox,
                      { backgroundColor: palette.surface, borderColor: palette.border },
                    ]}
                  >
                    <AppText
                      variant="caption"
                      tone="secondary"
                      locale={locale}
                      resolvedTheme={resolvedTheme}
                      align={textAlign}
                    >
                      {ar
                        ? MAILENABLE_INTEGRATION_CONTRACT.prerequisiteAr
                        : MAILENABLE_INTEGRATION_CONTRACT.prerequisiteEn}
                    </AppText>
                    <AppText variant="caption" tone="tertiary" locale="en" resolvedTheme={resolvedTheme}>
                      {MAILENABLE_INTEGRATION_CONTRACT.endpoint}
                    </AppText>
                  </View>
                ) : null}
              </View>
            ) : null}

            {loading ? (
              <AppText
                variant="caption"
                tone="secondary"
                locale={locale}
                resolvedTheme={resolvedTheme}
                align="center"
              >
                {ar ? "جارٍ الاستعلام عن حالة خادم المستلم..." : "Checking recipient server status..."}
              </AppText>
            ) : null}

            {/* Per-Recipient Breakdown: To & CC */}
            {(
              [
                { groupKey: "to", titleAr: "المستلمون الأساسيون (To)", titleEn: "Primary Recipients (To)", list: toRecipients },
                { groupKey: "cc", titleAr: "النسخة (CC)", titleEn: "Carbon Copy (CC)", list: ccRecipients },
              ] as const
            ).map((group) =>
              group.list.length > 0 ? (
                <View
                  key={group.groupKey}
                  style={[
                    styles.card,
                    { backgroundColor: palette.card, borderColor: palette.border, gap: 10 },
                  ]}
                >
                  <View style={[styles.rowBetween, { flexDirection: rowDirection }]}>
                    <AppText
                      variant="bodyStrong"
                      tone="primary"
                      locale={locale}
                      resolvedTheme={resolvedTheme}
                    >
                      {ar ? group.titleAr : group.titleEn}
                    </AppText>
                    <AppText variant="caption" tone="tertiary" locale="en" resolvedTheme={resolvedTheme}>
                      {String(group.list.length)}
                    </AppText>
                  </View>

                  {group.list.map((rec) => {
                    const badge = getMailEnableStatusBadge(rec.status, locale)
                    const hopLabel = getMailEnableHopBadge(rec.hopClassification, locale)
                    return (
                      <View
                        key={`${rec.role}:${rec.email}`}
                        style={[
                          styles.recipientRow,
                          { backgroundColor: palette.surface, borderColor: palette.border },
                        ]}
                      >
                        <View style={[styles.rowBetween, { flexDirection: rowDirection }]}>
                          <AppText
                            variant="caption"
                            tone="primary"
                            locale="en"
                            resolvedTheme={resolvedTheme}
                            style={{ fontWeight: "700", flex: 1 }}
                            numberOfLines={1}
                          >
                            {rec.email}
                          </AppText>
                          <StatusBadge
                            label={badge.label}
                            tone={badge.tone}
                            locale={locale}
                            resolvedTheme={resolvedTheme}
                          />
                        </View>

                        <View style={[styles.metaRow, { flexDirection: rowDirection }]}>
                          <View
                            style={[
                              styles.metaTag,
                              { backgroundColor: palette.card, borderColor: palette.border },
                            ]}
                          >
                            <AppText
                              variant="caption"
                              tone="secondary"
                              locale={locale}
                              resolvedTheme={resolvedTheme}
                              style={{ fontSize: 10 }}
                            >
                              {hopLabel}
                            </AppText>
                          </View>
                          {rec.smtpCode ? (
                            <View
                              style={[
                                styles.metaTag,
                                { backgroundColor: palette.card, borderColor: palette.border },
                              ]}
                            >
                              <AppText
                                variant="caption"
                                tone="secondary"
                                locale="en"
                                resolvedTheme={resolvedTheme}
                                style={{ fontSize: 10, fontWeight: "700" }}
                              >
                                {`SMTP ${rec.smtpCode}`}
                              </AppText>
                            </View>
                          ) : null}
                          {rec.remoteHostLabel ? (
                            <AppText
                              variant="caption"
                              tone="tertiary"
                              locale="en"
                              resolvedTheme={resolvedTheme}
                              style={{ fontSize: 10 }}
                              numberOfLines={1}
                            >
                              {rec.remoteHostLabel}
                            </AppText>
                          ) : null}
                        </View>

                        <AppText
                          variant="caption"
                          tone="secondary"
                          locale={locale}
                          resolvedTheme={resolvedTheme}
                          align={textAlign}
                        >
                          {ar ? rec.safeSummaryAr : rec.safeSummaryEn}
                        </AppText>
                      </View>
                    )
                  })}
                </View>
              ) : null,
            )}

            {/* Security & Protocol Guarantee Footer */}
            <View
              style={[
                styles.footerNote,
                { backgroundColor: palette.surface, borderColor: palette.border },
              ]}
            >
              <AppText
                variant="caption"
                tone="secondary"
                locale={locale}
                resolvedTheme={resolvedTheme}
                align={textAlign}
              >
                {ar
                  ? "• لا تُرسل سجلات MailEnable الخام أو عناوين IP الداخلية للتطبيق.\n• قبول خادم الوجهة لا يثبت قراءة المستلم أو وصول الرسالة إلى صندوق الوارد (Inbox)."
                  : "• Raw MailEnable SMTP/MTA logs and internal server IPs are never transmitted to the app.\n• Destination server acceptance never proves email reading or Inbox placement."}
              </AppText>
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(13, 12, 11, 0.56)",
  },
  dismissOverlay: {
    flex: 1,
  },
  sheet: {
    maxHeight: "90%",
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderTopWidth: 1,
    overflow: "hidden",
  },
  header: {
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: LAYOUT.screenPadding,
    paddingVertical: 14,
    borderBottomWidth: 1,
    gap: 10,
  },
  headerActions: {
    alignItems: "center",
    gap: 8,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  scrollContent: {
    padding: LAYOUT.screenPadding,
    paddingBottom: 32,
    gap: 12,
  },
  previewRow: {
    flexWrap: "wrap",
    gap: 6,
  },
  previewChip: {
    borderRadius: RADIUS.md,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  card: {
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    padding: 12,
  },
  rowBetween: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  counterRow: {
    flexWrap: "wrap",
    gap: 6,
    marginTop: 4,
  },
  counterChip: {
    flexGrow: 1,
    minWidth: 62,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 6,
    alignItems: "center",
  },
  prereqBox: {
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    padding: 10,
    gap: 4,
  },
  recipientRow: {
    borderRadius: RADIUS.md,
    borderWidth: 1,
    padding: 10,
    gap: 6,
  },
  metaRow: {
    flexWrap: "wrap",
    alignItems: "center",
    gap: 6,
  },
  metaTag: {
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  footerNote: {
    borderRadius: RADIUS.md,
    borderWidth: 1,
    padding: 10,
  },
})
