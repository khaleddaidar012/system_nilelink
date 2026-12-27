/**
 * MOB-025 — Document Review, Validation, Multipart Upload & Resumable Queue Core.
 *
 * Pure TypeScript domain module (zero React Native dependency -> fast deterministic tests):
 * - Validates file type (`PDF/JPEG/PNG/WebP`), non-empty size (`> 0`), max `10 MiB`,
 *   document title, category, target scope (`account` vs exact `request`), and company quota
 *   BEFORE transmitting bytes (while server re-validates independently).
 * - Guarantees ZERO premature success: `canDisplayUploadSuccess` returns `true` ONLY after
 *   verified server acknowledgement (`200/201`, `success: true`, non-empty `documents[]`).
 * - Coordinates with `ResumableUploadQueue` (MOB-013) using a FIXED deterministic
 *   `idempotencyKey` per file so network drops + reconnect resumes NEVER create duplicate
 *   documents on D1.
 * - Supports immediate user cancellation (aborts active request, marks queue cancelled,
 *   deletes temporary file).
 */

import type { AppLocale } from "../i18n/translations"
import {
  ALLOWED_DOCUMENT_MIME_TYPES,
  MAX_SCAN_OUTPUT_BYTES,
  type AllowedDocumentMimeType,
  type ScannedDocumentCandidate,
} from "../scanner/documentScannerCore"
import type {
  DocumentScopeKind,
  DocumentsQuotaInfo,
  DocumentUploadContext,
} from "./documentsCore"
import {
  ResumableUploadQueue,
  type QueuedUploadItem,
} from "../offline/offlineEngineCore"
import { NileLinkApiError } from "../services/apiContract"

export const MAX_UPLOAD_DOCUMENT_BYTES = MAX_SCAN_OUTPUT_BYTES // 10 MiB exact D1 limit

export interface UploadCategoryOption {
  key: string
  arLabel: string
  enLabel: string
  scope: "account" | "request" | "both"
  mandatoryForOnboarding?: boolean
}

export const ACCOUNT_UPLOAD_CATEGORIES: readonly UploadCategoryOption[] = [
  {
    key: "commercial_register",
    arLabel: "السجل التجاري",
    enLabel: "Commercial Register",
    scope: "account",
    mandatoryForOnboarding: true,
  },
  {
    key: "tax_card",
    arLabel: "البطاقة الضريبية",
    enLabel: "Tax Card",
    scope: "account",
    mandatoryForOnboarding: true,
  },
  {
    key: "vat_certificate",
    arLabel: "شهادة القيمة المضافة",
    enLabel: "VAT Certificate",
    scope: "account",
  },
  {
    key: "import_export_license",
    arLabel: "بطاقة الاستيراد والتصدير",
    enLabel: "Import / Export License",
    scope: "account",
  },
  {
    key: "power_of_attorney",
    arLabel: "التوكيل الرسمي",
    enLabel: "Power of Attorney",
    scope: "account",
  },
  {
    key: "other",
    arLabel: "مستند حساب آخر",
    enLabel: "Other Account Document",
    scope: "both",
  },
] as const

export const REQUEST_UPLOAD_CATEGORIES: readonly UploadCategoryOption[] = [
  {
    key: "bill_of_lading",
    arLabel: "بوليصة الشحن (B/L / AWB)",
    enLabel: "Bill of Lading (B/L / AWB)",
    scope: "request",
  },
  {
    key: "commercial_invoice",
    arLabel: "الفاتورة التجارية",
    enLabel: "Commercial Invoice",
    scope: "request",
  },
  {
    key: "packing_list",
    arLabel: "قائمة التعبئة",
    enLabel: "Packing List",
    scope: "request",
  },
  {
    key: "certificate_of_origin",
    arLabel: "شهادة المنشأ",
    enLabel: "Certificate of Origin",
    scope: "request",
  },
  {
    key: "acid_ucr",
    arLabel: "مستند UCR / ACID",
    enLabel: "UCR / ACID Document",
    scope: "request",
  },
  {
    key: "other",
    arLabel: "مستند طلب آخر",
    enLabel: "Other Request Document",
    scope: "both",
  },
] as const

export interface TargetRequestOption {
  id: string
  trackingNumber: string
  subject: string
}

