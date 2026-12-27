/**
 * MOB-032 — Official Figma `Team · Update milestone (sheet)` (`4:69989..70403`).
 *
 * Guarantees:
 * - Presents target stage status selector (`in_progress`, `completed`, and admin-only reopen).
 * - Strictly separates Customer-Facing Update Note (visible in client tracking & notification)
 *   from Internal Team Note (staff-only, never sent to client).
 * - Prevents double-saves via `MilestoneSaveCoordinator` mutex + stable per-intent `Idempotency-Key`.
 * - Surfaces `409 Conflict` with an explicit **Reload Latest Version** action without ever
 *   overwriting a colleague's edit or emitting a false success toast.
 * - Re-reads tracking immediately after successful save and emits strictly ONE event.
 */

import React, { useEffect, useMemo, useRef, useState } from "react"
import {
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from "react-native"
import { BottomSheet, StateBanner, StatusBadge } from "../ui"
import { AppIcon } from "../ui/AppIcon"
import { AppText } from "../ui/AppText"
import {
  buildMilestoneIdempotencyKey,
  MilestoneSaveCoordinator,
  validateMilestoneUpdateDraft,
  type MilestoneUpdateDraft,
} from "../../staff/milestoneUpdateCore"
import {
  getTeamServiceLabel,
  type TeamRequestDetailBundle,
  type TeamRequestServiceRow,
  type TeamServiceStageItem,
  type TeamStageStatus,
} from "../../staff/teamRequestsCore"
import type { StaffCapabilities } from "../../staff/teamOverviewCore"
import { isRtlLocale, type AppLocale } from "../../i18n/translations"
import { getPalette, RADIUS, type ResolvedTheme } from "../../theme/tokens"

export type MilestonePreviewSim = "normal" | "conflict" | "error"

export interface UpdateMilestoneSheetProps {
  visible: boolean
  bundle: TeamRequestDetailBundle | null
  service: TeamRequestServiceRow | null
  stage: TeamServiceStageItem | null
  capabilities: StaffCapabilities
  currentStaffUserId?: string | null
  previewSim?: MilestonePreviewSim
  locale: AppLocale
  resolvedTheme: ResolvedTheme
  onClose: () => void
  onSubmitToServer: (draft: MilestoneUpdateDraft) => Promise<{
    success?: boolean
    changed?: boolean
    replayed?: boolean
    eventId?: string | null
    revision?: number
  }>
  onReloadLatest: () => Promise<void>
  onMilestoneSavedOnce: (info: {
    serviceId: string
    stageKey: string
    nextStatus: TeamStageStatus
    customerNote: string
    internalNote: string
    eventId: string
    replayed: boolean
  }) => void
}

export function UpdateMilestoneSheet({
  visible,
  bundle,
  service,
  stage,
  capabilities,
  currentStaffUserId = "staff_me",
  previewSim = "normal",
  locale,
  resolvedTheme,
  onClose,
  onSubmitToServer,
  onReloadLatest,
  onMilestoneSavedOnce,
}: UpdateMilestoneSheetProps) {
  const palette = getPalette(resolvedTheme)
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"
  const textAlign = rtl ? "right" : "left"
  const ar = locale === "ar"

  const coordinatorRef = useRef<MilestoneSaveCoordinator>(new MilestoneSaveCoordinator())
  const [nextStatus, setNextStatus] = useState<TeamStageStatus>("completed")
  const [customerNote, setCustomerNote] = useState<string>("")
  const [internalNote, setInternalNote] = useState<string>("")
  const [intentNonce, setIntentNonce] = useState<string>("init")
  const [saving, setSaving] = useState<boolean>(false)
  const [reloading, setReloading] = useState<boolean>(false)
  const [conflictBanner, setConflictBanner] = useState<string | null>(null)
  const [errorBanner, setErrorBanner] = useState<string | null>(null)
  const [webSimMode, setWebSimMode] = useState<MilestonePreviewSim>(previewSim)

  // Reset form draft whenever opened for a stage or revision updates
  useEffect(() => {
    if (!visible || !service || !stage) return
    setNextStatus(
      stage.status === "completed"
        ? "in_progress"
        : stage.status === "not_started"
          ? "completed"
          : "completed",
    )
    setCustomerNote(stage.customerNote ?? stage.staffNote ?? "")
    setInternalNote(stage.internalNote ?? "")
    setIntentNonce(`${service.id}_${stage.stageKey}_${service.revision}_${Date.now()}`)
    setConflictBanner(null)
    setErrorBanner(null)
    setWebSimMode(previewSim)
  }, [previewSim, service, stage, visible])

  const idempotencyKey = useMemo(() => {
    if (!bundle || !service || !stage) return "mob32_idle"
    return buildMilestoneIdempotencyKey({
      userId: currentStaffUserId ?? "staff",
      requestId: bundle.request.id,
      serviceId: service.id,
      stageKey: stage.stageKey,
      nextStatus,
      expectedRevision: service.revision,
      intentNonce,
    })
  }, [bundle, currentStaffUserId, intentNonce, nextStatus, service, stage])

  const currentDraft: MilestoneUpdateDraft | null = useMemo(() => {
    if (!service || !stage) return null
    return {
      serviceId: service.id,
      stageKey: stage.stageKey,
      nextStatus,
      expectedRevision: service.revision,
      customerNote,
      internalNote,
      idempotencyKey,
    }
  }, [customerNote, idempotencyKey, internalNote, nextStatus, service, stage])

  const liveValidation = useMemo(() => {
    if (!bundle || !currentDraft) return null
    return validateMilestoneUpdateDraft({
      bundle,
      capabilities,
      draft: currentDraft,
    })
  }, [bundle, capabilities, currentDraft])

  const canReopen = stage?.status === "completed" && capabilities.role === "super_admin"

  const statusOptions: ReadonlyArray<{ value: TeamStageStatus; ar: string; en: string }> =
    canReopen
      ? [
          { value: "in_progress", ar: "إعادة فتح (قيد التنفيذ)", en: "Reopen (In Progress)" },
          { value: "not_started", ar: "إعادة تعيين (لم تبدأ)", en: "Reset (Not Started)" },
        ]
      : [
          { value: "in_progress", ar: "قيد التنفيذ", en: "In Progress" },
          { value: "completed", ar: "مكتملة", en: "Completed" },
        ]

  const handleSave = async () => {
    if (!bundle || !service || !stage || !currentDraft || saving) return
    setConflictBanner(null)
    setErrorBanner(null)

    if (Platform.OS === "web" && webSimMode === "conflict") {
      setConflictBanner(
        ar
          ? "تعارض مراجعة (409) — قام زميل بتحديث هذه الخدمة إلى مراجعة أحدث. لم يتم استبدال تعديله؛ اضغط «جلب أحدث نسخة»."
          : "Revision conflict (409) — a colleague already updated this service. Their edit was preserved; tap Reload Latest Version.",
      )
      return
    }
    if (Platform.OS === "web" && webSimMode === "error") {
      setErrorBanner(
        ar
          ? "فشل الحفظ على الخادم — لم يتم تحديث المرحلة ولم يُرسل أي تنبيه للعميل."
          : "Save failed on server — stage was not updated and no customer alert was sent.",
      )
      return
    }

    setSaving(true)
    const outcome = await coordinatorRef.current.submit({
      bundle,
      capabilities,
      draft: currentDraft,
      saveStage: onSubmitToServer,
      refetchTracking: onReloadLatest,
      onSingleSuccessEvent: (eventId, replayed) => {
        onMilestoneSavedOnce({
          serviceId: currentDraft.serviceId,
          stageKey: currentDraft.stageKey,
          nextStatus: currentDraft.nextStatus,
          customerNote: currentDraft.customerNote.trim(),
          internalNote: currentDraft.internalNote.trim(),
          eventId,
          replayed,
        })
      },
    })
    setSaving(false)

    if (outcome.status === "ignored_in_flight") return
    if (outcome.status === "validation_failed") {
      setErrorBanner(ar ? outcome.messageAr : outcome.messageEn)
      return
    }
    if (outcome.status === "conflict") {
      setConflictBanner(ar ? outcome.messageAr : outcome.messageEn)
      return
    }
    if (outcome.status === "error") {
      setErrorBanner(ar ? outcome.messageAr : outcome.messageEn)
      return
    }

    onClose()
  }

  const handleReloadAfterConflict = async () => {
    if (reloading) return
    setReloading(true)
    setConflictBanner(null)
    setErrorBanner(null)
    if (Platform.OS === "web") {
      setWebSimMode("normal")
    }
    try {
      await onReloadLatest()
    } finally {
      setReloading(false)
    }
  }

  if (!service || !stage || !bundle) return null

  return (
    <BottomSheet
      visible={visible}
      title={ar ? "تحديث مرحلة التنفيذ" : "Update Milestone"}
      subtitle={`${bundle.request.trackingNumber} · ${getTeamServiceLabel(service.serviceKey, locale)}`}
      onClose={saving ? () => undefined : onClose}
      locale={locale}
      resolvedTheme={resolvedTheme}
      footer={
        <View style={{ gap: 10 }}>
          {conflictBanner ? (
            <Pressable
              accessibilityRole="button"
              disabled={reloading}
              onPress={() => void handleReloadAfterConflict()}
              style={[
                styles.primaryBtn,
                { backgroundColor: palette.warning },
              ]}
            >
              <AppIcon name="refresh-cw" size={16} color="#ffffff" />
              <AppText variant="bodyStrong" locale={locale} resolvedTheme="dark" style={{ color: "#ffffff" }}>
                {reloading
                  ? ar
                    ? "جارٍ جلب أحدث نسخة..."
                    : "Reloading latest..."
                  : ar
                    ? "جلب أحدث نسخة"
                    : "Reload Latest Version"}
              </AppText>
            </Pressable>
          ) : (
            <Pressable
              accessibilityRole="button"
              disabled={saving || (liveValidation !== null && !liveValidation.valid)}
              onPress={() => void handleSave()}
              style={[
                styles.primaryBtn,
                {
                  backgroundColor:
                    saving || (liveValidation !== null && !liveValidation.valid)
                      ? palette.muted
                      : palette.accent,
                },
              ]}
            >
              <AppIcon name="check-circle" size={17} color="#ffffff" />
              <AppText variant="bodyStrong" locale={locale} resolvedTheme="dark" style={{ color: "#ffffff" }}>
                {saving
                  ? ar
                    ? "جارٍ الحفظ وإبلاغ العميل..."
                    : "Saving & notifying client..."
                  : ar
                    ? "حفظ التحديث وإبلاغ العميل"
                    : "Save Update & Notify Client"}
              </AppText>
            </Pressable>
          )}
        </View>
      }
    >
      <View style={{ gap: 14 }}>
        {/* Stage Context Summary */}
        <View
          style={[
            styles.contextBox,
            { backgroundColor: palette.surface, borderColor: palette.border },
          ]}
        >
          <View style={[styles.contextTopRow, { flexDirection: rowDirection }]}>
            <AppText
              variant="bodyStrong"
              tone="primary"
              locale={locale}
              resolvedTheme={resolvedTheme}
              style={{ flex: 1 }}
              align={textAlign}
            >
              {ar ? stage.labelAr : stage.labelEn}
            </AppText>
            <StatusBadge
              label={`rev #${service.revision}`}
              tone="info"
              locale="en"
              resolvedTheme={resolvedTheme}
              showDot={false}
            />
          </View>
          <AppText
            variant="caption"
            tone="secondary"
            locale={locale}
            resolvedTheme={resolvedTheme}
            align={textAlign}
          >
            {ar
              ? `العميل: ${bundle.request.customer.companyName} — سيصل إشعار واحد للعميل يفتح هذا الطلب والمرحلة مباشرة.`
              : `Client: ${bundle.request.customer.companyName} — sends one notification linking directly to this request & milestone.`}
          </AppText>
        </View>

        {/* Web Preview Simulation Toggle (web-only, zero prod impact) */}
        {Platform.OS === "web" ? (
          <View style={[styles.simRow, { flexDirection: rowDirection }]}>
            {(
              [
                { id: "normal", ar: "حفظ طبيعي", en: "Normal Save" },
                { id: "conflict", ar: "محاكاة 409 تعارض", en: "Sim 409 Conflict" },
                { id: "error", ar: "محاكاة فشل حفظ", en: "Sim Save Error" },
              ] as const
            ).map((opt) => {
              const active = webSimMode === opt.id
              return (
                <Pressable
                  key={opt.id}
                  onPress={() => {
                    setWebSimMode(opt.id)
                    setConflictBanner(null)
                    setErrorBanner(null)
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

        {/* Conflict 409 Banner */}
        {conflictBanner ? (
          <StateBanner
            tone="warning"
            title={ar ? "تعارض في رقم المراجعة (409)" : "Revision Conflict (409)"}
            message={conflictBanner}
            locale={locale}
            resolvedTheme={resolvedTheme}
          />
        ) : null}

        {/* Validation or Error Banner */}
        {errorBanner ? (
          <StateBanner
            tone="danger"
            title={ar ? "تعذر إتمام الحفظ" : "Could Not Save"}
            message={errorBanner}
            locale={locale}
            resolvedTheme={resolvedTheme}
          />
        ) : liveValidation && !liveValidation.valid ? (
          <StateBanner
            tone="warning"
            title={ar ? "تحقق قبل الحفظ" : "Check Required Fields"}
            message={ar ? liveValidation.messageAr : liveValidation.messageEn}
            locale={locale}
            resolvedTheme={resolvedTheme}
          />
        ) : null}

        {/* Target Stage Status Selector */}
        <View style={{ gap: 8 }}>
          <AppText
            variant="caption"
            tone="secondary"
            locale={locale}
            resolvedTheme={resolvedTheme}
            align={textAlign}
            style={{ fontWeight: "700" }}
          >
            {ar ? "حالة المرحلة الجديدة" : "NEW MILESTONE STATUS"}
          </AppText>
          <View style={[styles.statusRow, { flexDirection: rowDirection }]}>
            {statusOptions.map((opt) => {
              const selected = nextStatus === opt.value
              return (
                <Pressable
                  key={opt.value}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                  onPress={() => setNextStatus(opt.value)}
                  style={[
                    styles.statusOption,
                    {
                      backgroundColor: selected ? palette.accentSoft : palette.surface,
                      borderColor: selected ? palette.accent : palette.borderStrong,
                    },
                  ]}
                >
                  <AppText
                    variant="bodyStrong"
                    tone={selected ? "accent" : "primary"}
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    align="center"
                  >
                    {ar ? opt.ar : opt.en}
                  </AppText>
                </Pressable>
              )
            })}
          </View>
        </View>

        {/* 1. Customer-Facing Update Note (Visible to Client) */}
        <View style={{ gap: 6 }}>
          <View style={[styles.fieldLabelRow, { flexDirection: rowDirection }]}>
            <AppText
              variant="bodyStrong"
              tone="primary"
              locale={locale}
              resolvedTheme={resolvedTheme}
            >
              {ar ? "رسالة للعميل" : "Customer Update"}
            </AppText>
            <StatusBadge
              label={ar ? "تظهر للعميل في الإشعار" : "Visible to client"}
              tone="positive"
              locale={locale}
              resolvedTheme={resolvedTheme}
              showDot={false}
            />
          </View>
          <TextInput
            value={customerNote}
            onChangeText={setCustomerNote}
            multiline
            numberOfLines={3}
            maxLength={1000}
            placeholder={
              ar
                ? "اكتب تحديثًا واضحًا للعميل (مثال: غادرت الشاحنة المصنع في طريقها لميناء دمياط)..."
                : "Write a clear update for the customer (e.g. Truck departed factory heading to Damietta Port)..."
            }
            placeholderTextColor={palette.textTertiary}
            style={[
              styles.textArea,
              {
                backgroundColor: palette.surface,
                borderColor: palette.borderStrong,
                color: palette.textPrimary,
                textAlign,
              },
            ]}
          />
        </View>

        {/* 2. Internal Staff-Only Note (Strictly hidden from Customer!) */}
        <View style={{ gap: 6 }}>
          <View style={[styles.fieldLabelRow, { flexDirection: rowDirection }]}>
            <View style={[styles.internalLabelGroup, { flexDirection: rowDirection }]}>
              <AppIcon name="lock" size={14} color={palette.textSecondary} />
              <AppText
                variant="bodyStrong"
                tone="primary"
                locale={locale}
                resolvedTheme={resolvedTheme}
              >
                {ar ? "ملاحظة داخلية للفريق" : "Internal Team Note"}
              </AppText>
            </View>
            <StatusBadge
              label={ar ? "سرية — لا تصل للعميل" : "Staff only · hidden"}
              tone="neutral"
              locale={locale}
              resolvedTheme={resolvedTheme}
              showDot={false}
            />
          </View>
          <TextInput
            value={internalNote}
            onChangeText={setInternalNote}
            multiline
            numberOfLines={2}
            maxLength={1000}
            placeholder={
              ar
                ? "ملاحظات تشغيلية داخلية للزملاء فقط (رقم سائق، تنسيق جمركي داخلي)..."
                : "Internal ops notes for colleagues only (driver ref, internal broker handoff)..."
            }
            placeholderTextColor={palette.textTertiary}
            style={[
              styles.textArea,
              {
                backgroundColor: palette.surface,
                borderColor: palette.border,
                color: palette.textPrimary,
                textAlign,
                minHeight: 70,
              },
            ]}
          />
        </View>
      </View>
    </BottomSheet>
  )
}

const styles = StyleSheet.create({
  contextBox: {
    borderRadius: RADIUS.md,
    borderWidth: 1,
    padding: 12,
    gap: 6,
  },
  contextTopRow: {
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
  statusRow: {
    gap: 10,
  },
  statusOption: {
    flex: 1,
    paddingVertical: 11,
    paddingHorizontal: 10,
    borderRadius: RADIUS.md,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  fieldLabelRow: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  internalLabelGroup: {
    alignItems: "center",
    gap: 5,
  },
  textArea: {
    borderWidth: 1,
    borderRadius: RADIUS.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 84,
    fontSize: 14,
    textAlignVertical: "top",
  },
  primaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 14,
    borderRadius: RADIUS.md,
  },
})
