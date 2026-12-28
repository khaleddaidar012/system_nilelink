/**
 * MOB-031 — NileLink Team Manage Request Screen (`Team · Manage request` · Figma `4:69632..69899`).
 *
 * Guarantees:
 * - Loads BOTH `GET /api/admin/requests/{id}` and `GET /api/admin/requests/{id}/tracking`.
 * - Strictly separates General Request Status (`request.status`) from Per-Service Status
 *   (`service.status`) and Per-Stage Status (`stage.status`).
 * - Renders multi-service execution in exact server sequence (`executionOrder: 1, 2, 3...`),
 *   highlighting locked services (`executionLocked: true`, `waitingForService`) and disabling
 *   all unavailable stages.
 * - Strictly enforces `resolveAllowedRequestActions(...)` before displaying Quote Pricing,
 *   Documents Review, or Execution Stage actions (all linked to the exact `request.id`).
 * - Blocks direct attempts to execute locked/unavailable stages (`validateDirectStageExecutionGuard`)
 *   both via UI and deep-link simulation (`MOB-031 AC #2`).
 * - Propagates live status updates back to `TeamRequestsScreen` while preserving active filters
 *   (`MOB-031 AC #1`).
 */

import React, { useCallback, useEffect, useMemo, useState } from "react"
import {
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from "react-native"
import {
  ErrorStateView,
  LoadingSkeletonState,
} from "../components/states/SharedStates"
import { BottomSheet, StateBanner, StatusBadge } from "../components/ui"
import {
  UpdateMilestoneSheet,
  type MilestonePreviewSim,
} from "../components/staff/UpdateMilestoneSheet"
import type { MilestoneUpdateDraft } from "../staff/milestoneUpdateCore"
import { AppIcon } from "../components/ui/AppIcon"
import { AppText } from "../components/ui/AppText"
import {
  createIsolatedWebPreviewManageRequest,
  getTeamRequestStatusMeta,
  getTeamServiceLabel,
  getTeamServiceStatusMeta,
  parseAdminRequestManageBundle,
  resolveAllowedRequestActions,
  validateDirectStageExecutionGuard,
  type ReturnedRequestStatusPatch,
  type TeamRequestDetailBundle,
  type TeamRequestServiceRow,
  type TeamServiceStageItem,
  type TeamStageStatus,
} from "../staff/teamRequestsCore"
import type { StaffCapabilities } from "../staff/teamOverviewCore"
import { isStaffRole, type SessionBootstrapSnapshot } from "../navigation/routingCore"
import { isRtlLocale, type AppLocale } from "../i18n/translations"
import type { NileLinkMobileApiClient } from "../services/apiClient"
import { NileLinkApiError } from "../services/apiContract"
import { formatCurrencyAmount, formatDateDMY } from "../theme/formatting"
import {
  getPalette,
  LAYOUT,
  RADIUS,
  type ResolvedTheme,
  type ThemeMode,
} from "../theme/tokens"

export interface DirectStageAttemptParam {
  serviceId: string
  stageKey: string
  nextStatus: TeamStageStatus
}

export interface TeamManageRequestScreenProps {
  apiClient: NileLinkMobileApiClient
  requestId: string
  session: SessionBootstrapSnapshot
  currentStaffUserId?: string | null
  capabilities: StaffCapabilities
  initialDirectStageAttempt?: DirectStageAttemptParam | null
  initialOpenMilestoneSheet?: boolean
  previewMilestoneSim?: MilestonePreviewSim
  locale: AppLocale
  themeMode: ThemeMode
  resolvedTheme: ResolvedTheme
  onChangeLocale: (locale: AppLocale) => void
  onChangeThemeMode: (mode: ThemeMode) => void
  onBack: () => void
  onOpenCreateQuote?: (bundle: TeamRequestDetailBundle) => void
  onOpenReviewDocuments?: () => void
  onRequestStatusUpdated?: (patch: ReturnedRequestStatusPatch) => void
  onSessionExpired?: () => void
  onUnauthorizedAccess?: () => void
}

interface ActionSheetModalState {
  kind: "pricing" | "documents" | "stage_updated"
  titleAr: string
  titleEn: string
  bodyAr: string
  bodyEn: string
}

export function TeamManageRequestScreen({
  apiClient,
  requestId,
  session,
  currentStaffUserId = "staff_me",
  capabilities,
  initialDirectStageAttempt = null,
  initialOpenMilestoneSheet = false,
  previewMilestoneSim = "normal",
  locale,
  themeMode,
  resolvedTheme,
  onChangeLocale,
  onChangeThemeMode,
  onBack,
  onOpenCreateQuote,
  onOpenReviewDocuments,
  onRequestStatusUpdated,
  onSessionExpired,
  onUnauthorizedAccess,
}: TeamManageRequestScreenProps) {
  const palette = getPalette(resolvedTheme)
  const heroBg = resolvedTheme === "dark" ? "#1e1c1a" : "#161616"
  const heroText = "#f2eee6"
  const heroMuted = "#b8b0a4"
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"
  const textAlign = rtl ? "right" : "left"
  const ar = locale === "ar"

  const isAuthorized = Platform.OS === "web" || isStaffRole(session.role)

  const [bundle, setBundle] = useState<TeamRequestDetailBundle | null>(() =>
    Platform.OS === "web"
      ? createIsolatedWebPreviewManageRequest(requestId, locale, {
          readOnly: capabilities.readOnly,
        })
      : null,
  )
  const [loading, setLoading] = useState<boolean>(Platform.OS !== "web")
  const [refreshing, setRefreshing] = useState<boolean>(false)
  const [errorState, setErrorState] = useState<"none" | "forbidden" | "not_found" | "network">(
    "none",
  )
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [busyStageKey, setBusyStageKey] = useState<string | null>(null)
  const [milestoneTarget, setMilestoneTarget] = useState<{
    serviceId: string
    stageKey: string
  } | null>(null)
  const [guardBanner, setGuardBanner] = useState<{
    tone: "danger" | "warning" | "positive"
    title: string
    message: string
  } | null>(null)
  const [actionSheet, setActionSheet] = useState<ActionSheetModalState | null>(null)

  useEffect(() => {
    if (Platform.OS === "web") {
      setBundle(
        createIsolatedWebPreviewManageRequest(requestId, locale, {
          readOnly: capabilities.readOnly,
        }),
      )
      setLoading(false)
      setErrorState("none")
    }
  }, [capabilities.readOnly, locale, requestId])

  const loadDetailAndTracking = useCallback(
    async (opts: { isRefresh?: boolean } = {}) => {
      if (!isAuthorized) {
        setErrorState("forbidden")
        setLoading(false)
        setRefreshing(false)
        return
      }
      if (opts.isRefresh) setRefreshing(true)
      setErrorState("none")
      setErrorMessage(null)

      if (Platform.OS === "web") {
        await new Promise((r) => setTimeout(r, 120))
        setBundle(
          createIsolatedWebPreviewManageRequest(requestId, locale, {
            readOnly: capabilities.readOnly,
          }),
        )
        setLoading(false)
        setRefreshing(false)
        return
      }

      try {
        const [detailRaw, trackingRaw] = await Promise.all([
          apiClient.getAdminRequestDetail(requestId),
          apiClient.getAdminRequestTracking(requestId),
        ])
        const parsed = parseAdminRequestManageBundle(detailRaw, trackingRaw)
        if (!parsed) {
          setErrorState("not_found")
          return
        }
        setBundle(parsed)
      } catch (err) {
        if (err instanceof NileLinkApiError) {
          if (err.code === "session_expired" || err.httpStatus === 401) {
            onSessionExpired?.()
            return
          }
          if (err.code === "forbidden" || err.httpStatus === 403) {
            setErrorState("forbidden")
            onUnauthorizedAccess?.()
            return
          }
          if (err.code === "not_found" || err.httpStatus === 404) {
            setErrorState("not_found")
            return
          }
        }
        setErrorState("network")
        setErrorMessage(
          ar
            ? "تعذر تحميل تفاصيل الطلب وخدمات التنفيذ. تحقق من الاتصال وأعد المحاولة."
            : "Could not load request details and service tracking. Check connection and retry.",
        )
      } finally {
        setLoading(false)
        setRefreshing(false)
      }
    },
    [
      apiClient,
      ar,
      capabilities.readOnly,
      isAuthorized,
      locale,
      onSessionExpired,
      onUnauthorizedAccess,
      requestId,
    ],
  )

  useEffect(() => {
    if (Platform.OS !== "web") {
      void loadDetailAndTracking()
    }
  }, [loadDetailAndTracking])

  const allowedActions = useMemo(
    () => (bundle ? resolveAllowedRequestActions(bundle, capabilities) : null),
    [bundle, capabilities],
  )

  // Open UpdateMilestoneSheet directly when requested by MOB-032 preview shortcut
  useEffect(() => {
    if (!initialOpenMilestoneSheet || !bundle || !allowedActions?.nextExecutableStage) return
    setMilestoneTarget({
      serviceId: allowedActions.nextExecutableStage.serviceId,
      stageKey: allowedActions.nextExecutableStage.stageKey,
    })
  }, [allowedActions?.nextExecutableStage, bundle, initialOpenMilestoneSheet])

  const activeMilestoneService = useMemo(
    () =>
      bundle && milestoneTarget
        ? bundle.orderedTrackingServices.find((s) => s.id === milestoneTarget.serviceId) ?? null
        : null,
    [bundle, milestoneTarget],
  )
  const activeMilestoneStage = useMemo(
    () =>
      activeMilestoneService && milestoneTarget
        ? activeMilestoneService.stages.find((st) => st.stageKey === milestoneTarget.stageKey) ??
          null
        : null,
    [activeMilestoneService, milestoneTarget],
  )

  const openMilestoneSheetForStage = useCallback(
    (service: TeamRequestServiceRow, stage: TeamServiceStageItem) => {
      if (!bundle) return
      const targetStatus: TeamStageStatus =
        stage.status === "completed" ? "in_progress" : "completed"
      const verdict = validateDirectStageExecutionGuard({
        bundle,
        capabilities,
        serviceId: service.id,
        stageKey: stage.stageKey,
        nextStatus: targetStatus,
      })
      if (!verdict.allowed) {
        setGuardBanner({
          tone: verdict.code === "forbidden" ? "danger" : "warning",
          title: ar ? "الإجراء غير متاح حاليًا" : "Stage Action Blocked",
          message: ar ? verdict.reasonAr : verdict.reasonEn,
        })
        return
      }
      setGuardBanner(null)
      setMilestoneTarget({ serviceId: service.id, stageKey: stage.stageKey })
    },
    [ar, bundle, capabilities],
  )

  const handleSubmitMilestoneDraft = useCallback(
    async (draft: MilestoneUpdateDraft) => {
      if (!bundle) throw new Error("Missing request bundle")
      setBusyStageKey(`${draft.serviceId}:${draft.stageKey}`)
      try {
        if (Platform.OS === "web") {
          await new Promise((r) => setTimeout(r, 150))
          const updatedAt = new Date().toISOString()
          let nextRev = draft.expectedRevision + 1
          setBundle((prev) => {
            if (!prev) return prev
            const updatedServices = prev.orderedTrackingServices.map((s) => {
              if (s.id !== draft.serviceId) return s
              nextRev = s.revision + 1
              const nextStages = s.stages.map((st) =>
                st.stageKey === draft.stageKey
                  ? {
                      ...st,
                      status: draft.nextStatus,
                      completedAt: draft.nextStatus === "completed" ? updatedAt : null,
                      staffNote: draft.customerNote.trim() || null,
                      customerNote: draft.customerNote.trim() || null,
                      internalNote: draft.internalNote.trim() || null,
                      staffName: session.userName ?? "Staff",
                    }
                  : st,
              )
              const allDone = nextStages.every((st) => st.status === "completed")
              return {
                ...s,
                revision: nextRev,
                status: allDone ? ("completed" as const) : ("active" as const),
                isCompleted: allDone,
                stages: nextStages,
                currentStageIndex: nextStages.findIndex((st) => st.status !== "completed"),
              }
            })
            const reEvaluated = updatedServices.map((s, idx) => {
              const blocker = updatedServices.slice(0, idx).find((prevSvc) => !prevSvc.isCompleted)
              return {
                ...s,
                executionLocked: Boolean(blocker),
                waitingForService: blocker?.serviceKey ?? null,
              }
            })
            const allServicesDone = reEvaluated.every((s) => s.isCompleted)
            const nextGeneralStatus = allServicesDone ? "completed" : prev.request.status
            onRequestStatusUpdated?.({
              id: prev.request.id,
              status: nextGeneralStatus,
              updatedAt,
            })
            return {
              ...prev,
              completed: allServicesDone,
              request: {
                ...prev.request,
                status: nextGeneralStatus,
                updatedAt,
              },
              orderedTrackingServices: reEvaluated,
            }
          })
          return {
            success: true,
            changed: true,
            replayed: false,
            eventId: draft.idempotencyKey,
            revision: nextRev,
          }
        }

        return await apiClient.updateAdminRequestTrackingStage(
          bundle.request.id,
          {
            serviceId: draft.serviceId,
            stageKey: draft.stageKey,
            status: draft.nextStatus,
            revision: draft.expectedRevision,
            customerNote: draft.customerNote,
            internalNote: draft.internalNote,
          },
          draft.idempotencyKey,
        )
      } finally {
        setBusyStageKey(null)
      }
    },
    [apiClient, bundle, onRequestStatusUpdated, session.userName],
  )

  const handleAttemptStageUpdate = useCallback(
    async (service: TeamRequestServiceRow, stage: TeamServiceStageItem, nextStatus: TeamStageStatus) => {
      if (!bundle) return

      // Strict client guard BEFORE any mutation (mirrors server 403/409 — MOB-031 AC #2)
      const verdict = validateDirectStageExecutionGuard({
        bundle,
        capabilities,
        serviceId: service.id,
        stageKey: stage.stageKey,
        nextStatus,
      })

      if (!verdict.allowed) {
        setGuardBanner({
          tone: verdict.code === "forbidden" ? "danger" : "warning",
          title: ar ? "الإجراء غير متاح حاليًا" : "Stage Action Blocked",
          message: ar ? verdict.reasonAr : verdict.reasonEn,
        })
        return
      }

      setBusyStageKey(`${service.id}:${stage.stageKey}`)
      setGuardBanner(null)

      if (Platform.OS === "web") {
        await new Promise((r) => setTimeout(r, 150))
        const updatedAt = new Date().toISOString()
        setBundle((prev) => {
          if (!prev) return prev
          const updatedServices = prev.orderedTrackingServices.map((s) => {
            if (s.id !== service.id) return s
            const nextStages = s.stages.map((st) =>
              st.stageKey === stage.stageKey
                ? {
                    ...st,
                    status: nextStatus,
                    completedAt: nextStatus === "completed" ? updatedAt : null,
                    staffName: session.userName ?? "Staff",
                  }
                : st,
            )
            const allDone = nextStages.every((st) => st.status === "completed")
            return {
              ...s,
              status: allDone ? ("completed" as const) : ("active" as const),
              isCompleted: allDone,
              stages: nextStages,
              currentStageIndex: nextStages.findIndex((st) => st.status !== "completed"),
            }
          })
          // Recompute locks if service #1 just completed!
          const reEvaluated = updatedServices.map((s, idx) => {
            const blocker = updatedServices.slice(0, idx).find((prevSvc) => !prevSvc.isCompleted)
            return {
              ...s,
              executionLocked: Boolean(blocker),
              waitingForService: blocker?.serviceKey ?? null,
            }
          })
          const allServicesDone = reEvaluated.every((s) => s.isCompleted)
          const nextGeneralStatus = allServicesDone ? "completed" : prev.request.status
          onRequestStatusUpdated?.({
            id: prev.request.id,
            status: nextGeneralStatus,
            updatedAt,
          })
          return {
            ...prev,
            completed: allServicesDone,
            request: {
              ...prev.request,
              status: nextGeneralStatus,
              updatedAt,
            },
            orderedTrackingServices: reEvaluated,
          }
        })
        setGuardBanner({
          tone: "positive",
          title: ar ? "تم تحديث المرحلة" : "Stage Updated",
          message: ar
            ? `تم تحديث مرحلة «${stage.labelAr}» بنجاح ومزامنة الحالة.`
            : `Updated "${stage.labelEn}" successfully and synced status.`,
        })
        setBusyStageKey(null)
        return
      }

      try {
        await apiClient.updateAdminRequestTrackingStage(bundle.request.id, {
          serviceId: service.id,
          stageKey: stage.stageKey,
          status: nextStatus,
          revision: service.revision,
        })
        await loadDetailAndTracking({ isRefresh: true })
        onRequestStatusUpdated?.({
          id: bundle.request.id,
          status: bundle.request.status,
          updatedAt: new Date().toISOString(),
        })
        setGuardBanner({
          tone: "positive",
          title: ar ? "تم حفظ تحديث المرحلة" : "Stage Update Saved",
          message: ar
            ? `تم تحديث مرحلة «${stage.labelAr}» في الخادم.`
            : `Stage "${stage.labelEn}" updated on server.`,
        })
      } catch (err) {
        const msg =
          err instanceof NileLinkApiError && err.serverMessage
            ? err.serverMessage
            : ar
              ? "رفض الخادم تحديث هذه المرحلة (تحقق من ترتيب الخدمات والصلاحية)."
              : "Server rejected stage update (verify service lock order and permissions)."
        setGuardBanner({
          tone: "danger",
          title: ar ? "تم رفض التحديث من الخادم" : "Update Rejected by Server",
          message: msg,
        })
      } finally {
        setBusyStageKey(null)
      }
    },
    [
      apiClient,
      ar,
      bundle,
      capabilities,
      loadDetailAndTracking,
      onRequestStatusUpdated,
      session.userName,
    ],
  )

  // MOB-031 AC #2: Evaluate any direct-link stage attempt immediately once bundle loads!
  useEffect(() => {
    if (!bundle || !initialDirectStageAttempt) return
    const verdict = validateDirectStageExecutionGuard({
      bundle,
      capabilities,
      serviceId: initialDirectStageAttempt.serviceId,
      stageKey: initialDirectStageAttempt.stageKey,
      nextStatus: initialDirectStageAttempt.nextStatus,
    })
    if (!verdict.allowed) {
      setGuardBanner({
        tone: "danger",
        title: ar ? "تم منع تنفيذ مرحلة غير متاحة عبر رابط مباشر" : "Direct Stage Link Blocked",
        message: ar ? verdict.reasonAr : verdict.reasonEn,
      })
    }
  }, [ar, bundle, capabilities, initialDirectStageAttempt])

  const generalMeta = bundle
    ? getTeamRequestStatusMeta(bundle.request.status, locale)
    : null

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
          accessibilityLabel={ar ? "رجوع للطلبات" : "Back to requests"}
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
            {ar ? "إدارة الطلب" : "Manage Request"}
          </AppText>
          <AppText
            variant="mono"
            tone="accent"
            locale="en"
            resolvedTheme={resolvedTheme}
            latinDigits
          >
            {bundle?.request.trackingNumber ?? requestId}
          </AppText>
        </View>

        <View style={[styles.headerActions, { flexDirection: rowDirection }]}>
          <Pressable
            accessibilityRole="button"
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
            accessibilityRole="button"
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

      {errorState === "forbidden" ? (
        <View style={styles.stateWrap}>
          <ErrorStateView
            title={ar ? "غير مصرح بالوصول" : "Access Denied"}
            description={
              ar
                ? "لا يمكن عرض تفاصيل إدارة الطلبات إلا لموظفي نايل لينك."
                : "Managing service requests is restricted to authorized NileLink staff."
            }
            retryLabel={ar ? "العودة" : "Go Back"}
            onRetry={onBack}
            locale={locale}
            resolvedTheme={resolvedTheme}
          />
        </View>
      ) : errorState === "not_found" ? (
        <View style={styles.stateWrap}>
          <ErrorStateView
            title={ar ? "الطلب غير موجود" : "Request Not Found"}
            description={
              ar
                ? "تعذر العثور على هذا الطلب أو ربما تم حذفه."
                : "Could not find this request record."
            }
            retryLabel={ar ? "العودة للقائمة" : "Back to Queue"}
            onRetry={onBack}
            locale={locale}
            resolvedTheme={resolvedTheme}
          />
        </View>
      ) : loading || !bundle ? (
        <ScrollView contentContainerStyle={styles.scrollContent}>
          <LoadingSkeletonState variant="dashboard" resolvedTheme={resolvedTheme} />
        </ScrollView>
      ) : errorState === "network" ? (
        <View style={styles.stateWrap}>
          <ErrorStateView
            title={ar ? "تعذر تحميل الطلب" : "Could Not Load Request"}
            description={errorMessage ?? ""}
            retryLabel={ar ? "إعادة المحاولة" : "Retry"}
            onRetry={() => void loadDetailAndTracking()}
            locale={locale}
            resolvedTheme={resolvedTheme}
          />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void loadDetailAndTracking({ isRefresh: true })}
              tintColor={palette.accent}
            />
          }
        >
          {/* Guard / Feedback Banner (e.g. Locked Service Direct Attempt Refusal) */}
          {guardBanner ? (
            <StateBanner
              tone={guardBanner.tone}
              title={guardBanner.title}
              message={guardBanner.message}
              locale={locale}
              resolvedTheme={resolvedTheme}
            />
          ) : null}

          {/* Read-only / Assigned-to-other Guard Notice */}
          {allowedActions?.blockedActionReasonAr ? (
            <StateBanner
              tone="warning"
              title={ar ? "وضع العرض فقط" : "View-Only Mode"}
              message={
                ar
                  ? allowedActions.blockedActionReasonAr
                  : (allowedActions.blockedActionReasonEn ?? "")
              }
              locale={locale}
              resolvedTheme={resolvedTheme}
            />
          ) : null}

          {/* Obsidian Hero: General Request Status + Customer Details */}
          <View style={[styles.heroCard, { backgroundColor: heroBg }]}>
            <View style={[styles.heroTopRow, { flexDirection: rowDirection }]}>
              <View style={{ gap: 2, alignItems: rtl ? "flex-end" : "flex-start" }}>
                <AppText variant="caption" locale={locale} resolvedTheme="dark" style={{ color: heroMuted }}>
                  {ar ? "الحالة العامة للطلب" : "OVERALL REQUEST STATUS"}
                </AppText>
                <AppText variant="mono" locale="en" resolvedTheme="dark" latinDigits style={{ color: heroText }}>
                  {bundle.request.trackingNumber}
                </AppText>
              </View>
              {generalMeta ? (
                <StatusBadge
                  label={generalMeta.label}
                  tone={generalMeta.tone}
                  locale={locale}
                  resolvedTheme="dark"
                />
              ) : null}
            </View>

            <AppText
              variant="h2"
              locale={locale}
              resolvedTheme="dark"
              align={textAlign}
              style={{ color: heroText }}
            >
              {bundle.request.subject}
            </AppText>
            {bundle.request.description ? (
              <AppText
                variant="body"
                locale={locale}
                resolvedTheme="dark"
                align={textAlign}
                style={{ color: heroMuted }}
              >
                {bundle.request.description}
              </AppText>
            ) : null}

            {/* Customer Card Inside Hero */}
            <View style={styles.customerStrip}>
              <View style={[styles.customerHeaderRow, { flexDirection: rowDirection }]}>
                <AppIcon name="company" size={16} color={palette.accent} />
                <AppText
                  variant="bodyStrong"
                  locale={locale}
                  resolvedTheme="dark"
                  align={textAlign}
                  style={{ color: heroText, flex: 1 }}
                >
                  {bundle.request.customer.companyName}
                </AppText>
                {bundle.request.customer.customerCode ? (
                  <AppText variant="mono" locale="en" resolvedTheme="dark" latinDigits style={{ color: heroMuted, fontSize: 11 }}>
                    {bundle.request.customer.customerCode}
                  </AppText>
                ) : null}
              </View>

              <View style={[styles.heroMetaRow, { flexDirection: rowDirection }]}>
                <AppText variant="caption" locale={locale} resolvedTheme="dark" style={{ color: heroMuted }}>
                  {ar
                    ? `المسؤول: ${bundle.request.assignedStaff?.name ?? "غير مسند"}`
                    : `Assignee: ${bundle.request.assignedStaff?.name ?? "Unassigned"}`}
                </AppText>
                {bundle.request.complianceNumber ? (
                  <AppText variant="caption" locale="en" resolvedTheme="dark" latinDigits style={{ color: palette.accent, fontWeight: "700" }}>
                    {`${bundle.request.complianceType ?? "UCR"}: ${bundle.request.complianceNumber}`}
                  </AppText>
                ) : null}
              </View>
            </View>
          </View>

          {/* Linked Next Permitted Actions (strictly permission & state gated) */}
          {allowedActions ? (
            <View style={{ gap: 10 }}>
              <AppText
                variant="title"
                tone="primary"
                locale={locale}
                resolvedTheme={resolvedTheme}
                align={textAlign}
              >
                {ar ? "الإجراءات المسموح بها لهذا الطلب" : "Permitted Next Actions"}
              </AppText>
              <View style={[styles.actionsRow, { flexDirection: rowDirection }]}>
                {allowedActions.canPriceService ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      if (onOpenCreateQuote) {
                        onOpenCreateQuote(bundle)
                        return
                      }
                      setActionSheet({
                        kind: "pricing",
                        titleAr: `تسعير خدمات الطلب ${bundle.request.trackingNumber}`,
                        titleEn: `Price Services — ${bundle.request.trackingNumber}`,
                        bodyAr:
                          `تم ربط الطلب (${bundle.request.customer.companyName}) بشاشة إعداد عرض السعر والتسعير التدريجي في MOB-035.`,
                        bodyEn:
                          `Linked request for ${bundle.request.customer.companyName} to the Quotation & Pricing Builder in MOB-035.`,
                      })
                    }}
                    style={[
                      styles.actionBtn,
                      { backgroundColor: palette.accent, borderColor: palette.accent },
                    ]}
                  >
                    <AppIcon name="quotes" size={16} color="#ffffff" />
                    <AppText variant="bodyStrong" locale={locale} resolvedTheme="dark" style={{ color: "#ffffff" }}>
                      {ar ? "تسعير الخدمة" : "Price Services"}
                    </AppText>
                  </Pressable>
                ) : null}

                {allowedActions.canReviewDocuments ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      if (onOpenReviewDocuments) {
                        onOpenReviewDocuments()
                        return
                      }
                      setActionSheet({
                        kind: "documents",
                        titleAr: `مستندات الطلب ${bundle.request.trackingNumber}`,
                        titleEn: `Request Documents — ${bundle.request.trackingNumber}`,
                        bodyAr:
                          `مراجعة واعتماد مستندات شركة «${bundle.request.customer.companyName}» ومرفقات هذا الطلب في MOB-033.`,
                        bodyEn:
                          `Review and approve documents for ${bundle.request.customer.companyName} and this request in MOB-033.`,
                      })
                    }}
                    style={[
                      styles.actionBtn,
                      { backgroundColor: palette.card, borderColor: palette.borderStrong },
                    ]}
                  >
                    <AppIcon name="legal-documents" size={16} color={palette.accent} />
                    <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                      {ar ? "مراجعة المستندات" : "Review Docs"}
                    </AppText>
                  </Pressable>
                ) : null}

                {allowedActions.canUpdateExecutionStage && allowedActions.nextExecutableStage ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      const targetSvc = bundle.orderedTrackingServices.find(
                        (s) => s.id === allowedActions.nextExecutableStage?.serviceId,
                      )
                      const targetSt = targetSvc?.stages.find(
                        (st) => st.stageKey === allowedActions.nextExecutableStage?.stageKey,
                      )
                      if (targetSvc && targetSt) {
                        openMilestoneSheetForStage(targetSvc, targetSt)
                      }
                    }}
                    style={[
                      styles.actionBtn,
                      { backgroundColor: palette.positive, borderColor: palette.positive },
                    ]}
                  >
                    <AppIcon name="check-circle" size={16} color="#ffffff" />
                    <AppText variant="bodyStrong" locale={locale} resolvedTheme="dark" style={{ color: "#ffffff" }}>
                      {ar
                        ? `تحديث: ${allowedActions.nextExecutableStage.labelAr}`
                        : `Update: ${allowedActions.nextExecutableStage.labelEn}`}
                    </AppText>
                  </Pressable>
                ) : null}
              </View>
            </View>
          ) : null}

          {/* Linked Quote Summary (if present) */}
          {bundle.quote ? (
            <View
              style={[
                styles.infoCard,
                { backgroundColor: palette.card, borderColor: palette.border },
              ]}
            >
              <View style={[styles.infoTopRow, { flexDirection: rowDirection }]}>
                <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                  {ar ? "عرض السعر المرتبط" : "Linked Quotation"}
                </AppText>
                <AppText variant="mono" tone="accent" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                  {bundle.quote.quoteNumber}
                </AppText>
              </View>
              <View style={[styles.infoTopRow, { flexDirection: rowDirection }]}>
                <AppText variant="h2" tone="primary" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                  {formatCurrencyAmount(bundle.quote.totalAmount, bundle.quote.currency, locale)}
                </AppText>
                <StatusBadge
                  label={bundle.quote.status}
                  tone={bundle.quote.status === "accepted" ? "positive" : "info"}
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                />
              </View>
            </View>
          ) : null}

          {/* Ordered Multi-Service Execution Stack (Separate Per-Service Status + Locks) */}
          <View style={{ gap: 12 }}>
            <View style={{ alignItems: rtl ? "flex-end" : "flex-start", gap: 2 }}>
              <AppText variant="title" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                {ar ? "الخدمات بالترتيب التنفيذي" : "Ordered Execution Services"}
              </AppText>
              <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                {ar
                  ? "لكل خدمة حالتها ومراحلها المستقلة عن الحالة العامة للطلب."
                  : "Each service tracks its own status and locked dependencies separately from the overall request."}
              </AppText>
            </View>

            {bundle.orderedTrackingServices.map((svc) => {
              const svcMeta = getTeamServiceStatusMeta(svc.status, svc.executionLocked, locale)
              const waitingLabel = svc.waitingForService
                ? getTeamServiceLabel(svc.waitingForService, locale)
                : null

              return (
                <View
                  key={svc.id}
                  style={[
                    styles.serviceCard,
                    {
                      backgroundColor: palette.card,
                      borderColor: svc.executionLocked
                        ? palette.border
                        : svc.isCompleted
                          ? palette.positive
                          : palette.accent,
                      opacity: svc.executionLocked ? 0.88 : 1,
                    },
                  ]}
                >
                  {/* Service Card Header */}
                  <View style={[styles.serviceHeader, { flexDirection: rowDirection }]}>
                    <View style={[styles.serviceTitleGroup, { flexDirection: rowDirection }]}>
                      <View
                        style={[
                          styles.orderBadge,
                          {
                            backgroundColor: svc.executionLocked
                              ? palette.subtle
                              : svc.isCompleted
                                ? palette.positiveSoft
                                : palette.accentSoft,
                          },
                        ]}
                      >
                        {svc.executionLocked ? (
                          <AppIcon name="lock" size={14} color={palette.textTertiary} />
                        ) : (
                          <AppText
                            variant="caption"
                            tone={svc.isCompleted ? "positive" : "accent"}
                            locale="en"
                            resolvedTheme={resolvedTheme}
                            latinDigits
                            style={{ fontWeight: "700" }}
                          >
                            {`#${svc.executionOrder}`}
                          </AppText>
                        )}
                      </View>
                      <View style={{ flex: 1, alignItems: rtl ? "flex-end" : "flex-start" }}>
                        <AppText
                          variant="bodyStrong"
                          tone="primary"
                          locale={locale}
                          resolvedTheme={resolvedTheme}
                        >
                          {getTeamServiceLabel(svc.serviceKey, locale)}
                        </AppText>
                        <AppText
                          variant="caption"
                          tone="tertiary"
                          locale={locale}
                          resolvedTheme={resolvedTheme}
                        >
                          {ar
                            ? `ترتيب التنفيذ #${svc.executionOrder}`
                            : `Execution Step #${svc.executionOrder}`}
                        </AppText>
                      </View>
                    </View>

                    <StatusBadge
                      label={svcMeta.label}
                      tone={svcMeta.tone}
                      locale={locale}
                      resolvedTheme={resolvedTheme}
                    />
                  </View>

                  {/* Locked Service Notice Banner */}
                  {svc.executionLocked ? (
                    <View
                      style={[
                        styles.lockedBanner,
                        {
                          flexDirection: rowDirection,
                          backgroundColor: palette.surface,
                          borderColor: palette.border,
                        },
                      ]}
                    >
                      <AppIcon name="lock" size={15} color={palette.warning} />
                      <AppText
                        variant="caption"
                        tone="secondary"
                        locale={locale}
                        resolvedTheme={resolvedTheme}
                        align={textAlign}
                        style={{ flex: 1 }}
                      >
                        {ar
                          ? `خدمة مقفلة — تُفتح تلقائيًا بعد اكتمال «${waitingLabel ?? "الخدمة السابقة"}».`
                          : `Locked service — unlocks automatically once "${waitingLabel ?? "the preceding service"}" is completed.`}
                      </AppText>
                    </View>
                  ) : null}

                  {/* Service Stages */}
                  {svc.stages.length > 0 ? (
                    <View style={{ gap: 8 }}>
                      {svc.stages.map((st, stIdx) => {
                        const isDone = st.status === "completed"
                        const isCurrent = !isDone && stIdx === svc.currentStageIndex
                        const stageGuard = validateDirectStageExecutionGuard({
                          bundle,
                          capabilities,
                          serviceId: svc.id,
                          stageKey: st.stageKey,
                          nextStatus: "completed",
                        })
                        const isBusy = busyStageKey === `${svc.id}:${st.stageKey}`

                        return (
                          <View
                            key={st.stageKey}
                            style={[
                              styles.stageRow,
                              {
                                flexDirection: rowDirection,
                                backgroundColor: isCurrent
                                  ? palette.accentSoft
                                  : palette.surface,
                                borderColor: isCurrent ? palette.accent : palette.border,
                              },
                            ]}
                          >
                            <View
                              style={[
                                styles.stageDot,
                                {
                                  backgroundColor: isDone
                                    ? palette.positive
                                    : isCurrent
                                      ? palette.accent
                                      : palette.muted,
                                },
                              ]}
                            />
                            <View style={{ flex: 1, gap: 2 }}>
                              <AppText
                                variant="body"
                                tone={svc.executionLocked ? "tertiary" : "primary"}
                                locale={locale}
                                resolvedTheme={resolvedTheme}
                                align={textAlign}
                                style={{ fontWeight: isCurrent || isDone ? "600" : "400" }}
                              >
                                {ar ? st.labelAr : st.labelEn}
                              </AppText>
                              {st.customerNote || st.staffNote ? (
                                <AppText
                                  variant="caption"
                                  tone="secondary"
                                  locale={locale}
                                  resolvedTheme={resolvedTheme}
                                  align={textAlign}
                                >
                                  {st.customerNote ?? st.staffNote}
                                </AppText>
                              ) : null}
                              {st.internalNote ? (
                                <View style={[styles.internalNoteRow, { flexDirection: rowDirection }]}>
                                  <AppIcon name="lock" size={11} color={palette.textTertiary} />
                                  <AppText
                                    variant="caption"
                                    tone="tertiary"
                                    locale={locale}
                                    resolvedTheme={resolvedTheme}
                                    align={textAlign}
                                    style={{ flex: 1, fontStyle: "italic" }}
                                  >
                                    {ar ? `داخلي: ${st.internalNote}` : `Internal: ${st.internalNote}`}
                                  </AppText>
                                </View>
                              ) : null}
                            </View>

                            {isDone ? (
                              capabilities.role === "super_admin" && !svc.executionLocked ? (
                                <Pressable
                                  accessibilityRole="button"
                                  onPress={() => openMilestoneSheetForStage(svc, st)}
                                >
                                  <AppIcon name="check-circle" size={18} color={palette.positive} />
                                </Pressable>
                              ) : (
                                <AppIcon name="check-circle" size={18} color={palette.positive} />
                              )
                            ) : stageGuard.allowed ? (
                              <Pressable
                                accessibilityRole="button"
                                disabled={isBusy}
                                onPress={() => openMilestoneSheetForStage(svc, st)}
                                style={[
                                  styles.stageActionBtn,
                                  { backgroundColor: palette.accent },
                                ]}
                              >
                                <AppText
                                  variant="caption"
                                  locale={locale}
                                  resolvedTheme="dark"
                                  style={{ color: "#ffffff", fontWeight: "700" }}
                                >
                                  {isBusy
                                    ? ar
                                      ? "جارٍ..."
                                      : "Saving..."
                                    : ar
                                      ? "تحديث"
                                      : "Update"}
                                </AppText>
                              </Pressable>
                            ) : (
                              <Pressable
                                accessibilityRole="button"
                                accessibilityLabel={ar ? "مرحلة مقفلة" : "Locked stage"}
                                onPress={() => void handleAttemptStageUpdate(svc, st, "completed")}
                                style={[
                                  styles.stageLockedChip,
                                  { borderColor: palette.borderStrong },
                                ]}
                              >
                                <AppIcon name="lock" size={12} color={palette.textTertiary} />
                              </Pressable>
                            )}
                          </View>
                        )
                      })}
                    </View>
                  ) : (
                    <AppText
                      variant="caption"
                      tone="tertiary"
                      locale={locale}
                      resolvedTheme={resolvedTheme}
                      align={textAlign}
                    >
                      {ar
                        ? "تبدأ مراحل التنفيذ التفصيلية لهذه الخدمة بعد اعتماد عرض السعر وبدء التنفيذ."
                        : "Detailed execution stages activate once the quotation is accepted and processing starts."}
                    </AppText>
                  )}
                </View>
              )
            })}
          </View>

          {/* Timeline History */}
          {bundle.timeline.length > 0 ? (
            <View style={{ gap: 8 }}>
              <AppText
                variant="title"
                tone="primary"
                locale={locale}
                resolvedTheme={resolvedTheme}
                align={textAlign}
              >
                {ar ? "السجل الزمني للطلب" : "Request Timeline"}
              </AppText>
              <View
                style={[
                  styles.infoCard,
                  { backgroundColor: palette.card, borderColor: palette.border, gap: 12 },
                ]}
              >
                {bundle.timeline.slice(0, 6).map((ev, idx) => (
                  <View
                    key={`${ev.createdAt}_${idx}`}
                    style={[
                      styles.timelineRow,
                      {
                        flexDirection: rowDirection,
                        borderTopWidth: idx === 0 ? 0 : 1,
                        borderTopColor: palette.border,
                        paddingTop: idx === 0 ? 0 : 10,
                      },
                    ]}
                  >
                    <View style={[styles.timelineDot, { backgroundColor: palette.accent }]} />
                    <View style={{ flex: 1, gap: 2 }}>
                      <AppText
                        variant="bodyStrong"
                        tone="primary"
                        locale={locale}
                        resolvedTheme={resolvedTheme}
                        align={textAlign}
                      >
                        {ev.title}
                      </AppText>
                      {ev.comment ? (
                        <AppText
                          variant="caption"
                          tone="secondary"
                          locale={locale}
                          resolvedTheme={resolvedTheme}
                          align={textAlign}
                        >
                          {ev.comment}
                        </AppText>
                      ) : null}
                    </View>
                    <AppText
                      variant="caption"
                      tone="tertiary"
                      locale="en"
                      resolvedTheme={resolvedTheme}
                      latinDigits
                    >
                      {formatDateDMY(ev.createdAt)}
                    </AppText>
                  </View>
                ))}
              </View>
            </View>
          ) : null}
        </ScrollView>
      )}

      <UpdateMilestoneSheet
        visible={milestoneTarget !== null}
        bundle={bundle}
        service={activeMilestoneService}
        stage={activeMilestoneStage}
        capabilities={capabilities}
        currentStaffUserId={currentStaffUserId}
        previewSim={previewMilestoneSim}
        locale={locale}
        resolvedTheme={resolvedTheme}
        onClose={() => setMilestoneTarget(null)}
        onSubmitToServer={handleSubmitMilestoneDraft}
        onReloadLatest={async () => {
          if (Platform.OS === "web") {
            setBundle((prev) =>
              prev
                ? {
                    ...prev,
                    orderedTrackingServices: prev.orderedTrackingServices.map((s) =>
                      milestoneTarget && s.id === milestoneTarget.serviceId
                        ? { ...s, revision: s.revision + 1 }
                        : s,
                    ),
                  }
                : prev,
            )
            return
          }
          await loadDetailAndTracking({ isRefresh: true })
        }}
        onMilestoneSavedOnce={(info) => {
          setGuardBanner({
            tone: "positive",
            title: ar ? "تم حفظ المرحلة وإبلاغ العميل" : "Milestone Saved & Client Notified",
            message: ar
              ? `تم تثبيت التحديث ومزامنة التتبع${info.internalNote ? " (مع حفظ الملاحظة الداخلية للفريق فقط)" : ""}.`
              : `Milestone synced and one notification sent to client${info.internalNote ? " (internal note kept staff-only)" : ""}.`,
          })
          if (bundle) {
            onRequestStatusUpdated?.({
              id: bundle.request.id,
              status: bundle.request.status,
              updatedAt: new Date().toISOString(),
            })
          }
        }}
      />

      <BottomSheet
        visible={actionSheet !== null}
        title={actionSheet ? (ar ? actionSheet.titleAr : actionSheet.titleEn) : ""}
        onClose={() => setActionSheet(null)}
        locale={locale}
        resolvedTheme={resolvedTheme}
      >
        {actionSheet ? (
          <View style={{ gap: 14 }}>
            <AppText
              variant="body"
              tone="secondary"
              locale={locale}
              resolvedTheme={resolvedTheme}
              align={textAlign}
            >
              {ar ? actionSheet.bodyAr : actionSheet.bodyEn}
            </AppText>
            <Pressable
              accessibilityRole="button"
              onPress={() => setActionSheet(null)}
              style={[styles.modalBtn, { backgroundColor: palette.accent }]}
            >
              <AppText variant="bodyStrong" locale={locale} resolvedTheme="dark" style={{ color: "#ffffff" }}>
                {ar ? "حسناً" : "Got it"}
              </AppText>
            </Pressable>
          </View>
        ) : null}
      </BottomSheet>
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
  stateWrap: {
    flex: 1,
    justifyContent: "center",
    padding: LAYOUT.screenPadding,
  },
  scrollContent: {
    padding: LAYOUT.screenPadding,
    gap: 16,
    paddingBottom: 32,
  },
  heroCard: {
    borderRadius: RADIUS.xl,
    padding: 18,
    gap: 12,
  },
  heroTopRow: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  customerStrip: {
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: "rgba(242,238,230,0.12)",
    gap: 6,
  },
  customerHeaderRow: {
    alignItems: "center",
    gap: 8,
  },
  heroMetaRow: {
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 8,
  },
  actionsRow: {
    flexWrap: "wrap",
    gap: 10,
  },
  actionBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  infoCard: {
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    padding: 14,
    gap: 8,
  },
  infoTopRow: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  serviceCard: {
    borderRadius: RADIUS.lg,
    borderWidth: 1.25,
    padding: 14,
    gap: 12,
  },
  serviceHeader: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  serviceTitleGroup: {
    flex: 1,
    alignItems: "center",
    gap: 10,
  },
  orderBadge: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  lockedBanner: {
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: RADIUS.md,
    borderWidth: 1,
  },
  stageRow: {
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderRadius: RADIUS.md,
    borderWidth: 1,
  },
  stageDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  stageActionBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
  },
  stageLockedChip: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  internalNoteRow: {
    alignItems: "center",
    gap: 4,
    marginTop: 2,
  },
  timelineRow: {
    alignItems: "center",
    gap: 10,
  },
  timelineDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  modalBtn: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 12,
    borderRadius: RADIUS.pill,
  },
})