export interface DocumentUploadDraft {
  userId: string
  tempUri: string
  fileName: string
  mimeType: string
  sizeBytes: number
  title: string
  category: string
  scope: DocumentScopeKind
  /** Strictly non-null ONLY when `scope === "request"`; NEVER sent for account documents! */
  entityId: string | null
  requestTrackingNumber?: string | null
  source: "camera_scan" | "file_picker"
  blob?: Blob | Uint8Array
}

export type UploadValidationCode =
  | "empty_file"
  | "file_too_large"
  | "unsupported_mime"
  | "missing_title"
  | "missing_category"
  | "missing_request_entity"
  | "quota_exceeded"
  | "invalid_temp_uri"

export interface UploadValidationIssue {
  code: UploadValidationCode
  field: "file" | "title" | "category" | "scope" | "quota"
  arMessage: string
  enMessage: string
}

export type UploadLifecycleStatus =
  | "idle"
  | "validating"
  | "uploading"
  | "queued_offline"
  | "server_confirmed"
  | "failed"
  | "cancelled"

export interface ServerAcknowledgedDocument {
  id: string
  title: string
  category: string
  fileName: string
  fileSize: number
  mimeType: string
  status: string
  entityType: string
  entityId: string | null
}

export interface ServerUploadReceipt {
  acknowledgedByServer: true
  replayed: boolean
  idempotencyKey: string
  attemptId: string
  documents: ServerAcknowledgedDocument[]
  message: string
}

export interface DocumentUploadOutcome {
  status: UploadLifecycleStatus
  attemptId: string | null
  idempotencyKey: string | null
  serverAcknowledged: boolean
  receipt: ServerUploadReceipt | null
  validationIssues: UploadValidationIssue[]
  errorMessage?: string
  httpStatus?: number
}

export type PortalDocumentUploaderFn = (params: {
  files: Array<{
    uri: string
    name: string
    mimeType: string
    sizeBytes: number
    title: string
    category: string
    blob?: Blob | Uint8Array
  }>
  entityId?: string | null
  idempotencyKey: string
  signal?: AbortSignal
}) => Promise<{
  success: true
  replayed: boolean
  message: string
  documents: Record<string, unknown>[]
}>

export function getCategoriesForScope(scope: DocumentScopeKind): readonly UploadCategoryOption[] {
  return scope === "request" ? REQUEST_UPLOAD_CATEGORIES : ACCOUNT_UPLOAD_CATEGORIES
}

export function deriveDefaultTitleFromCandidate(
  candidate: Pick<ScannedDocumentCandidate, "fileName">,
  context: DocumentUploadContext | null,
  locale: AppLocale,
): string {
  if (context?.titleHint?.trim()) {
    return context.titleHint.trim()
  }
  const all = [...ACCOUNT_UPLOAD_CATEGORIES, ...REQUEST_UPLOAD_CATEGORIES]
  const matched = context?.category ? all.find((c) => c.key === context.category) : null
  if (matched && matched.key !== "other") {
    return locale === "ar" ? matched.arLabel : matched.enLabel
  }
  return candidate.fileName.replace(/\.[^/.]+$/, "").replace(/[_-]+/g, " ").trim() || candidate.fileName
}

/**
 * Validates file type, non-empty size, 10 MiB limit, title, scope, and company quota
 * BEFORE sending bytes over the network. Server independently re-validates every rule.
 */
