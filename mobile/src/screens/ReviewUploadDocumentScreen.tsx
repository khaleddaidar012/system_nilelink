/**
 * MOB-025 — Document Review, Validation, Multipart Upload & Resumable Queue Screen
 * (Matched to Official Figma `Review & upload` `4:64207`, `4:64303`, `4:64399`, `4:64495`).
 *
 * Guarantees:
 * - Displays file preview, formatted size, editable title, category selector,
 *   target scope (`Account` vs exact `Request` — `entityId` strictly for request docs ONLY),
 *   upload progress bar, and immediate Cancel button.
 * - Pre-validates file format (`PDF/JPEG/PNG/WebP`), non-empty size (`> 0`), max `10 MiB`,
 *   and company account quota BEFORE transmitting bytes (server independently re-validates).
 * - NEVER shows success before explicit server acknowledgement (`200/201` with `documents[]`).
 * - Uses `DocumentUploadCoordinator` + `ResumableUploadQueue` with a FIXED `Idempotency-Key`
 *   so network drops & reconnect resumes NEVER duplicate the document!
 * - Links cleanly back to **Account Setup Checklist** (`account_onboarding`) when uploading
 *   mandatory account activation documents.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native"
import Svg, { Line, Rect } from "react-native-svg"
import { FigmaBackHeader, GuestHeader } from "../components/navigation/GuestHeader"
import { FigmaActionButton, StickyActionBar } from "../components/navigation/StickyActionBar"
import { StateBanner, StatusBadge } from "../components/ui"
import { AppIcon } from "../components/ui/AppIcon"
import { AppText } from "../components/ui/AppText"
import {
  formatFileSizeLabel,
  getDocumentCategoryLabel,
  parsePortalDocumentsResponse,
  type DocumentScopeKind,
  type DocumentsQuotaInfo,
  type DocumentUploadContext,
} from "../portal/documentsCore"
import {
  canDisplayUploadSuccess,
  createIsolatedWebPreviewRequests,
  deriveDefaultTitleFromCandidate,
  DocumentUploadCoordinator,
  getCategoriesForScope,
  MAX_UPLOAD_DOCUMENT_BYTES,
  validateDocumentUploadDraft,
  type DocumentUploadDraft,
  type ServerAcknowledgedDocument,
  type ServerUploadReceipt,
  type TargetRequestOption,
  type UploadLifecycleStatus,
} from "../portal/documentUploadCore"
import type { ScannedDocumentCandidate } from "../scanner/documentScannerCore"
import {
  pickAlternativeDocumentFile,
  revokeTemporaryLocalUri,
} from "../scanner/cameraRuntime"
import {
  InMemoryKeyValueStore,
  ResumableUploadQueue,
} from "../offline/offlineEngineCore"
import { mobileUploadQueue } from "../offline/offlineStorage"
import { useConnectivityRefresh } from "../offline/useConnectivityRefresh"
import { isRtlLocale, type AppLocale } from "../i18n/translations"
import type { NileLinkMobileApiClient } from "../services/apiClient"
import {
  getPalette,
  LAYOUT,
  RADIUS,
  type ResolvedTheme,
  type ThemeMode,
} from "../theme/tokens"

export type ReviewUploadPreviewSim =
  | "normal"
  | "request_doc"
  | "offline_queue"
  | "oversized"
  | "setup_checklist"

export interface ReviewUploadDocumentScreenProps {
  apiClient: NileLinkMobileApiClient
  accountScopeUserId?: string | null
  candidate: ScannedDocumentCandidate
  uploadContext: DocumentUploadContext | null
  returnOrigin?: "portal_documents" | "account_onboarding" | "portal_request_detail"
  previewSim?: ReviewUploadPreviewSim
  locale: AppLocale
  themeMode: ThemeMode
  resolvedTheme: ResolvedTheme
  onChangeLocale: (locale: AppLocale) => void
  onChangeThemeMode: (mode: ThemeMode) => void
  onBackToScanner: () => void
  onCancelAndDiscard: () => void
  onUploadConfirmed: (params: {
    documents: ServerAcknowledgedDocument[]
    scope: DocumentScopeKind
    entityId: string | null
    returnOrigin: "portal_documents" | "account_onboarding" | "portal_request_detail"
  }) => void
  onOpenLinkedRequest?: (requestId: string) => void
  onSessionExpired?: () => void
}

function getMimeShortBadge(mimeType: string): string {
  const m = mimeType.toLowerCase()
  if (m === "application/pdf") return "PDF"
  if (m === "image/jpeg") return "JPEG"
  if (m === "image/png") return "PNG"
  if (m === "image/webp") return "WEBP"
  return mimeType.toUpperCase().slice(0, 12)
}

export function ReviewUploadDocumentScreen({
  apiClient,
  accountScopeUserId = null,
  candidate: initialCandidate,
  uploadContext,
  returnOrigin = "portal_documents",
  previewSim = "normal",
  locale,
  themeMode,
  resolvedTheme,
  onChangeLocale,
  onChangeThemeMode,
  onBackToScanner,
  onCancelAndDiscard,
  onUploadConfirmed,
  onOpenLinkedRequest,
  onSessionExpired,
}: ReviewUploadDocumentScreenProps) {
  const palette = getPalette(resolvedTheme)
  const heroBg = resolvedTheme === "dark" ? "#1e1c1a" : "#161616"
  const heroText = "#f2eee6"
  const heroMuted = "#b8b0a4"
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"
  const textAlign = rtl ? "right" : "left"
  const ar = locale === "ar"

  const isOnboardingLocked =
    returnOrigin === "account_onboarding" || previewSim === "setup_checklist"

  const [candidate, setCandidate] = useState<ScannedDocumentCandidate>(initialCandidate)
  const [scope, setScope] = useState<DocumentScopeKind>(() =>
    isOnboardingLocked ? "account" : (uploadContext?.scope ?? "account"),
  )
  const [selectedRequestId, setSelectedRequestId] = useState<string | null>(() =>
    uploadContext?.scope === "request" ? uploadContext.entityId : null,
  )
  const [category, setCategory] = useState<string>(() =>
    uploadContext?.category || (uploadContext?.scope === "request" ? "bill_of_lading" : "commercial_register"),
  )
  const [title, setTitle] = useState<string>(() =>
    deriveDefaultTitleFromCandidate(initialCandidate, uploadContext, locale),
  )

  const [quota, setQuota] = useState<DocumentsQuotaInfo>({
    used: 4,
    max: 20,
    remaining: 16,
    isFull: false,
  })
  const [availableRequests, setAvailableRequests] = useState<TargetRequestOption[]>(() =>
    Platform.OS === "web" ? createIsolatedWebPreviewRequests(locale) : [],
  )

  const [uploadStatus, setUploadStatus] = useState<UploadLifecycleStatus>("idle")
  const [progressPercent, setProgressPercent] = useState(0)
  const [activeAttemptId, setActiveAttemptId] = useState<string | null>(null)
  const [activeIdemKey, setActiveIdemKey] = useState<string | null>(null)
  const [receipt, setReceipt] = useState<ServerUploadReceipt | null>(null)
  const [serverError, setServerError] = useState<string | null>(null)
  const [statusNotice, setStatusNotice] = useState<string | null>(null)
  const [filePickerError, setFilePickerError] = useState<string | null>(null)

  // Web preview offline-queue simulation: 1st upload drops network, resume succeeds with SAME Idempotency-Key!
  const previewDropOnceRef = useRef(previewSim === "offline_queue")
  const previewQueueRef = useRef(
    new ResumableUploadQueue({ store: new InMemoryKeyValueStore() }),
  )

  const effectiveUserId =
    accountScopeUserId ?? apiClient.scopeGuard.getScope()?.userId ?? "preview_customer_user"

  const coordinator = useMemo(() => {
    if (Platform.OS === "web") {
      return new DocumentUploadCoordinator({
        queue: previewQueueRef.current,
        removeTempFile: (uri) => revokeTemporaryLocalUri(uri),
        uploader: async ({ files, entityId, idempotencyKey, signal }) => {
          await new Promise<void>((resolve, reject) => {
            const timer = setTimeout(() => resolve(), 480)
            signal?.addEventListener("abort", () => {
              clearTimeout(timer)
              const err = new Error("Aborted")
              err.name = "AbortError"
              reject(err)
            })
          })

          if (previewDropOnceRef.current) {
            previewDropOnceRef.current = false
            throw new Error("Network connection dropped mid-upload")
          }

          const first = files[0]!
          const isReplay = previewSim === "offline_queue"
          return {
            success: true as const,
            replayed: isReplay,
            message: isReplay
              ? "Document resumed cleanly with fixed idempotency key (zero duplicates)."
              : "1 document uploaded successfully and submitted for review.",
            documents: [
              {
                id: `doc_ack_${idempotencyKey.slice(-8)}`,
                title: first.title,
                category: first.category,
                fileName: first.name,
                fileSize: first.sizeBytes,
                mimeType: first.mimeType,
                status: "pending_review",
                entityType: entityId ? "CustomerRequest" : "Customer",
                entityId: entityId ?? "cust_prev_a",
              },
            ],
          }
        },
      })
    }

    return new DocumentUploadCoordinator({
      queue: mobileUploadQueue,
      removeTempFile: (uri) => revokeTemporaryLocalUri(uri),
      uploader: (params) => apiClient.uploadPortalDocuments(params),
    })
  }, [apiClient, previewSim])

  // Load real quota & active company requests on native builds
  useEffect(() => {
    if (Platform.OS === "web") {
      setAvailableRequests(createIsolatedWebPreviewRequests(locale))
      return
    }
    let mounted = true
    void (async () => {
      try {
        const [docsRaw, reqsRaw] = await Promise.all([
          apiClient.listPortalDocuments({ scope: "all", limit: 100 }).catch(() => null),
          apiClient.listPortalRequests({ limit: 25 }).catch(() => null),
        ])
        if (!mounted) return
        if (docsRaw) {
          const parsed = parsePortalDocumentsResponse(docsRaw, Date.now())
          setQuota(parsed.quota)
        }
        if (reqsRaw && Array.isArray(reqsRaw.requests)) {
          const mapped: TargetRequestOption[] = reqsRaw.requests
            .map((r) => ({
              id: String(r._id ?? r.id ?? ""),
              trackingNumber: String(r.trackingNumber ?? r._id ?? ""),
              subject: String(r.subject ?? ""),
            }))
            .filter((r) => Boolean(r.id))
          setAvailableRequests(mapped)
          if (scope === "request" && !selectedRequestId && mapped.length > 0) {
            setSelectedRequestId(mapped[0]!.id)
          }
        }
      } catch {
        // Keep safe defaults; server re-validates on upload
      }
    })()
    return () => {
      mounted = false
    }
  }, [apiClient, locale, scope, selectedRequestId])

  // Keep selected category aligned when toggling Account vs Request scope
  const categories = useMemo(() => getCategoriesForScope(scope), [scope])
  const handleSelectScope = (nextScope: DocumentScopeKind) => {
    if (isOnboardingLocked || uploadStatus === "uploading") return
    setScope(nextScope)
    setServerError(null)
    const nextCats = getCategoriesForScope(nextScope)
    if (!nextCats.some((c) => c.key === category)) {
      setCategory(nextCats[0]!.key)
    }
    if (nextScope === "request" && !selectedRequestId && availableRequests.length > 0) {
      setSelectedRequestId(availableRequests[0]!.id)
    }
  }

  const selectedRequestMeta = useMemo(() => {
    if (scope !== "request") return null
    const found = availableRequests.find((r) => r.id === selectedRequestId)
    if (found) return found
    if (selectedRequestId) {
      return {
        id: selectedRequestId,
        trackingNumber: uploadContext?.requestTrackingNumber ?? selectedRequestId,
        subject: "",
      }
    }
    return null
  }, [availableRequests, scope, selectedRequestId, uploadContext?.requestTrackingNumber])

  const draft: DocumentUploadDraft = useMemo(
    () => ({
      userId: effectiveUserId,
      tempUri: candidate.tempUri,
      fileName: candidate.fileName,
      mimeType: candidate.mimeType,
      sizeBytes: candidate.sizeBytes,
      title,
      category,
      scope,
      // Strictly null when scope === "account" so entityId is NEVER sent for account docs!
      entityId: scope === "request" ? selectedRequestId : null,
      requestTrackingNumber: selectedRequestMeta?.trackingNumber ?? null,
      source: candidate.source,
    }),
    [
      candidate.fileName,
      candidate.mimeType,
      candidate.sizeBytes,
      candidate.source,
      candidate.tempUri,
      category,
      effectiveUserId,
      scope,
      selectedRequestId,
      selectedRequestMeta?.trackingNumber,
      title,
    ],
  )

  const validationIssues = useMemo(
    () => validateDocumentUploadDraft(draft, quota),
    [draft, quota],
  )

  const isConfirmed = canDisplayUploadSuccess(uploadStatus, receipt)

  const handleStartUpload = useCallback(async () => {
    setServerError(null)
    setStatusNotice(null)
    if (validationIssues.length > 0) {
      return
    }

    setUploadStatus("uploading")
    setProgressPercent(12)

    const outcome = await coordinator.submitDraft({
      draft,
      quota,
      onProgress: (pct) => {
        // Never display 100% until server confirmation resolves below!
        setProgressPercent(Math.min(92, pct))
      },
    })

    setActiveAttemptId(outcome.attemptId)
    setActiveIdemKey(outcome.idempotencyKey)

    if (outcome.status === "server_confirmed" && outcome.receipt && outcome.serverAcknowledged) {
      setProgressPercent(100)
      setReceipt(outcome.receipt)
      setUploadStatus("server_confirmed")
      return
    }

    if (outcome.status === "queued_offline") {
      setProgressPercent(0)
      setUploadStatus("queued_offline")
      setStatusNotice(
        ar
          ? "انقطع الاتصال أثناء الرفع — تم حفظ الملف بأمان في طابور الاستئناف برقم محاولة ثابت وسيُستأنف تلقائيًا دون تكرار فور عودة الشبكة."
          : "Network interrupted — file saved safely in the resumable queue with a fixed idempotency key and will resume automatically without duplication.",
      )
      return
    }

    if (outcome.status === "cancelled") {
      setProgressPercent(0)
      setUploadStatus("cancelled")
      setStatusNotice(
        ar
          ? "تم إلغاء الرفع وحذف الملف المؤقت."
          : "Upload cancelled and temporary local file removed.",
      )
      return
    }

    setProgressPercent(0)
    setUploadStatus("failed")
    if (outcome.httpStatus === 401) {
      onSessionExpired?.()
    }
    setServerError(
      outcome.httpStatus === 403
        ? ar
            ? "تعذر ربط المستند بهذا الطلب (طلب غير تابع لشركتك)."
            : "Cannot attach document to this request (unauthorized request entity)."
        : outcome.errorMessage ??
            (ar
              ? "تعذر إكمال الرفع حاليًا. لم يتم حفظ الملف على الخادم — راجع البيانات وحاول مجددًا."
              : "Upload could not be completed. File was NOT saved on the server — review details and retry."),
    )
  }, [ar, coordinator, draft, onSessionExpired, quota, validationIssues.length])

  const handleResumeQueuedUpload = useCallback(async () => {
    if (uploadStatus !== "queued_offline") return
    setServerError(null)
    setStatusNotice(null)
    setUploadStatus("uploading")
    setProgressPercent(40)

    const resumed = await coordinator.resumeAccountQueue(effectiveUserId)
    const matchedReceipt =
      resumed.receipts.find((r) => !activeAttemptId || r.attemptId === activeAttemptId) ??
      resumed.receipts[0] ??
      null

    if (matchedReceipt && matchedReceipt.acknowledgedByServer && matchedReceipt.documents.length > 0) {
      setProgressPercent(100)
      setReceipt(matchedReceipt)
      setUploadStatus("server_confirmed")
      return
    }

    setProgressPercent(0)
    setUploadStatus("queued_offline")
    setServerError(
      ar
        ? "الشبكة لا تزال غير متاحة — ما زال الملف محفوظًا في الطابور بدون تكرار."
        : "Still offline — file remains safely queued without duplication.",
    )
  }, [activeAttemptId, ar, coordinator, effectiveUserId, uploadStatus])

  // Auto-resume queued upload when real connectivity returns on native builds
  useConnectivityRefresh({
    onReconnectOrForeground: async () => {
      if (uploadStatus === "queued_offline" && Platform.OS !== "web") {
        await handleResumeQueuedUpload()
      }
    },
  })

  const handleCancelActiveOrQueued = async () => {
    await coordinator.cancelUpload(effectiveUserId, activeAttemptId, candidate.tempUri)
    setProgressPercent(0)
    setActiveAttemptId(null)
    setActiveIdemKey(null)
    setReceipt(null)
    setUploadStatus("cancelled")
    onCancelAndDiscard()
  }

  const handlePickDifferentFile = async () => {
    setFilePickerError(null)
    setServerError(null)
    const picked = await pickAlternativeDocumentFile()
    if (picked.status === "cancelled") return
    if (picked.status === "invalid") {
      setFilePickerError(
        picked.reason === "empty"
          ? ar
              ? "الملف المختار فارغ (0 بايت)."
              : "Selected file is empty (0 bytes)."
          : picked.reason === "too_large"
            ? ar
                ? "حجم الملف أكبر من 10 ميجابايت."
                : "File exceeds the 10 MiB limit."
            : ar
                ? "صيغة غير مدعومة (PDF أو JPEG أو PNG أو WebP فقط)."
                : "Unsupported format (PDF, JPEG, PNG, or WebP only).",
      )
      return
    }

    revokeTemporaryLocalUri(candidate.tempUri)
    setCandidate({
      ...candidate,
      captureId: `picked_${Date.now()}`,
      tempUri: picked.file.tempUri,
      fileName: picked.file.fileName,
      mimeType: picked.file.mimeType,
      sizeBytes: picked.file.sizeBytes,
      source: "file_picker",
      uploadStarted: false,
    })
    setUploadStatus("idle")
    setReceipt(null)
    setProgressPercent(0)
  }

  // ── CONFIRMED STATE (Strictly rendered ONLY AFTER server 200/201 acknowledgement!) ──
  if (isConfirmed && receipt) {
    const ackDoc = receipt.documents[0]!
    return (
      <View style={[styles.root, { backgroundColor: palette.canvas }]}>
        <GuestHeader
          variant="title"
          title={ar ? "تم إرسال المستند للمراجعة" : "Submitted for review"}
          locale={locale}
          themeMode={themeMode}
          resolvedTheme={resolvedTheme}
          onChangeLocale={onChangeLocale}
          onChangeThemeMode={onChangeThemeMode}
        />

        <ScrollView
          style={styles.root}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.confirmedHero}>
            <View style={[styles.confirmedCircle, { backgroundColor: palette.positiveSoft }]}>
              <AppIcon name="check-circle" size={48} color={palette.positive} strokeWidth={1.75} />
            </View>
            <AppText
              variant="h1"
              tone="primary"
              locale={locale}
              resolvedTheme={resolvedTheme}
              align="center"
            >
              {ar ? "استلم الخادم المستند بنجاح" : "Document received by server"}
            </AppText>
            <AppText
              variant="body"
              tone="secondary"
              locale={locale}
              resolvedTheme={resolvedTheme}
              align="center"
            >
              {ar
                ? "ظهر المستند الآن بحالة «قيد المراجعة» لدى فريق نايل لينك، وسنرسل لك إشعارًا فور اعتماد المراجعة."
                : "Your file is now in Pending Review with the NileLink compliance team. We will notify you once reviewed."}
            </AppText>
          </View>

          {receipt.replayed ? (
            <StateBanner
              tone="info"
              title={ar ? "تم الاستئناف دون تكرار" : "Resumed without duplication"}
              message={
                ar
                  ? "تعرّف الخادم على نفس مفتاح المحاولة (Idempotency-Key) وحفظ وثيقة واحدة فقط دون أي تكرار."
                  : "Server matched the fixed Idempotency-Key and ensured exactly one document record exists."
              }
              locale={locale}
              resolvedTheme={resolvedTheme}
            />
          ) : null}

          <View
            style={[
              styles.card,
              { backgroundColor: palette.card, borderColor: palette.border },
            ]}
          >
            <View style={[styles.rowBetween, { flexDirection: rowDirection }]}>
              <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                {ackDoc.title}
              </AppText>
              <StatusBadge
                label={ar ? "قيد المراجعة" : "Pending review"}
                tone="info"
                locale={locale}
                resolvedTheme={resolvedTheme}
              />
            </View>

            <View style={[styles.metaRow, { flexDirection: rowDirection }]}>
              <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                {ar ? "الملف" : "File"}
              </AppText>
              <AppText variant="caption" tone="primary" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                {ackDoc.fileName} · {formatFileSizeLabel(ackDoc.fileSize)}
              </AppText>
            </View>

            <View style={[styles.metaRow, { flexDirection: rowDirection }]}>
              <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                {ar ? "الفئة" : "Category"}
              </AppText>
              <AppText variant="caption" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                {getDocumentCategoryLabel(ackDoc.category, locale)}
              </AppText>
            </View>

            <View style={[styles.metaRow, { flexDirection: rowDirection }]}>
              <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                {ar ? "النطاق" : "Target scope"}
              </AppText>
              <AppText variant="caption" tone="accent" locale={locale} resolvedTheme={resolvedTheme} latinDigits>
                {scope === "request" && selectedRequestMeta
                  ? ar
                    ? `طلب ${selectedRequestMeta.trackingNumber}`
                    : `Request ${selectedRequestMeta.trackingNumber}`
                  : isOnboardingLocked
                    ? ar
                      ? "قائمة تفعيل الحساب"
                      : "Account Setup Checklist"
                    : ar
                      ? "وثيقة حساب الشركة"
                      : "Company Account"}
              </AppText>
            </View>

            <View style={[styles.metaRow, { flexDirection: rowDirection }]}>
              <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                {ar ? "معرّف الإقرار" : "Server Document ID"}
              </AppText>
              <AppText variant="mono" tone="tertiary" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                {ackDoc.id}
              </AppText>
            </View>
          </View>
        </ScrollView>

        <StickyActionBar resolvedTheme={resolvedTheme}>
          <FigmaActionButton
            label={
              isOnboardingLocked
                ? ar
                  ? "العودة إلى قائمة إعداد الحساب"
                  : "Back to Account Setup Checklist"
                : scope === "request"
                  ? ar
                    ? "عرض مستندات الطلبات"
                    : "View Request Documents"
                  : ar
                    ? "متابعة في مستنداتي"
                    : "View in Documents"
            }
            variant="primary"
            icon={rtl ? "arrow-left" : "arrow-right"}
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={() =>
              onUploadConfirmed({
                documents: receipt.documents,
                scope,
                entityId: scope === "request" ? selectedRequestId : null,
                returnOrigin: isOnboardingLocked ? "account_onboarding" : returnOrigin,
              })
            }
          />
          {scope === "request" && selectedRequestId && onOpenLinkedRequest ? (
            <FigmaActionButton
              label={
                ar
                  ? `فتح الطلب ${selectedRequestMeta?.trackingNumber ?? ""}`.trim()
                  : `Open Request ${selectedRequestMeta?.trackingNumber ?? ""}`.trim()
              }
              variant="secondary"
              locale={locale}
              resolvedTheme={resolvedTheme}
              onPress={() => onOpenLinkedRequest(selectedRequestId)}
            />
          ) : null}
        </StickyActionBar>
      </View>
    )
  }

  // ── MAIN REVIEW & UPLOAD VIEW (Figma `Review & upload` 4:64207..64495) ──
  const primaryIssue = validationIssues[0] ?? null

  return (
    <View style={[styles.root, { backgroundColor: palette.canvas }]}>
      <FigmaBackHeader
        title={ar ? "مراجعة ورفع المستند" : "Review & upload"}
        locale={locale}
        resolvedTheme={resolvedTheme}
        onBackPress={onBackToScanner}
        trailingIcon={resolvedTheme === "dark" ? "sun" : "moon"}
        trailingLabel={resolvedTheme === "dark" ? "Light theme" : "Dark theme"}
        onTrailingPress={() => onChangeThemeMode(resolvedTheme === "dark" ? "light" : "dark")}
      />
      <View
        style={[
          styles.subToolbar,
          { flexDirection: rowDirection, borderBottomColor: palette.border },
        ]}
      >
        <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} style={styles.flexOne}>
          {isOnboardingLocked
            ? ar
              ? "مرتبط بقائمة إعداد الحساب"
              : "Linked to Account Setup Checklist"
            : ar
              ? "تحقق من الملف والفئة والنطاق قبل الإرسال"
              : "Verify file, category & scope before uploading"}
        </AppText>
        <Pressable
          accessibilityRole="button"
          onPress={() => onChangeLocale(ar ? "en" : "ar")}
          style={[
            styles.langPill,
            { backgroundColor: palette.card, borderColor: palette.borderStrong },
          ]}
        >
          <AppText variant="caption" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
            {ar ? "EN" : "ع"}
          </AppText>
        </Pressable>
      </View>

      <ScrollView
        style={styles.root}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {/* Dark Obsidian Document Preview Hero Card */}
        <View style={[styles.previewHeroCard, { backgroundColor: heroBg }]}>
          <View style={[styles.previewRow, { flexDirection: rowDirection }]}>
            {/* Crisp Page Preview Miniature */}
            <View style={styles.docThumb}>
              <Svg width={56} height={72} viewBox="0 0 56 72">
                <Rect x={2} y={2} width={52} height={68} rx={6} fill="#f7f4ee" />
                <Rect x={9} y={10} width={22} height={5} rx={2} fill="#df7b4f" />
                <Line x1={9} y1={23} x2={46} y2={23} stroke="#cfc9be" strokeWidth={2.2} />
                <Line x1={9} y1={31} x2={42} y2={31} stroke="#d8d2c7" strokeWidth={2} />
                <Line x1={9} y1={39} x2={44} y2={39} stroke="#d8d2c7" strokeWidth={2} />
                <Line x1={9} y1={47} x2={36} y2={47} stroke="#d8d2c7" strokeWidth={2} />
                <Rect x={33} y={53} width={14} height={10} rx={3} fill="#df7b4f26" stroke="#df7b4f" strokeWidth={1} />
              </Svg>
              <View style={styles.mimePill}>
                <AppText variant="caption" locale="en" resolvedTheme="dark" latinDigits style={styles.mimePillText}>
                  {getMimeShortBadge(candidate.mimeType)}
                </AppText>
              </View>
            </View>

            <View style={styles.flexOne}>
              <AppText
                variant="bodyStrong"
                locale="en"
                resolvedTheme="dark"
                latinDigits
                numberOfLines={2}
                style={{ color: heroText, textAlign }}
              >
                {candidate.fileName}
              </AppText>
              <View style={[styles.chipRow, { flexDirection: rowDirection }]}>
                <View style={styles.heroPill}>
                  <AppText variant="caption" locale="en" resolvedTheme="dark" latinDigits style={{ color: heroText }}>
                    {formatFileSizeLabel(candidate.sizeBytes)}
                  </AppText>
                </View>
                <View style={styles.heroPill}>
                  <AppText variant="caption" locale={locale} resolvedTheme="dark" style={{ color: heroMuted }}>
                    {candidate.source === "camera_scan"
                      ? ar
                        ? "مسح ضوئي"
                        : "Scanned"
                      : ar
                        ? "ملف من الجهاز"
                        : "Device file"}
                  </AppText>
                </View>
                {candidate.rotation !== 0 ? (
                  <View style={styles.heroPill}>
                    <AppText variant="caption" locale="en" resolvedTheme="dark" latinDigits style={{ color: heroMuted }}>
                      {candidate.rotation}°
                    </AppText>
                  </View>
                ) : null}
              </View>

              <View style={[styles.previewActionsRow, { flexDirection: rowDirection }]}>
                <Pressable
                  accessibilityRole="button"
                  disabled={uploadStatus === "uploading"}
                  onPress={onBackToScanner}
                  style={styles.heroActionBtn}
                >
                  <AppIcon name="camera" size={14} color="#df7b4f" />
                  <AppText variant="caption" locale={locale} resolvedTheme="dark" style={{ color: "#df7b4f" }}>
                    {ar ? "إعادة المسح" : "Rescan"}
                  </AppText>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  disabled={uploadStatus === "uploading"}
                  onPress={() => void handlePickDifferentFile()}
                  style={styles.heroActionBtn}
                >
                  <AppIcon name="file-plus" size={14} color={heroText} />
                  <AppText variant="caption" locale={locale} resolvedTheme="dark" style={{ color: heroText }}>
                    {ar ? "ملف آخر" : "Change file"}
                  </AppText>
                </Pressable>
              </View>
            </View>
          </View>

          <AppText variant="caption" locale={locale} resolvedTheme="dark" latinDigits style={{ color: heroMuted }}>
            {ar
              ? `الصيغ المقبولة: PDF / JPEG / PNG / WebP · الحد الأقصى ${formatFileSizeLabel(MAX_UPLOAD_DOCUMENT_BYTES)}`
              : `Accepted: PDF / JPEG / PNG / WebP · Max ${formatFileSizeLabel(MAX_UPLOAD_DOCUMENT_BYTES)}`}
          </AppText>
        </View>

        {/* Inline Validation / Picker / Server Error Banners */}
        {filePickerError ? (
          <StateBanner
            tone="danger"
            message={filePickerError}
            locale={locale}
            resolvedTheme={resolvedTheme}
          />
        ) : null}

        {primaryIssue ? (
          <StateBanner
            tone="danger"
            title={ar ? "يلزم مراجعة الملف قبل الإرسال" : "Cannot upload — check file details"}
            message={ar ? primaryIssue.arMessage : primaryIssue.enMessage}
            locale={locale}
            resolvedTheme={resolvedTheme}
          />
        ) : null}

        {serverError ? (
          <StateBanner
            tone="danger"
            title={ar ? "رفض الخادم الرفع" : "Upload rejected"}
            message={serverError}
            locale={locale}
            resolvedTheme={resolvedTheme}
          />
        ) : null}

        {statusNotice ? (
          <StateBanner
            tone={uploadStatus === "queued_offline" ? "warning" : "info"}
            title={
              uploadStatus === "queued_offline"
                ? ar
                  ? "في طابور الاستئناف بدون اتصال"
                  : "Queued for safe resume"
                : undefined
            }
            message={statusNotice}
            locale={locale}
            resolvedTheme={resolvedTheme}
          />
        ) : null}

        {/* Active Upload Progress Bar */}
        {uploadStatus === "uploading" ? (
          <View
            style={[
              styles.card,
              { backgroundColor: palette.card, borderColor: palette.accent },
            ]}
          >
            <View style={[styles.rowBetween, { flexDirection: rowDirection }]}>
              <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                {ar ? "جارٍ رفع المستند والتحقق على الخادم..." : "Uploading & verifying on server..."}
              </AppText>
              <AppText variant="mono" tone="accent" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                {progressPercent}%
              </AppText>
            </View>
            <View style={[styles.progressTrack, { backgroundColor: palette.surface }]}>
              <View
                style={[
                  styles.progressFill,
                  { width: `${progressPercent}%`, backgroundColor: palette.accent },
                ]}
              />
            </View>
            <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
              {ar
                ? "لا يتم تأكيد النجاح إلا بعد استلام إقرار الخادم وتخزين المستند بأمان."
                : "Success is confirmed strictly after server acknowledgement."}
            </AppText>
          </View>
        ) : null}

        {/* Offline Resumable Queue Panel */}
        {uploadStatus === "queued_offline" ? (
          <View
            style={[
              styles.card,
              { backgroundColor: palette.card, borderColor: palette.warning },
            ]}
          >
            <View style={[styles.rowBetween, { flexDirection: rowDirection }]}>
              <View style={[styles.inlineRow, { flexDirection: rowDirection }]}>
                <AppIcon name="wifi-off" size={18} color={palette.warning} />
                <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                  {ar ? "بانتظار عودة الشبكة" : "Waiting for connection"}
                </AppText>
              </View>
              <StatusBadge
                label={ar ? "محفوظ بالطابور" : "Queued"}
                tone="warning"
                locale={locale}
                resolvedTheme={resolvedTheme}
              />
            </View>
            {activeIdemKey ? (
              <AppText variant="mono" tone="tertiary" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                Idempotency-Key: {activeIdemKey.slice(0, 28)}…
              </AppText>
            ) : null}
            <View style={styles.queueActions}>
              <FigmaActionButton
                label={ar ? "استئناف الرفع الآن (دون تكرار)" : "Resume upload now (deduplicated)"}
                variant="primary"
                icon="refresh-cw"
                locale={locale}
                resolvedTheme={resolvedTheme}
                onPress={() => void handleResumeQueuedUpload()}
              />
              <FigmaActionButton
                label={ar ? "إلغاء وحذف الملف المؤقت" : "Cancel & discard temp file"}
                variant="secondary"
                icon="x"
                locale={locale}
                resolvedTheme={resolvedTheme}
                onPress={() => void handleCancelActiveOrQueued()}
              />
            </View>
          </View>
        ) : null}

        {/* Document Title Input */}
        <View
          style={[
            styles.card,
            { backgroundColor: palette.card, borderColor: palette.border },
          ]}
        >
          <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
            {ar ? "عنوان المستند" : "Document title"}
          </AppText>
          <View
            style={[
              styles.inputBox,
              {
                backgroundColor: palette.surface,
                borderColor: validationIssues.some((i) => i.field === "title")
                  ? palette.danger
                  : palette.borderStrong,
              },
            ]}
          >
            <TextInput
              value={title}
              editable={uploadStatus !== "uploading"}
              onChangeText={(val) => {
                setTitle(val)
                if (serverError) setServerError(null)
              }}
              placeholder={ar ? "مثال: السجل التجاري 2026" : "e.g. Commercial Register 2026"}
              placeholderTextColor={palette.textTertiary}
              style={[styles.textInput, { color: palette.textPrimary, textAlign }]}
            />
          </View>
        </View>

        {/* Target Scope Selector (Account vs Exact Request) */}
        <View
          style={[
            styles.card,
            { backgroundColor: palette.card, borderColor: palette.border },
          ]}
        >
          <View style={[styles.rowBetween, { flexDirection: rowDirection }]}>
            <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
              {ar ? "نطاق المستند" : "Document destination"}
            </AppText>
            {scope === "account" ? (
              <AppText
                variant="caption"
                tone={quota.isFull ? "danger" : "tertiary"}
                locale={locale}
                resolvedTheme={resolvedTheme}
                latinDigits
              >
                {ar
                  ? `الحصة: ${quota.used} / ${quota.max}`
                  : `Quota: ${quota.used} / ${quota.max}`}
              </AppText>
            ) : null}
          </View>

          {!isOnboardingLocked ? (
            <View style={[styles.segmentRow, { flexDirection: rowDirection }]}>
              <Pressable
                accessibilityRole="button"
                disabled={uploadStatus === "uploading"}
                onPress={() => handleSelectScope("account")}
                style={[
                  styles.segmentBtn,
                  {
                    backgroundColor: scope === "account" ? palette.accentSoft : palette.surface,
                    borderColor: scope === "account" ? palette.accent : palette.border,
                  },
                ]}
              >
                <AppIcon
                  name="company"
                  size={16}
                  color={scope === "account" ? palette.accent : palette.textSecondary}
                />
                <AppText
                  variant="bodyStrong"
                  tone={scope === "account" ? "accent" : "secondary"}
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                >
                  {ar ? "حساب الشركة" : "Company Account"}
                </AppText>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                disabled={uploadStatus === "uploading"}
                onPress={() => handleSelectScope("request")}
                style={[
                  styles.segmentBtn,
                  {
                    backgroundColor: scope === "request" ? palette.accentSoft : palette.surface,
                    borderColor: scope === "request" ? palette.accent : palette.border,
                  },
                ]}
              >
                <AppIcon
                  name="ship"
                  size={16}
                  color={scope === "request" ? palette.accent : palette.textSecondary}
                />
                <AppText
                  variant="bodyStrong"
                  tone={scope === "request" ? "accent" : "secondary"}
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                >
                  {ar ? "طلب شحن محدد" : "Specific Request"}
                </AppText>
              </Pressable>
            </View>
          ) : (
            <View
              style={[
                styles.lockedScopeBox,
                { backgroundColor: palette.accentSoft, borderColor: palette.accent },
              ]}
            >
              <AppIcon name="shield-check" size={18} color={palette.accent} />
              <AppText variant="caption" tone="accent" locale={locale} resolvedTheme={resolvedTheme} style={styles.flexOne}>
                {ar
                  ? "مستند إلزامي ضمن قائمة تفعيل حساب الشركة — سيُربط مباشرة بحسابك دون entityId."
                  : "Mandatory Account Setup Checklist file — attached strictly to Company Account (no request entityId)."}
              </AppText>
            </View>
          )}

          {/* Request Selector List (ONLY when scope === "request") */}
          {scope === "request" ? (
            <View style={styles.requestList}>
              <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme}>
                {ar ? "اختر الطلب المرتبط (يُرسل كـ entityId)" : "Select target request (sent as entityId)"}
              </AppText>
              {availableRequests.length === 0 && selectedRequestMeta ? (
                <View
                  style={[
                    styles.requestOption,
                    { backgroundColor: palette.accentSoft, borderColor: palette.accent, flexDirection: rowDirection },
                  ]}
                >
                  <AppIcon name="check-circle" size={16} color={palette.accent} />
                  <AppText variant="bodyStrong" tone="accent" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                    {selectedRequestMeta.trackingNumber}
                  </AppText>
                </View>
              ) : (
                availableRequests.map((req) => {
                  const active = req.id === selectedRequestId
                  return (
                    <Pressable
                      key={req.id}
                      accessibilityRole="button"
                      disabled={uploadStatus === "uploading"}
                      onPress={() => setSelectedRequestId(req.id)}
                      style={[
                        styles.requestOption,
                        {
                          flexDirection: rowDirection,
                          backgroundColor: active ? palette.accentSoft : palette.surface,
                          borderColor: active ? palette.accent : palette.border,
                        },
                      ]}
                    >
                      <AppIcon
                        name={active ? "check-circle" : "container"}
                        size={16}
                        color={active ? palette.accent : palette.textSecondary}
                      />
                      <View style={styles.flexOne}>
                        <AppText
                          variant="bodyStrong"
                          tone={active ? "accent" : "primary"}
                          locale="en"
                          resolvedTheme={resolvedTheme}
                          latinDigits
                          style={{ textAlign }}
                        >
                          {req.trackingNumber}
                        </AppText>
                        {req.subject ? (
                          <AppText
                            variant="caption"
                            tone="secondary"
                            locale={locale}
                            resolvedTheme={resolvedTheme}
                            numberOfLines={1}
                          >
                            {req.subject}
                          </AppText>
                        ) : null}
                      </View>
                    </Pressable>
                  )
                })
              )}
            </View>
          ) : null}
        </View>

        {/* Category Selector Chips */}
        <View
          style={[
            styles.card,
            { backgroundColor: palette.card, borderColor: palette.border },
          ]}
        >
          <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
            {ar ? "فئة المستند" : "Document category"}
          </AppText>
          <View style={[styles.categoryWrap, { flexDirection: rowDirection }]}>
            {categories.map((cat) => {
              const active = cat.key === category
              return (
                <Pressable
                  key={cat.key}
                  accessibilityRole="button"
                  disabled={uploadStatus === "uploading"}
                  onPress={() => {
                    setCategory(cat.key)
                    if (!title.trim() || categories.some((c) => c.arLabel === title || c.enLabel === title)) {
                      setTitle(ar ? cat.arLabel : cat.enLabel)
                    }
                  }}
                  style={[
                    styles.catChip,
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
                  >
                    {ar ? cat.arLabel : cat.enLabel}
                  </AppText>
                </Pressable>
              )
            })}
          </View>
        </View>
      </ScrollView>

      {/* Sticky Bottom Action Bar */}
      <StickyActionBar resolvedTheme={resolvedTheme}>
        {uploadStatus === "uploading" ? (
          <FigmaActionButton
            label={ar ? "إلغاء الرفع" : "Cancel upload"}
            variant="secondary"
            icon="x"
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={() => void handleCancelActiveOrQueued()}
          />
        ) : (
          <>
            <FigmaActionButton
              label={
                uploadStatus === "queued_offline"
                  ? ar
                    ? "استئناف الرفع للمراجعة"
                    : "Resume upload for review"
                  : ar
                    ? "رفع المستند للمراجعة"
                    : "Upload document for review"
              }
              variant="primary"
              icon="send"
              disabled={validationIssues.length > 0}
              locale={locale}
              resolvedTheme={resolvedTheme}
              onPress={() =>
                void (uploadStatus === "queued_offline"
                  ? handleResumeQueuedUpload()
                  : handleStartUpload())
              }
            />
            <FigmaActionButton
              label={ar ? "إلغاء وحذف المسودة" : "Cancel & discard"}
              variant="ghost"
              locale={locale}
              resolvedTheme={resolvedTheme}
              onPress={() => void handleCancelActiveOrQueued()}
            />
          </>
        )}
      </StickyActionBar>
    </View>
  )
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  subToolbar: {
    paddingHorizontal: LAYOUT.screenPadding,
    paddingBottom: 10,
    alignItems: "center",
    gap: 10,
    borderBottomWidth: 1,
  },
  langPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  scrollContent: {
    paddingHorizontal: LAYOUT.screenPadding,
    paddingTop: 12,
    paddingBottom: 28,
    gap: 14,
  },
  previewHeroCard: {
    borderRadius: 24,
    padding: 18,
    gap: 12,
  },
  previewRow: {
    alignItems: "center",
    gap: 14,
  },
  docThumb: {
    width: 60,
    alignItems: "center",
    gap: 4,
  },
  mimePill: {
    backgroundColor: "#df7b4f",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADIUS.pill,
    marginTop: -12,
  },
  mimePillText: {
    color: "#ffffff",
    fontSize: 10,
    fontWeight: "700",
  },
  chipRow: {
    flexWrap: "wrap",
    gap: 6,
    marginTop: 6,
  },
  heroPill: {
    backgroundColor: "rgba(255, 255, 255, 0.1)",
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: RADIUS.pill,
  },
  previewActionsRow: {
    gap: 10,
    marginTop: 10,
    flexWrap: "wrap",
  },
  heroActionBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
    backgroundColor: "rgba(255, 255, 255, 0.08)",
  },
  card: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 15,
    gap: 10,
  },
  rowBetween: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  inlineRow: {
    alignItems: "center",
    gap: 8,
  },
  metaRow: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingTop: 4,
  },
  inputBox: {
    minHeight: 46,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    justifyContent: "center",
  },
  textInput: {
    fontSize: 15,
    paddingVertical: 10,
  },
  segmentRow: {
    gap: 10,
  },
  segmentBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  lockedScopeBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  requestList: {
    gap: 8,
    paddingTop: 4,
  },
  requestOption: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    alignItems: "center",
    gap: 10,
  },
  categoryWrap: {
    flexWrap: "wrap",
    gap: 8,
  },
  catChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  progressTrack: {
    height: 8,
    borderRadius: RADIUS.pill,
    overflow: "hidden",
  },
  progressFill: {
    height: 8,
    borderRadius: RADIUS.pill,
  },
  queueActions: {
    gap: 8,
    paddingTop: 4,
  },
  confirmedHero: {
    alignItems: "center",
    paddingVertical: 14,
    gap: 10,
  },
  confirmedCircle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  flexOne: {
    flex: 1,
  },
})