export function validateDocumentUploadDraft(
  draft: DocumentUploadDraft,
  quota?: DocumentsQuotaInfo | null,
): UploadValidationIssue[] {
  const issues: UploadValidationIssue[] = []

  if (!draft.tempUri.trim()) {
    issues.push({
      code: "invalid_temp_uri",
      field: "file",
      arMessage: "لا يوجد ملف محلي صالح للرفع — يرجى إعادة المسح أو اختيار ملف.",
      enMessage: "No valid local file is available — please rescan or select a file.",
    })
  }

  if (!Number.isFinite(draft.sizeBytes) || draft.sizeBytes <= 0) {
    issues.push({
      code: "empty_file",
      field: "file",
      arMessage: "الملف فارغ (0 بايت) ولا يمكن رفعه.",
      enMessage: "The selected file is empty (0 bytes) and cannot be uploaded.",
    })
  } else if (draft.sizeBytes > MAX_UPLOAD_DOCUMENT_BYTES) {
    issues.push({
      code: "file_too_large",
      field: "file",
      arMessage: "حجم الملف يتجاوز الحد الأقصى المسموح به (10 ميجابايت).",
      enMessage: "File size exceeds the maximum allowed limit (10 MiB).",
    })
  }

  const normalizedMime = draft.mimeType.toLowerCase().trim()
  if (!ALLOWED_DOCUMENT_MIME_TYPES.includes(normalizedMime as AllowedDocumentMimeType)) {
    issues.push({
      code: "unsupported_mime",
      field: "file",
      arMessage: "صيغة الملف غير مدعومة. الصيغ المقبولة: PDF أو JPEG أو PNG أو WebP.",
      enMessage: "Unsupported file type. Allowed formats: PDF, JPEG, PNG, or WebP.",
    })
  }

  if (draft.title.trim().length < 2) {
    issues.push({
      code: "missing_title",
      field: "title",
      arMessage: "أدخل عنوانًا واضحًا للمستند (حرفان على الأقل).",
      enMessage: "Enter a clear document title (at least 2 characters).",
    })
  }

  if (!draft.category.trim()) {
    issues.push({
      code: "missing_category",
      field: "category",
      arMessage: "اختر فئة المستند قبل الرفع.",
      enMessage: "Select a document category before uploading.",
    })
  }

  if (draft.scope === "request" && (!draft.entityId || !draft.entityId.trim())) {
    issues.push({
      code: "missing_request_entity",
      field: "scope",
      arMessage: "اختر الطلب المقصود لربط هذا المستند به.",
      enMessage: "Select the target service request for this document.",
    })
  }

  // Quota check applies strictly to account documents (`entityType === "Customer"`)
  if (draft.scope === "account" && quota && (quota.isFull || quota.remaining <= 0)) {
    issues.push({
      code: "quota_exceeded",
      field: "quota",
      arMessage: `تم بلوغ الحد الأقصى لمستندات الحساب (${quota.used}/${quota.max}). تواصل مع الدعم أو أعد رفع مستند مرفوض.`,
      enMessage: `Account document quota reached (${quota.used}/${quota.max}). Contact support or replace a rejected file.`,
    })
  }

  return issues
}

/**
 * Strict UI guard (MOB-025 AC #1):
 * NEVER display upload success before the server acknowledges the document(s)!
 */
export function canDisplayUploadSuccess(
  status: UploadLifecycleStatus,
  receipt: ServerUploadReceipt | null,
): boolean {
  return (
    status === "server_confirmed" &&
    receipt !== null &&
    receipt.acknowledgedByServer === true &&
    receipt.documents.length > 0
  )
}

function normalizeServerDocuments(
  rawDocs: Record<string, unknown>[],
): ServerAcknowledgedDocument[] {
  return rawDocs
    .map((d) => ({
      id: String(d.id ?? d._id ?? ""),
      title: String(d.title ?? ""),
      category: String(d.category ?? "other"),
      fileName: String(d.fileName ?? ""),
      fileSize: Number(d.fileSize ?? 0),
      mimeType: String(d.mimeType ?? "application/pdf"),
      status: String(d.status ?? "pending_review"),
      entityType: String(d.entityType ?? "Customer"),
      entityId: typeof d.entityId === "string" ? d.entityId : null,
    }))
    .filter((d) => Boolean(d.id))
}

function isRetryableNetworkFailure(error: unknown): boolean {
  if (error instanceof NileLinkApiError) {
    return (
      error.code === "network_offline" ||
      error.code === "server_error" ||
      error.code === "rate_limited"
    )
  }
  if (error instanceof Error) {
    const name = error.name.toLowerCase()
    const msg = error.message.toLowerCase()
    if (name === "aborterror") return false
    return (
      msg.includes("network") ||
      msg.includes("offline") ||
      msg.includes("timeout") ||
      msg.includes("fetch") ||
      msg.includes("connection")
    )
  }
  return false
}

function isAbortError(error: unknown): boolean {
  if (error instanceof Error && error.name === "AbortError") return true
  if (error instanceof NileLinkApiError && error.code === "aborted") return true
  return false
}

/**
 * Orchestrates MOB-025 document review upload + offline queue resumption + cancellation:
 * - Pre-validates locally before touching network.
 * - Locks a single fixed `idempotencyKey` via `ResumableUploadQueue`.
 * - Never claims success until server responds `200/201` with document metadata.
 * - On network drop, keeps queued entry with the SAME `idempotencyKey` so reconnect
 *   replays safely without creating duplicates!
 */
export class DocumentUploadCoordinator {
  private readonly queue: ResumableUploadQueue
  private readonly uploader: PortalDocumentUploaderFn
  private readonly removeTempFile: (uri: string) => Promise<void> | void
  private readonly activeControllers = new Map<string, AbortController>()

  constructor(options: {
    queue: ResumableUploadQueue
    uploader: PortalDocumentUploaderFn
    removeTempFile?: (uri: string) => Promise<void> | void
  }) {
    this.queue = options.queue
    this.uploader = options.uploader
    this.removeTempFile = options.removeTempFile ?? (() => undefined)
  }

  async submitDraft(params: {
    draft: DocumentUploadDraft
    quota?: DocumentsQuotaInfo | null
    isOffline?: boolean
    onProgress?: (percent: number) => void
  }): Promise<DocumentUploadOutcome> {
    const { draft, quota, isOffline = false, onProgress } = params

    // 1. Pre-flight client validation (server re-validates independently)
    const validationIssues = validateDocumentUploadDraft(draft, quota)
    if (validationIssues.length > 0) {
      return {
        status: "failed",
        attemptId: null,
        idempotencyKey: null,
        serverAcknowledged: false,
        receipt: null,
        validationIssues,
        errorMessage: validationIssues[0]!.enMessage,
      }
    }

    // 2. Lock fixed deterministic attemptId & idempotencyKey in ResumableUploadQueue
    const queuedItem = await this.queue.enqueueDocumentUpload({
      operationKind: "document_upload",
      userId: draft.userId,
      category: draft.category,
      title: draft.title.trim(),
      mimeType: draft.mimeType,
      requestId: draft.scope === "request" ? draft.entityId : null,
      fileName: draft.fileName,
      tempFileUri: draft.tempUri,
      sizeBytes: draft.sizeBytes,
    })

    // 3. If offline immediately, keep queued with fixed key and NEVER show success!
    if (isOffline) {
      return {
        status: "queued_offline",
        attemptId: queuedItem.attemptId,
        idempotencyKey: queuedItem.idempotencyKey,
        serverAcknowledged: false,
        receipt: null,
        validationIssues: [],
      }
    }

    return this.executeQueuedUpload({
      item: queuedItem,
      draft,
      onProgress,
    })
  }

  private async executeQueuedUpload(params: {
    item: QueuedUploadItem
    draft?: DocumentUploadDraft
    onProgress?: (percent: number) => void
  }): Promise<DocumentUploadOutcome> {
    const { item, draft, onProgress } = params
    const controller = new AbortController()
    this.activeControllers.set(item.attemptId, controller)
    onProgress?.(20)

    let serverReceipt: ServerUploadReceipt | null = null
    let failureError: unknown = null

    try {
      const flushResult = await this.queue.flushForAccount(item.userId, async (queued) => {
        if (queued.attemptId !== item.attemptId) {
          // Only upload targeted item during interactive submit; batch resume uploads all
          return { ok: false, error: "Deferred" }
        }
        onProgress?.(55)
        try {
          const res = await this.uploader({
            files: [
              {
                uri: queued.tempFileUri,
                name: queued.fileName,
                mimeType: queued.mimeType ?? draft?.mimeType ?? "application/pdf",
                sizeBytes: queued.sizeBytes,
                title: queued.title ?? draft?.title.trim() ?? queued.fileName,
                category: queued.category,
                blob: draft?.blob,
              },
            ],
            // Strictly send entityId ONLY for request-scoped uploads!
            entityId: queued.requestId ?? null,
            idempotencyKey: queued.idempotencyKey,
            signal: controller.signal,
          })

          const docs = normalizeServerDocuments(res.documents)
          if (!res.success || docs.length === 0) {
            throw new NileLinkApiError({
              code: "server_error",
              serverMessage: "Server did not acknowledge uploaded documents.",
              httpStatus: 500,
              retryable: true,
              allowAutoRetry: false,
              operation: "portal.documents.upload",
            })
          }

          onProgress?.(100)
          serverReceipt = {
            acknowledgedByServer: true,
            replayed: res.replayed === true,
            idempotencyKey: queued.idempotencyKey,
            attemptId: queued.attemptId,
            documents: docs,
            message: res.message,
          }
          return { ok: true }
        } catch (err) {
          failureError = err
          return {
            ok: false,
            error: err instanceof Error ? err.message : "Upload failed",
          }
        }
      })

      if (serverReceipt && flushResult.uploaded > 0) {
        await this.removeTempFile(item.tempFileUri)
        return {
          status: "server_confirmed",
          attemptId: item.attemptId,
          idempotencyKey: item.idempotencyKey,
          serverAcknowledged: true,
          receipt: serverReceipt,
          validationIssues: [],
        }
      }

      if (isAbortError(failureError)) {
        await this.queue.cancelItem(item.userId, item.attemptId)
        await this.removeTempFile(item.tempFileUri)
        return {
          status: "cancelled",
          attemptId: item.attemptId,
          idempotencyKey: item.idempotencyKey,
          serverAcknowledged: false,
          receipt: null,
          validationIssues: [],
        }
      }

      if (isRetryableNetworkFailure(failureError)) {
        return {
          status: "queued_offline",
          attemptId: item.attemptId,
          idempotencyKey: item.idempotencyKey,
          serverAcknowledged: false,
          receipt: null,
          validationIssues: [],
          errorMessage:
            failureError instanceof NileLinkApiError
              ? failureError.serverMessage ?? failureError.message
              : failureError instanceof Error
                ? failureError.message
                : "Network interrupted",
        }
      }

      // Hard server rejection (400 validation / 403 unauthorized request / 401 expired) — cancel queue item so it won't retry blindly
      const status =
        failureError instanceof NileLinkApiError ? failureError.httpStatus : undefined
      if (status === 400 || status === 403 || status === 422) {
        await this.queue.cancelItem(item.userId, item.attemptId)
      }

      return {
        status: "failed",
        attemptId: item.attemptId,
        idempotencyKey: item.idempotencyKey,
        serverAcknowledged: false,
        receipt: null,
        validationIssues: [],
        errorMessage:
          failureError instanceof NileLinkApiError
            ? failureError.serverMessage ?? failureError.message
            : failureError instanceof Error
              ? failureError.message
              : "Upload failed",
        httpStatus: status,
      }
    } finally {
      this.activeControllers.delete(item.attemptId)
    }
  }

  /**
   * Resumes all queued / failed uploads for the active account using their EXACT fixed
   * `idempotencyKey` so reconnecting after an uncertain network drop NEVER duplicates documents!
   */
  async resumeAccountQueue(
    userId: string,
    blobResolver?: (item: QueuedUploadItem) => Blob | Uint8Array | undefined,
  ): Promise<{
    uploaded: number
    failed: number
    skippedAlreadyUploaded: number
    receipts: ServerUploadReceipt[]
  }> {
    const receipts: ServerUploadReceipt[] = []
    const result = await this.queue.flushForAccount(userId, async (queued) => {
      const res = await this.uploader({
        files: [
          {
            uri: queued.tempFileUri,
            name: queued.fileName,
            mimeType: queued.mimeType ?? "application/pdf",
            sizeBytes: queued.sizeBytes,
            title: queued.title ?? queued.fileName,
            category: queued.category,
            blob: blobResolver?.(queued),
          },
        ],
        entityId: queued.requestId ?? null,
        idempotencyKey: queued.idempotencyKey,
      })

      const docs = normalizeServerDocuments(res.documents)
      if (!res.success || docs.length === 0) {
        return { ok: false, error: "Server did not acknowledge uploaded documents." }
      }

      receipts.push({
        acknowledgedByServer: true,
        replayed: res.replayed === true,
        idempotencyKey: queued.idempotencyKey,
        attemptId: queued.attemptId,
        documents: docs,
        message: res.message,
      })
      return { ok: true }
    })

    return { ...result, receipts }
  }

  async cancelUpload(userId: string, attemptId: string | null, tempUri?: string | null): Promise<boolean> {
    if (attemptId) {
      const ctrl = this.activeControllers.get(attemptId)
      if (ctrl) {
        ctrl.abort()
        this.activeControllers.delete(attemptId)
      }
      const cancelled = await this.queue.cancelItem(userId, attemptId)
      if (tempUri) {
        await this.removeTempFile(tempUri)
      }
      return cancelled
    }
    if (tempUri) {
      await this.removeTempFile(tempUri)
    }
    return true
  }
}

export function createIsolatedWebPreviewRequests(locale: AppLocale): TargetRequestOption[] {
  const ar = locale === "ar"
  return [
    {
      id: "req_prev_0041",
      trackingNumber: "NL20260041-1",
      subject: ar ? "شحن بحري وتخليص — شنغهاي → دمياط" : "Sea Freight & Customs — Shanghai → Damietta",
    },
    {
      id: "req_prev_0039",
      trackingNumber: "NL20260039-1",
      subject: ar ? "شحن جوي عاجل — ميلانو → القاهرة" : "Express Air Freight — Milan → Cairo",
    },
  ]
}
