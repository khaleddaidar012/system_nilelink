/**
 * MOB-002 — Runtime-Agnostic NileLink Mobile HTTP Client Core.
 *
 * Implements the unified backend contract against Cloudflare Workers + D1:
 * - Classifies 401/403/404/409/400-422/429/5xx/offline consistently.
 * - Single-flight `POST /api/auth/refresh` on 401 for non-financial requests.
 * - Never auto-retries financial decisions (`isFinancialDecision: true`).
 * - Attaches deterministic `Idempotency-Key` headers for unsafe writes.
 * - Binds requests to `AccountScopeGuard` so switching users aborts in-flight calls and wipes cache.
 */

import { HEALTH_PROBE_ENDPOINT } from "../config/environmentCore"
import type { SoundChoice } from "../notifications/soundConfig"
import type { AppLocale } from "../i18n/translations"
import { buildMobileOriginCompatibilityHeaders } from "../staff/teamPermissionsCore"
import {
  createUnconnectedMailEnableReport,
  parseMailEnableDeliveryReport,
  type MailEnableDeliveryReport,
} from "../staff/mailEnableDeliveryCore"
import {
  adaptWebsiteAccountsToOverview,
  adaptWebsiteStatementAndPeriod,
  buildWebsiteCarrierPdfUrl,
  buildWebsiteCreateAccountPayload,
  buildWebsiteLedgerPostingPayload,
  buildWebsitePeriodClosePayload,
  buildWebsiteReportPdfUrl,
  categoryToWebsiteLedgerRole,
  formatWebsiteRateString,
  getMonthDateBounds,
  mapWebsiteAccountToMobileItem,
  mapWebsiteCustomsRateToMobile,
  normalizeOfficialCustomsSourceUrl,
  type MobileCreateEntryAdapterInput,
  type UnifiedAccountingStatementPayload,
  type WebsiteCustomsRateRow,
  type WebsiteLedgerAccountRow,
  type WebsiteLedgerAccountsResponse,
  type WebsiteLedgerPeriodPreviewResponse,
  type WebsiteLedgerStatementResponse,
} from "../staff/ledgerAdapterCore"
import {
  AccountScopeGuard,
  buildDeterministicIdempotencyKey,
  canonicalJson,
  classifyHttpError,
  classifyTransportError,
  type AuthMeResponse,
  NileLinkApiError,
} from "./apiContract"

export interface RequestExecutionOptions {
  operation: string
  isFinancialDecision?: boolean
  idempotencyPayload?: unknown
  skipSessionRefresh?: boolean
  skipScopeSignal?: boolean
}

export class NileLinkHttpClient {
  protected readonly baseUrl: string
  protected readonly fetchImpl: typeof fetch
  protected readonly getAuthToken: () => Promise<string | null>
  protected readonly isNativeClient: boolean
  readonly scopeGuard: AccountScopeGuard

  constructor(options: {
    baseUrl: string
    fetchImpl?: typeof fetch
    getAuthToken?: () => Promise<string | null>
    scopeGuard?: AccountScopeGuard
    /** MOB-043: True on native iOS/Android so non-GET writes attach approved Origin without altering Web CSRF. */
    isNativeClient?: boolean
  }) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, "")
    this.fetchImpl = options.fetchImpl ?? fetch
    this.getAuthToken = options.getAuthToken ?? (async () => null)
    this.isNativeClient = options.isNativeClient ?? false
    this.scopeGuard = options.scopeGuard ?? new AccountScopeGuard()
  }

  getBaseUrl(): string {
    return this.baseUrl
  }

  protected async execute<T>(
    path: string,
    init: RequestInit,
    meta: RequestExecutionOptions,
    isRetryAfterRefresh = false,
  ): Promise<T> {
    const token = await this.getAuthToken()
    const originCompatHeaders = buildMobileOriginCompatibilityHeaders({
      baseUrl: this.baseUrl,
      method: init.method ?? "GET",
      isNativeClient: this.isNativeClient,
    })
    const isFormDataBody = typeof FormData !== "undefined" && init.body instanceof FormData
    const headers: Record<string, string> = {
      accept: "application/json",
      ...(init.body && !isFormDataBody ? { "content-type": "application/json" } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...originCompatHeaders,
    }

    if (meta.idempotencyPayload !== undefined) {
      const userId = this.scopeGuard.getScope()?.userId ?? "anonymous"
      headers["idempotency-key"] = buildDeterministicIdempotencyKey({
        userId,
        operation: meta.operation,
        payload: meta.idempotencyPayload,
      })
    }

    const signal = init.signal ?? (meta.skipScopeSignal ? undefined : this.scopeGuard.getSignal())

    let response: Response
    try {
      response = await this.fetchImpl(`${this.baseUrl}${path}`, {
        credentials: "include",
        ...init,
        ...(signal ? { signal } : {}),
        headers: { ...headers, ...(init.headers as Record<string, string> | undefined) },
      })
    } catch (error) {
      throw classifyTransportError(error, {
        operation: meta.operation,
        isFinancialDecision: meta.isFinancialDecision,
        isIdempotent: meta.idempotencyPayload !== undefined || (init.method ?? "GET") === "GET",
      })
    }

    if (
      response.status === 401 &&
      !isRetryAfterRefresh &&
      !meta.skipSessionRefresh &&
      !meta.isFinancialDecision
    ) {
      const refreshed = await this.scopeGuard.runSingleFlightRefresh(() => this.refreshSession())
      if (refreshed) {
        return this.execute<T>(path, init, meta, true)
      }
    }

    if (!response.ok) {
      let errorBody: unknown = null
      try {
        errorBody = await response.json()
      } catch {
        // Non-JSON error response body
      }
      throw classifyHttpError(
        response.status,
        errorBody,
        response.headers.get("retry-after"),
        {
          operation: meta.operation,
          isFinancialDecision: meta.isFinancialDecision,
          isIdempotent: meta.idempotencyPayload !== undefined || (init.method ?? "GET") === "GET",
        },
      )
    }

    if (response.status === 204 || response.status === 205) {
      return undefined as T
    }
    if (typeof response.text === "function") {
      const rawText = await response.text()
      if (!rawText.trim()) {
        return undefined as T
      }
      return JSON.parse(rawText) as T
    }
    return (await response.json()) as T
  }

  async getAuthMe(): Promise<AuthMeResponse> {
    const data = await this.execute<AuthMeResponse>(
      "/api/auth/me",
      { method: "GET" },
      { operation: "auth.me" },
    )
    if (data.authenticated && data.user) {
      this.scopeGuard.setScope({
        userId: data.user.id,
        customerId: data.customer?.id ?? null,
        role: data.user.role,
        isSubAccount: Boolean(data.user.isSubAccount),
        permissionsHash: data.user.staffPermissions
          ? canonicalJson(data.user.staffPermissions)
          : "",
      })
    } else {
      this.scopeGuard.clearScope()
    }
    return data
  }

  async refreshSession(): Promise<boolean> {
    try {
      await this.execute<{ success?: boolean }>(
        "/api/auth/refresh",
        { method: "POST" },
        { operation: "auth.refresh", skipSessionRefresh: true },
      )
      return true
    } catch (error) {
      if (error instanceof NileLinkApiError && error.code === "session_expired") {
        this.scopeGuard.clearScope()
      }
      return false
    }
  }

  async login(identifier: string, password: string) {
    this.scopeGuard.clearScope()
    return this.execute<Record<string, unknown>>(
      "/api/auth/login",
      {
        method: "POST",
        body: JSON.stringify({ identifier, password, rememberMe: true }),
      },
      { operation: "auth.login", skipSessionRefresh: true, skipScopeSignal: true },
    )
  }

  /** Conditional login OTP verification (purpose strictly `login_challenge`, never password_reset). */
  async verifyLoginOtp(payload: {
    challengeId: string
    code: string
    purpose: "login_challenge"
  }) {
    return this.execute<Record<string, unknown>>(
      "/api/auth/verify-otp",
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
      { operation: "auth.verifyLoginOtp", skipSessionRefresh: true, skipScopeSignal: true },
    )
  }

  /** MOB-007: Request password reset OTP via Email or WhatsApp (non-enumerating). */
  async requestPasswordReset(payload: {
    identifier: string
    channel: "email" | "whatsapp"
  }) {
    return this.execute<{
      success: boolean
      channel: "email" | "whatsapp"
      message?: string
      expiresInSeconds?: number
    }>(
      "/api/auth/password-reset/request",
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
      { operation: "auth.passwordReset.request", skipSessionRefresh: true, skipScopeSignal: true },
    )
  }

  /** MOB-007: Pre-verify reset OTP (`verifyOnly: true`) before displaying the new password form. */
  async verifyPasswordResetCode(payload: {
    identifier: string
    channel: "email" | "whatsapp"
    code: string
  }) {
    return this.execute<{ success: boolean; verified?: boolean; message?: string }>(
      "/api/auth/password-reset/confirm",
      {
        method: "POST",
        body: JSON.stringify({ ...payload, verifyOnly: true }),
      },
      { operation: "auth.passwordReset.verifyOnly", skipSessionRefresh: true, skipScopeSignal: true },
    )
  }

  /** MOB-007: Final password reset confirmation (server validates OTP & password complexity). */
  async confirmPasswordReset(payload: {
    identifier: string
    channel: "email" | "whatsapp"
    code: string
    newPassword: string
  }) {
    return this.execute<{ success: boolean; message?: string }>(
      "/api/auth/password-reset/confirm",
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
      { operation: "auth.passwordReset.confirm", skipSessionRefresh: true, skipScopeSignal: true },
    )
  }

  async logout() {
    try {
      return await this.execute<Record<string, unknown>>(
        "/api/auth/logout",
        { method: "POST" },
        { operation: "auth.logout", skipSessionRefresh: true, skipScopeSignal: true },
      )
    } finally {
      this.scopeGuard.clearScope()
    }
  }

  async listPortalRequests(
    params?: {
      page?: number
      limit?: number
      status?: string
      operationType?: string
      serviceKey?: string
      q?: string
    },
    signal?: AbortSignal,
  ) {
    const query = new URLSearchParams()
    if (params?.page) query.set("page", String(params.page))
    if (params?.limit) query.set("limit", String(params.limit))
    if (params?.status && params.status !== "all") query.set("status", params.status)
    if (params?.operationType && params.operationType !== "all") query.set("operationType", params.operationType)
    if (params?.serviceKey && params.serviceKey !== "all") query.set("serviceKey", params.serviceKey)
    if (params?.q?.trim()) query.set("q", params.q.trim())
    const suffix = query.toString() ? `?${query.toString()}` : ""
    return this.execute<{
      requests: Record<string, unknown>[]
      total?: number
      accountTotal?: number
      page?: number
      limit?: number
      pages?: number
    }>(
      `/api/portal/requests${suffix}`,
      { method: "GET", ...(signal ? { signal } : {}) },
      { operation: "portal.requests.list" },
    )
  }

  async createPortalRequest(
    payload: {
      services: Array<{ serviceKey: string; details?: Record<string, unknown> }>
      operationType: "import" | "export" | "transit" | "none"
      subject: string
      description: string
      priority?: "low" | "medium" | "high" | "urgent"
    },
    explicitIdempotencyKey?: string,
  ) {
    return this.execute<{
      success?: boolean
      replayed?: boolean
      message?: string
      request?: Record<string, unknown>
    }>(
      "/api/portal/requests",
      {
        method: "POST",
        body: JSON.stringify(payload),
        ...(explicitIdempotencyKey ? { headers: { "Idempotency-Key": explicitIdempotencyKey } } : {}),
      },
      {
        operation: "portal.requests.create",
        ...(explicitIdempotencyKey ? {} : { idempotencyPayload: payload }),
      },
    )
  }

  async getPortalRequestTracking(requestId: string) {
    return this.execute<Record<string, unknown>>(
      `/api/portal/requests/${encodeURIComponent(requestId)}/tracking`,
      { method: "GET" },
      { operation: "portal.requests.tracking" },
    )
  }

  async getPortalRequestQuotes(requestId: string) {
    return this.execute<Record<string, unknown>>(
      `/api/portal/requests/${encodeURIComponent(requestId)}/quotes`,
      { method: "GET" },
      { operation: "portal.requests.quotes" },
    )
  }

  async getPortalRequestInvoices(requestId: string) {
    return this.execute<Record<string, unknown>>(
      `/api/portal/requests/${encodeURIComponent(requestId)}/invoices`,
      { method: "GET" },
      { operation: "portal.requests.invoices" },
    )
  }

  async getPortalRequestFinalDocuments(requestId: string) {
    return this.execute<Record<string, unknown>>(
      `/api/portal/requests/${encodeURIComponent(requestId)}/final-documents`,
      { method: "GET" },
      { operation: "portal.requests.finalDocuments" },
    )
  }

  async listPortalQuotes() {
    return this.execute<{ quotes: Record<string, unknown>[] }>(
      "/api/portal/quotes",
      { method: "GET" },
      { operation: "portal.quotes.list" },
    )
  }

  async getPortalQuote(quoteId: string) {
    return this.execute<Record<string, unknown>>(
      `/api/portal/quotes/${encodeURIComponent(quoteId)}`,
      { method: "GET" },
      { operation: "portal.quotes.detail" },
    )
  }

  /** Financial decision — strictly attaches Idempotency-Key and NEVER auto-retries on error. */
  async submitQuoteDecision(
    quoteId: string,
    payload: { action: "accept" | "reject"; message?: string; acceptedServices?: string[] },
  ) {
    return this.execute<Record<string, unknown>>(
      `/api/portal/quotes/${encodeURIComponent(quoteId)}/action`,
      { method: "POST", body: JSON.stringify(payload) },
      {
        operation: "portal.quotes.action",
        isFinancialDecision: true,
        idempotencyPayload: { quoteId, ...payload },
      },
    )
  }

  async listPortalFinancials() {
    return this.execute<Record<string, unknown>>(
      "/api/portal/financials",
      { method: "GET" },
      { operation: "portal.financials" },
    )
  }

  async getPortalInvoice(invoiceId: string) {
    return this.execute<Record<string, unknown>>(
      `/api/portal/invoices/${encodeURIComponent(invoiceId)}`,
      { method: "GET" },
      { operation: "portal.invoices.detail" },
    )
  }

  getPortalInvoicePdfUrl(invoiceId: string, locale?: AppLocale): string {
    const query = locale ? `?locale=${encodeURIComponent(locale)}` : ""
    return `${this.baseUrl}/api/portal/invoices/${encodeURIComponent(invoiceId)}/pdf${query}`
  }

  /**
   * MOB-022: Downloads the authorized invoice PDF bytes from `/api/portal/invoices/{id}/pdf`
   * with single-flight 401 refresh and strict `application/pdf` verification.
   */
  async downloadPortalInvoicePdf(
    invoiceId: string,
    locale?: AppLocale,
    isRetryAfterRefresh = false,
  ): Promise<{ bytes: Uint8Array; filename: string; contentType: string; url: string }> {
    const url = this.getPortalInvoicePdfUrl(invoiceId, locale)
    const token = await this.getAuthToken()
    const headers: Record<string, string> = {
      accept: "application/pdf, application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    }
    const signal = this.scopeGuard.getSignal()

    let response: Response
    try {
      response = await this.fetchImpl(url, {
        method: "GET",
        credentials: "include",
        ...(signal ? { signal } : {}),
        headers,
      })
    } catch (error) {
      throw classifyTransportError(error, {
        operation: "portal.invoices.pdf",
        isIdempotent: true,
      })
    }

    if (response.status === 401 && !isRetryAfterRefresh) {
      const refreshed = await this.scopeGuard.runSingleFlightRefresh(() => this.refreshSession())
      if (refreshed) {
        return this.downloadPortalInvoicePdf(invoiceId, locale, true)
      }
    }

    if (!response.ok) {
      let errorBody: unknown = null
      try {
        errorBody = await response.json()
      } catch {
        // Non-JSON error body
      }
      throw classifyHttpError(response.status, errorBody, response.headers.get("retry-after"), {
        operation: "portal.invoices.pdf",
        isIdempotent: true,
      })
    }

    const contentType = response.headers.get("content-type") ?? ""
    if (!contentType.toLowerCase().includes("application/pdf")) {
      throw new NileLinkApiError({
        code: "server_error",
        serverMessage: "Server did not return a valid PDF document",
        httpStatus: response.status,
        retryable: true,
        allowAutoRetry: false,
        operation: "portal.invoices.pdf",
      })
    }

    const buf = new Uint8Array(await response.arrayBuffer())
    if (buf.byteLength === 0) {
      throw new NileLinkApiError({
        code: "server_error",
        serverMessage: "Downloaded invoice PDF is empty",
        httpStatus: response.status,
        retryable: true,
        allowAutoRetry: false,
        operation: "portal.invoices.pdf",
      })
    }

    const cd = response.headers.get("content-disposition") ?? ""
    const match = /filename="?([^";\r\n]+)"?/i.exec(cd)
    const filename = match?.[1]?.trim() || `invoice_${invoiceId}.pdf`
    return { bytes: buf, filename, contentType, url }
  }

  async listPortalDocuments(params?: {
    scope?: "account" | "all"
    entityId?: string
    category?: string
    status?: string
    search?: string
    page?: number
    limit?: number
  }) {
    const query = new URLSearchParams()
    if (params?.scope === "all") query.set("scope", "all")
    if (params?.entityId) query.set("entityId", params.entityId)
    if (params?.category && params.category !== "all") query.set("category", params.category)
    if (params?.status && params.status !== "all") query.set("status", params.status)
    if (params?.search?.trim()) query.set("search", params.search.trim())
    if (params?.page) query.set("page", String(params.page))
    if (params?.limit) query.set("limit", String(params.limit))
    const suffix = query.toString() ? `?${query.toString()}` : ""
    return this.execute<Record<string, unknown>>(
      `/api/portal/documents${suffix}`,
      { method: "GET" },
      { operation: "portal.documents.list" },
    )
  }

  getPortalDocumentDownloadUrl(documentId: string, inline = false): string {
    return `${this.baseUrl}/api/portal/documents/${encodeURIComponent(documentId)}/download${inline ? "?view=inline" : ""}`
  }

  /**
   * MOB-025: Uploads 1..20 customer documents as `multipart/form-data` to
   * `POST /api/portal/documents/upload` with fields `files`, `categories`, `titles`,
   * and optional `entityId` (STRICTLY for request-scoped documents ONLY).
   *
   * - Attaches fixed `Idempotency-Key` so resumable retries NEVER create duplicates.
   * - Supports `AbortSignal` for immediate user cancellation.
   * - NEVER resolves as successful unless server returns 200/201 with `success: true`
   *   and at least one acknowledged document record!
   */
  async uploadPortalDocuments(
    payload: {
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
    },
    isRetryAfterRefresh = false,
  ): Promise<{
    success: true
    replayed: boolean
    message: string
    documents: Record<string, unknown>[]
  }> {
    if (!payload.files.length || payload.files.length > 20) {
      throw new NileLinkApiError({
        code: "validation",
        serverMessage: "Upload between 1 and 20 files",
        httpStatus: 400,
        retryable: false,
        allowAutoRetry: false,
        operation: "portal.documents.upload",
      })
    }

    const form = new FormData()
    for (const file of payload.files) {
      if (file.blob !== undefined) {
        const part =
          typeof File !== "undefined"
            ? new File(
                [file.blob instanceof Uint8Array ? (file.blob as BlobPart) : file.blob],
                file.name,
                { type: file.mimeType },
              )
            : file.blob instanceof Blob
              ? file.blob
              : new Blob([file.blob as BlobPart], { type: file.mimeType })
        form.append("files", part, file.name)
      } else if (file.uri.startsWith("blob:") && typeof fetch === "function") {
        const blobRes = await fetch(file.uri)
        const rawBlob = await blobRes.blob()
        const part =
          typeof File !== "undefined"
            ? new File([rawBlob], file.name, { type: file.mimeType })
            : rawBlob
        form.append("files", part, file.name)
      } else {
        // React Native multipart FormData file descriptor
        form.append(
          "files",
          {
            uri: file.uri,
            name: file.name,
            type: file.mimeType,
          } as unknown as Blob,
        )
      }
      form.append("categories", file.category)
      form.append("titles", file.title)
    }

    // Strictly append `entityId` ONLY for request-scoped documents!
    if (typeof payload.entityId === "string" && payload.entityId.trim().length > 0) {
      form.append("entityId", payload.entityId.trim())
    }

    const token = await this.getAuthToken()
    const headers: Record<string, string> = {
      accept: "application/json",
      "idempotency-key": payload.idempotencyKey,
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    }

    const effectiveSignal = payload.signal ?? this.scopeGuard.getSignal()

    let response: Response
    try {
      response = await this.fetchImpl(`${this.baseUrl}/api/portal/documents/upload`, {
        method: "POST",
        credentials: "include",
        body: form,
        ...(effectiveSignal ? { signal: effectiveSignal } : {}),
        headers,
      })
    } catch (error) {
      throw classifyTransportError(error, {
        operation: "portal.documents.upload",
        isIdempotent: true,
      })
    }

    if (response.status === 401 && !isRetryAfterRefresh) {
      const refreshed = await this.scopeGuard.runSingleFlightRefresh(() => this.refreshSession())
      if (refreshed) {
        return this.uploadPortalDocuments(payload, true)
      }
    }

    let body: unknown = null
    try {
      body = await response.json()
    } catch {
      body = null
    }

    if (!response.ok) {
      throw classifyHttpError(response.status, body, response.headers.get("retry-after"), {
        operation: "portal.documents.upload",
        isIdempotent: true,
      })
    }

    const record = body && typeof body === "object" ? (body as Record<string, unknown>) : null
    const docs = Array.isArray(record?.documents)
      ? (record!.documents as Record<string, unknown>[])
      : []

    if (!record || record.success !== true || docs.length === 0) {
      throw new NileLinkApiError({
        code: "server_error",
        serverMessage: "Server did not acknowledge uploaded document metadata.",
        httpStatus: response.status,
        retryable: true,
        allowAutoRetry: false,
        operation: "portal.documents.upload",
      })
    }

    return {
      success: true,
      replayed: record.replayed === true,
      message:
        typeof record.message === "string"
          ? record.message
          : `${docs.length} document(s) uploaded successfully.`,
      documents: docs,
    }
  }

  /**
   * MOB-023: Authenticated document download from `/api/portal/documents/{id}/download`.
   * Stops immediately on expired session (401 after refresh failure) and NEVER returns
   * another account's document or cached file.
   */
  async downloadPortalDocument(
    documentId: string,
    isRetryAfterRefresh = false,
  ): Promise<{ bytes: Uint8Array; filename: string; contentType: string; url: string }> {
    const url = this.getPortalDocumentDownloadUrl(documentId, false)
    const token = await this.getAuthToken()
    const headers: Record<string, string> = {
      accept: "application/pdf, image/*, application/octet-stream, application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    }
    const signal = this.scopeGuard.getSignal()

    let response: Response
    try {
      response = await this.fetchImpl(url, {
        method: "GET",
        credentials: "include",
        ...(signal ? { signal } : {}),
        headers,
      })
    } catch (error) {
      throw classifyTransportError(error, {
        operation: "portal.documents.download",
        isIdempotent: true,
      })
    }

    if (response.status === 401 && !isRetryAfterRefresh) {
      const refreshed = await this.scopeGuard.runSingleFlightRefresh(() => this.refreshSession())
      if (refreshed) {
        return this.downloadPortalDocument(documentId, true)
      }
    }

    if (!response.ok) {
      let errorBody: unknown = null
      try {
        errorBody = await response.json()
      } catch {
        // Non-JSON error body
      }
      throw classifyHttpError(response.status, errorBody, response.headers.get("retry-after"), {
        operation: "portal.documents.download",
        isIdempotent: true,
      })
    }

    const contentType = response.headers.get("content-type") ?? "application/octet-stream"
    const buf = new Uint8Array(await response.arrayBuffer())
    if (buf.byteLength === 0) {
      throw new NileLinkApiError({
        code: "server_error",
        serverMessage: "Downloaded document file is empty",
        httpStatus: response.status,
        retryable: true,
        allowAutoRetry: false,
        operation: "portal.documents.download",
      })
    }

    const cd = response.headers.get("content-disposition") ?? ""
    const utf8Match = /filename\*=UTF-8''([^;\r\n]+)/i.exec(cd)
    const plainMatch = /filename="?([^";\r\n]+)"?/i.exec(cd)
    const filename = utf8Match?.[1]
      ? decodeURIComponent(utf8Match[1].trim())
      : plainMatch?.[1]?.trim() || `document_${documentId}`
    return { bytes: buf, filename, contentType, url }
  }

  async listPortalNotifications(opts?: { page?: number; limit?: number }) {
    const params = new URLSearchParams()
    if (opts?.page) params.set("page", String(opts.page))
    if (opts?.limit) params.set("limit", String(opts.limit))
    const query = params.toString()
    return this.execute<Record<string, unknown>>(
      `/api/portal/notifications${query ? `?${query}` : ""}`,
      { method: "GET" },
      { operation: "portal.notifications.list" },
    )
  }

  async markNotificationsRead(payload?: {
    notificationId?: string
    notificationIds?: string[]
    all?: boolean
  }) {
    const bodyPayload: Record<string, unknown> = {}
    if (payload?.notificationId) {
      bodyPayload.notificationId = payload.notificationId
    } else if (Array.isArray(payload?.notificationIds) && payload.notificationIds.length > 0) {
      bodyPayload.notificationIds = payload.notificationIds
    }
    return this.execute<{ success: boolean }>(
      "/api/portal/notifications/mark-read",
      { method: "POST", body: JSON.stringify(bodyPayload) },
      { operation: "portal.notifications.markRead" },
    )
  }

  async listChatThreads(): Promise<Record<string, unknown>> {
    return this.execute<Record<string, unknown>>(
      "/api/chat?action=conversations",
      { method: "GET" },
      { operation: "portal.chat.list" },
    )
  }

  /** MOB-026: Lists active customer-allowed conversations with unread counts and last message. */
  async listChatConversations() {
    return this.execute<{
      conversations: Record<string, unknown>[]
      user?: Record<string, unknown>
    }>(
      "/api/chat?action=conversations",
      { method: "GET" },
      { operation: "portal.chat.conversations" },
    )
  }

  /** MOB-026: Fetches total unread count & pending delivery receipts across conversations. */
  async getChatUnreadSummary() {
    return this.execute<{
      unread: number
      deliveryReceipts?: Array<{ conversationId: string; sequence: number }>
    }>(
      "/api/chat?action=unread",
      { method: "GET" },
      { operation: "portal.chat.unread" },
    )
  }

  /**
   * MOB-026: Fetches messages for a conversation (`before` for older pages, `after` for new sync).
   * Server re-verifies active membership on EVERY call (returns 404 if revoked).
   */
  async listChatMessages(params: {
    conversationId: string
    before?: number
    after?: number
    updatedAfter?: string
  }) {
    const query = new URLSearchParams()
    query.set("action", "messages")
    query.set("conversationId", params.conversationId)
    if (typeof params.before === "number" && params.before > 0) {
      query.set("before", String(params.before))
    }
    if (typeof params.after === "number" && params.after > 0) {
      query.set("after", String(params.after))
    }
    if (params.updatedAfter?.trim()) {
      query.set("updatedAfter", params.updatedAfter.trim())
    }
    return this.execute<{
      messages: Record<string, unknown>[]
      serverTime?: string
      lastSequence?: number
      hasMore?: boolean
      readBy?: Array<{ userId: string; sequence: number; deliveredSequence?: number }>
    }>(
      `/api/chat?${query.toString()}`,
      { method: "GET" },
      { operation: "portal.chat.messages" },
    )
  }

  /**
   * MOB-026: Sends a text message (1..4000 chars) with a fixed UUID `clientMessageId`.
   * Retrying with the exact same `clientMessageId` replays cleanly without duplicating.
   */
  async sendChatMessage(payload: {
    conversationId: string
    text: string
    clientMessageId: string
    replyTo?: string
  }) {
    return this.execute<{
      message: Record<string, unknown>
      replayed?: boolean
    }>(
      "/api/chat",
      {
        method: "POST",
        headers: { origin: this.baseUrl },
        body: JSON.stringify({
          action: "send",
          conversationId: payload.conversationId,
          text: payload.text,
          clientMessageId: payload.clientMessageId,
          ...(payload.replyTo ? { replyTo: payload.replyTo } : {}),
        }),
      },
      { operation: "portal.chat.send" },
    )
  }

  /** MOB-026: Monotonically advances the user's read marker for a conversation. */
  async markChatRead(payload: { conversationId: string; sequence: number }) {
    return this.execute<{ success: boolean }>(
      "/api/chat",
      {
        method: "POST",
        headers: { origin: this.baseUrl },
        body: JSON.stringify({
          action: "read",
          conversationId: payload.conversationId,
          sequence: payload.sequence,
        }),
      },
      { operation: "portal.chat.read" },
    )
  }

  /** MOB-026: Reports delivered sequence receipts for conversations. */
  async markChatDelivered(receipts: Array<{ conversationId: string; sequence: number }>) {
    return this.execute<{ success: boolean }>(
      "/api/chat",
      {
        method: "POST",
        headers: { origin: this.baseUrl },
        body: JSON.stringify({
          action: "delivered",
          receipts,
        }),
      },
      { operation: "portal.chat.delivered" },
    )
  }

  getPortalEventsUrl(): string {
    return `${this.baseUrl}/api/portal/events`
  }

  /** MOB-027: Fetches customer user profile, company legal & contact details, and operations stats. */
  async getPortalProfile() {
    return this.execute<Record<string, unknown>>(
      "/api/portal/profile",
      { method: "GET" },
      { operation: "portal.profile.get" },
    )
  }

  /** MOB-028: Changes password after verifying `currentPassword` on server (`POST /api/auth/change-password`). */
  async changePassword(payload: { currentPassword: string; newPassword: string }) {
    return this.execute<{ success: boolean; message?: string }>(
      "/api/auth/change-password",
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
      { operation: "auth.changePassword", isFinancialDecision: true },
    )
  }

  /**
   * MOB-028: Updates email or WhatsApp contact channel (`POST /api/auth/update-contact`).
   * Enforces single-number uniqueness (409) and invalidates ONLY the modified channel's verification.
   */
  async updateContactChannel(payload: { channel: "email" | "whatsapp"; newValue: string }) {
    return this.execute<{
      success: boolean
      channel: "email" | "whatsapp"
      newValue: string
      emailVerified?: boolean
      whatsappVerified?: boolean
      message?: string
      expiresInSeconds?: number
    }>(
      "/api/auth/update-contact",
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
      { operation: "auth.updateContact" },
    )
  }

  /**
   * MOB-027: Updates ONLY modified allowed profile/company fields (`PUT /api/portal/profile`).
   * Never sends unmodified fields or company phone as fallback for empty user phone.
   */
  async updatePortalProfile(patch: Record<string, unknown>) {
    return this.execute<{
      success: boolean
      message?: string
      user?: Record<string, unknown>
      customer?: Record<string, unknown> | null
    }>(
      "/api/portal/profile",
      {
        method: "PUT",
        body: JSON.stringify(patch),
      },
      { operation: "portal.profile.update" },
    )
  }

  /**
   * MOB-027: Uploads user profile avatar (`POST /api/portal/profile/avatar`) as multipart `file`.
   * Strictly JPG, PNG, or WEBP up to 2 MB; failure NEVER mutates profile form fields.
   */
  async uploadPortalAvatar(
    file: {
      uri: string
      name: string
      mimeType: string
      sizeBytes: number
      blob?: Blob | Uint8Array
    },
    isRetryAfterRefresh = false,
  ): Promise<{ avatarUrl: string }> {
    const form = new FormData()
    if (file.blob !== undefined) {
      const part =
        typeof File !== "undefined"
          ? new File(
              [file.blob instanceof Uint8Array ? (file.blob as BlobPart) : file.blob],
              file.name,
              { type: file.mimeType },
            )
          : file.blob instanceof Blob
            ? file.blob
            : new Blob([file.blob as BlobPart], { type: file.mimeType })
      form.append("file", part, file.name)
    } else if (file.uri.startsWith("blob:") && typeof fetch === "function") {
      const blobRes = await fetch(file.uri)
      const rawBlob = await blobRes.blob()
      const part =
        typeof File !== "undefined"
          ? new File([rawBlob], file.name, { type: file.mimeType })
          : rawBlob
      form.append("file", part, file.name)
    } else {
      form.append(
        "file",
        { uri: file.uri, name: file.name, type: file.mimeType } as unknown as Blob,
      )
    }

    const token = await this.getAuthToken()
    const headers: Record<string, string> = {
      accept: "application/json",
      origin: this.baseUrl,
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    }

    const signal = this.scopeGuard.getSignal()
    let response: Response
    try {
      response = await this.fetchImpl(`${this.baseUrl}/api/portal/profile/avatar`, {
        method: "POST",
        credentials: "include",
        body: form,
        ...(signal ? { signal } : {}),
        headers,
      })
    } catch (error) {
      throw classifyTransportError(error, {
        operation: "portal.profile.avatar",
        isIdempotent: false,
      })
    }

    if (response.status === 401 && !isRetryAfterRefresh) {
      const refreshed = await this.scopeGuard.runSingleFlightRefresh(() => this.refreshSession())
      if (refreshed) {
        return this.uploadPortalAvatar(file, true)
      }
    }

    let body: unknown = null
    try {
      body = await response.json()
    } catch {
      body = null
    }

    if (!response.ok) {
      throw classifyHttpError(response.status, body, response.headers.get("retry-after"), {
        operation: "portal.profile.avatar",
        isIdempotent: false,
      })
    }

    const rec = body && typeof body === "object" ? (body as Record<string, unknown>) : null
    if (!rec || typeof rec.avatarUrl !== "string" || !rec.avatarUrl.trim()) {
      throw new NileLinkApiError({
        code: "server_error",
        serverMessage: "Server did not return avatarUrl",
        httpStatus: response.status,
        retryable: true,
        allowAutoRetry: false,
        operation: "portal.profile.avatar",
      })
    }
    return { avatarUrl: rec.avatarUrl.trim() }
  }

  async getAdminOverview() {
    return this.execute<Record<string, unknown>>(
      "/api/admin/overview",
      { method: "GET" },
      { operation: "admin.overview" },
    )
  }

  /** MOB-030: Fetches staff operational analytics counters (`GET /api/admin/analytics/overview`). */
  async getAdminAnalyticsOverview() {
    return this.execute<Record<string, unknown>>(
      "/api/admin/analytics/overview",
      { method: "GET" },
      { operation: "admin.analytics.overview" },
    )
  }

  /** MOB-031: Fetches staff requests queue with live search, status, customer, and assignee filters. */
  async listAdminRequests(
    params?: {
      status?: string
      q?: string
      customerId?: string
      assignedStaffId?: string
      page?: number
      limit?: number
    },
    signal?: AbortSignal,
  ) {
    const query = new URLSearchParams()
    if (params?.status && params.status !== "all") query.set("status", params.status)
    if (params?.q?.trim()) query.set("q", params.q.trim())
    if (params?.customerId && params.customerId !== "all") query.set("customerId", params.customerId)
    if (params?.assignedStaffId && params.assignedStaffId !== "all") {
      query.set("assignedStaffId", params.assignedStaffId)
    }
    if (params?.page) query.set("page", String(params.page))
    if (params?.limit) query.set("limit", String(params.limit))
    const suffix = query.toString() ? `?${query.toString()}` : ""
    return this.execute<Record<string, unknown>>(
      `/api/admin/requests${suffix}`,
      { method: "GET", ...(signal ? { signal } : {}) },
      { operation: "admin.requests.list" },
    )
  }

  /** MOB-031: Fetches full staff request detail (`GET /api/admin/requests/{id}`). */
  async getAdminRequestDetail(requestId: string) {
    return this.execute<Record<string, unknown>>(
      `/api/admin/requests/${encodeURIComponent(requestId)}`,
      { method: "GET" },
      { operation: "admin.requests.detail" },
    )
  }

  /** MOB-031: Fetches ordered services, locks & stage tracking (`GET /api/admin/requests/{id}/tracking`). */
  async getAdminRequestTracking(requestId: string) {
    return this.execute<Record<string, unknown>>(
      `/api/admin/requests/${encodeURIComponent(requestId)}/tracking`,
      { method: "GET" },
      { operation: "admin.requests.tracking" },
    )
  }

  /**
   * MOB-032: Updates a service execution stage (`PUT /api/admin/requests/{id}/tracking`)
   * with separate customer-facing & internal team notes plus `Idempotency-Key` deduplication.
   * Server enforces service lock order, revision 409 conflict, and staff permissions.
   */
  async updateAdminRequestTrackingStage(
    requestId: string,
    payload: {
      serviceId: string
      stageKey: string
      status: "not_started" | "in_progress" | "completed"
      revision: number
      customerNote?: string
      internalNote?: string
      staffNote?: string
    },
    idempotencyKey?: string,
  ) {
    const bodyPayload: Record<string, unknown> = {
      serviceId: payload.serviceId,
      stageKey: payload.stageKey,
      status: payload.status,
      revision: payload.revision,
    }
    if (payload.customerNote !== undefined || payload.internalNote !== undefined) {
      bodyPayload.customerNote = payload.customerNote ?? ""
      bodyPayload.internalNote = payload.internalNote ?? ""
    } else {
      bodyPayload.staffNote = payload.staffNote ?? ""
    }
    return this.execute<{
      success?: boolean
      changed?: boolean
      replayed?: boolean
      eventId?: string | null
      revision?: number
    }>(
      `/api/admin/requests/${encodeURIComponent(requestId)}/tracking`,
      {
        method: "PUT",
        headers: idempotencyKey ? { "Idempotency-Key": idempotencyKey } : undefined,
        body: JSON.stringify(bodyPayload),
      },
      { operation: "admin.requests.tracking.update", isFinancialDecision: true },
    )
  }

  /** MOB-033: Builds the full authorized inline preview URL for staff/customer document inspection. */
  getAuthorizedDocumentPreviewUrl(documentId: string): string {
    return `${this.baseUrl}/api/portal/documents/${encodeURIComponent(documentId.trim())}/download?view=inline`
  }

  /** MOB-033: Fetches pending staff document review queue (`GET /api/admin/documents/review`). */
  async listAdminReviewDocuments(params?: { category?: string; search?: string }) {
    const query = new URLSearchParams()
    if (params?.category && params.category !== "all") query.set("category", params.category)
    if (params?.search?.trim()) query.set("search", params.search.trim())
    const suffix = query.toString() ? `?${query.toString()}` : ""
    return this.execute<Record<string, unknown>>(
      `/api/admin/documents/review${suffix}`,
      { method: "GET" },
      { operation: "admin.documents.review.list" },
    )
  }

  /**
   * MOB-033: Approves or rejects a document (`POST /api/admin/documents/{id}/verify`)
   * with `revision` conflict protection and separated `rejectionReason` vs internal `reviewNotes`.
   */
  async verifyAdminDocument(
    documentId: string,
    payload: {
      status: "approved" | "rejected" | "pending_review"
      title?: string
      category?: string
      startDate?: string | null
      expiryDate?: string | null
      rejectionReason?: string | null
      reviewNotes?: string | null
      revision?: number
    },
  ) {
    return this.execute<{
      success?: boolean
      message?: string
      document?: Record<string, unknown>
      customerHealth?: { status?: string; reason?: string } | null
    }>(
      `/api/admin/documents/${encodeURIComponent(documentId)}/verify`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
      { operation: "admin.documents.verify", isFinancialDecision: true },
    )
  }

  /** MOB-034: Fetches staff customers directory (`GET /api/admin/customers`) with optional status & search. */
  async listAdminCustomers(
    params?: { search?: string; status?: string },
    signal?: AbortSignal,
  ) {
    const query = new URLSearchParams()
    if (params?.search?.trim()) query.set("search", params.search.trim())
    if (params?.status && params.status !== "all") query.set("status", params.status)
    const suffix = query.toString() ? `?${query.toString()}` : ""
    return this.execute<Record<string, unknown>>(
      `/api/admin/customers${suffix}`,
      { method: "GET", ...(signal ? { signal } : {}) },
      { operation: "admin.customers.list" },
    )
  }

  /** MOB-034: Lightweight bounded search (`GET /api/admin/customers/search?q=...`, max 30 results). */
  async searchAdminCustomers(q: string, signal?: AbortSignal) {
    const suffix = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""
    return this.execute<Record<string, unknown>>(
      `/api/admin/customers/search${suffix}`,
      { method: "GET", ...(signal ? { signal } : {}) },
      { operation: "admin.customers.search" },
    )
  }

  /** MOB-034: Fetches single customer company context with separated primary admin & sub-accounts (`GET /api/admin/customers/{id}`). */
  async getAdminCustomerDetail(customerId: string, signal?: AbortSignal) {
    return this.execute<Record<string, unknown>>(
      `/api/admin/customers/${encodeURIComponent(customerId)}`,
      { method: "GET", ...(signal ? { signal } : {}) },
      { operation: "admin.customers.detail" },
    )
  }

  /** MOB-035: Fetches existing quotation for a request (`GET /api/admin/quotes?requestId=...`) — used for prefill & disconnect check-before-retry! */
  async getAdminQuoteForRequest(requestId: string) {
    return this.execute<{
      success?: boolean
      quote?: Record<string, unknown> | null
      items?: Record<string, unknown>[]
    }>(
      `/api/admin/quotes?requestId=${encodeURIComponent(requestId)}`,
      { method: "GET" },
      { operation: "admin.quotes.getByRequest" },
    )
  }

  /**
   * MOB-035: Creates/updates a Draft (`status: "draft"`) or Publishes (`status: "sent"`)
   * a quotation (`POST /api/admin/quotes`) with `Idempotency-Key` and server-computed total.
   */
  async saveAdminQuote(
    payload: {
      requestId: string
      customerId: string
      quoteId?: string
      status: "draft" | "sent"
      currency: string
      validUntil: string
      notes?: string
      reusableAgreement?: boolean
      items: Array<{
        requestServiceId?: string
        serviceKey: string
        basePrice: number
        additionalCharges: number
        discount: number
        finalPrice: number
        note?: string
      }>
    },
    idempotencyKey?: string,
  ) {
    return this.execute<{
      success?: boolean
      replayed?: boolean
      quote?: Record<string, unknown>
    }>(
      "/api/admin/quotes",
      {
        method: "POST",
        headers: idempotencyKey ? { "Idempotency-Key": idempotencyKey } : undefined,
        body: JSON.stringify(payload),
      },
      { operation: "admin.quotes.save", isFinancialDecision: true },
    )
  }

  async registerDevice(payload: {
    deviceId: string
    platform: "android" | "ios"
    pushToken: string
    appVersion?: string
    channelVersion: number
    notificationsEnabled: boolean
    soundEnabled: boolean
    soundPreference: SoundChoice
    locale: AppLocale
  }): Promise<{ success: boolean }> {
    return this.execute<{ success: boolean }>(
      "/api/mobile/devices",
      { method: "POST", body: JSON.stringify(payload) },
      { operation: "mobile.devices.register" },
    )
  }

  async revokeDevice(payload: { deviceId?: string; pushToken?: string }): Promise<{ success: boolean }> {
    return this.execute<{ success: boolean }>(
      "/api/mobile/devices",
      { method: "DELETE", body: JSON.stringify(payload) },
      { operation: "mobile.devices.revoke", skipSessionRefresh: true, skipScopeSignal: true },
    )
  }

  async syncNotificationPreferences(payload: {
    deviceId?: string
    notificationsEnabled?: boolean
    soundEnabled?: boolean
    soundPreference?: SoundChoice
    locale?: AppLocale
  }): Promise<{ success: boolean }> {
    return this.execute<{ success: boolean }>(
      "/api/mobile/notification-preferences",
      { method: "PUT", body: JSON.stringify(payload) },
      { operation: "mobile.preferences.sync" },
    )
  }

  /** MOB-009: Submit public guest quick quote (`POST /api/quick-quote`) with RFC 4122 UUID v4 Idempotency-Key. */
  async submitGuestQuickQuote(
    payload: {
      from: string
      to: string
      shipmentType: string
      phone: string
      fullName?: string
      email?: string
      cargo?: string
    },
    idempotencyUuidV4: string,
  ): Promise<{ success: boolean; code?: string; fields?: string[] }> {
    return this.execute<{ success: boolean; code?: string; fields?: string[] }>(
      "/api/quick-quote",
      {
        method: "POST",
        credentials: "omit",
        headers: {
          "Idempotency-Key": idempotencyUuidV4,
        },
        body: JSON.stringify(payload),
      },
      {
        operation: "guest.quickQuote.submit",
        skipSessionRefresh: true,
        skipScopeSignal: true,
      },
    )
  }

  /** MOB-012: Read independent email & WhatsApp verification status (`GET /api/auth/verification-status`). */
  async getVerificationStatus(): Promise<{
    success: boolean
    email: string
    phone: string
    emailVerified: boolean
    whatsappVerified: boolean
    firstName: string
    lastName: string
  }> {
    return this.execute(
      "/api/auth/verification-status",
      { method: "GET" },
      { operation: "auth.verificationStatus" },
    )
  }

  /** MOB-012: Dispatch independent verification OTP for `email` or `whatsapp` (`POST /api/auth/send-otp`). */
  async sendVerificationOtp(channel: "email" | "whatsapp"): Promise<{
    success: boolean
    channel: "email" | "whatsapp"
    manual?: boolean
    message?: string
    expiresInSeconds?: number
  }> {
    return this.execute(
      "/api/auth/send-otp",
      { method: "POST", body: JSON.stringify({ channel }) },
      { operation: `auth.sendOtp.${channel}` },
    )
  }

  /** MOB-012: Verify independent channel code (`POST /api/auth/verify-otp`). */
  async verifyChannelOtp(payload: {
    channel: "email" | "whatsapp"
    code: string
  }): Promise<{
    success: boolean
    channel: "email" | "whatsapp"
    message?: string
    emailVerified: boolean
    whatsappVerified: boolean
    allVerified?: boolean
    isFullyVerified?: boolean
  }> {
    return this.execute(
      "/api/auth/verify-otp",
      { method: "POST", body: JSON.stringify(payload) },
      { operation: `auth.verifyOtp.${payload.channel}` },
    )
  }

  /** MOB-011: Register new company + customer_admin account via `POST /api/auth/register` ONCE. */
  async registerCompanyAccount(payload: {
    firstName: string
    lastName: string
    username?: string
    email: string
    password: string
    confirmPassword: string
    phone: string
    companyName: string
    commercialRegisterNumber: string
    taxCardNumber: string
    industry: string
    country: string
    city: string
  }): Promise<{
    success: boolean
    message?: string
    verificationEmailSent?: boolean
    user?: {
      id: string
      email: string
      username?: string
      role: "customer_admin" | "customer"
      firstName: string
      lastName: string
      phone?: string
      customerId: string | null
      companyName?: string
      accountStatus?: string
      emailVerified?: boolean
      whatsappVerified?: boolean
    }
  }> {
    return this.execute(
      "/api/auth/register",
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
      {
        operation: "auth.register",
        skipSessionRefresh: true,
        skipScopeSignal: true,
      },
    )
  }

  /** MOB-010: Public limited shipment tracking (`POST /api/public/track`) — strictly never calls `/api/portal/shipments`. */
  async trackPublicShipment(payload: {
    reference: string
    verification: string
  }): Promise<{ ok: boolean; tracking?: unknown; code?: string; retryAfterSeconds?: number }> {
    return this.execute<{
      ok: boolean
      tracking?: unknown
      code?: string
      retryAfterSeconds?: number
    }>(
      "/api/public/track",
      {
        method: "POST",
        credentials: "omit",
        body: JSON.stringify(payload),
      },
      {
        operation: "guest.track.lookup",
        skipSessionRefresh: true,
        skipScopeSignal: true,
      },
    )
  }

  /**
   * MOB-042 & MOB-060: Team Accounting — Overview KPIs & 4 categories unified with
   * live website v1.0 `GET /api/admin/ledger/accounts` (strictly single-currency, zero mixing).
   */
  async getAdminAccountingOverview(params: {
    month?: string
    currency?: "EGP" | "USD" | "EUR"
  } = {}): Promise<Record<string, unknown>> {
    const month = params.month || new Date().toISOString().slice(0, 7)
    const currency = params.currency || "EGP"
    const allAccounts: WebsiteLedgerAccountRow[] = []
    let totalsByCurrency: Record<string, number> | undefined
    let offset = 0

    for (let page = 0; page < 20; page += 1) {
      const qs = new URLSearchParams({
        month,
        archived: "0",
        offset: String(offset),
      })
      const batch = await this.execute<WebsiteLedgerAccountsResponse>(
        `/api/admin/ledger/accounts?${qs.toString()}`,
        { method: "GET" },
        { operation: "admin.ledger.overview" },
      )
      if (Array.isArray(batch.accounts)) {
        allAccounts.push(...batch.accounts)
      }
      if (batch.totalsByCurrency && !totalsByCurrency) {
        totalsByCurrency = batch.totalsByCurrency
      }
      if (typeof batch.nextOffset === "number" && batch.nextOffset > offset) {
        offset = batch.nextOffset
      } else {
        break
      }
    }

    const overview = adaptWebsiteAccountsToOverview(
      { accounts: allAccounts, totalsByCurrency },
      { monthKey: month, currency, userRole: this.scopeGuard.getScope()?.role },
    )
    return overview as unknown as Record<string, unknown>
  }

  /**
   * MOB-042 & MOB-060: Team Accounting — Directory of authorized accounts unified with
   * live website v1.0 `GET /api/admin/ledger/accounts`.
   */
  async listAdminAccountingAccounts(params: {
    category?: "suppliers" | "carriers" | "brokers" | "customers"
    month?: string
    q?: string
    includeArchived?: boolean
  } = {}): Promise<Record<string, unknown>> {
    const fetchSlice = async (archivedFlag: "0" | "1") => {
      const qs = new URLSearchParams({
        archived: archivedFlag,
        offset: "0",
      })
      if (params.category) qs.set("role", categoryToWebsiteLedgerRole(params.category))
      if (params.month) qs.set("month", params.month)
      if (params.q) qs.set("q", params.q)
      const res = await this.execute<WebsiteLedgerAccountsResponse>(
        `/api/admin/ledger/accounts?${qs.toString()}`,
        { method: "GET" },
        { operation: "admin.ledger.accounts.list" },
      )
      return Array.isArray(res.accounts) ? res.accounts : []
    }

    const activeRows = await fetchSlice("0")
    const archivedRows = params.includeArchived ? await fetchSlice("1") : []
    const mergedMap = new Map<string, WebsiteLedgerAccountRow>()
    for (const row of [...activeRows, ...archivedRows]) {
      mergedMap.set(row.id, row)
    }

    return {
      accounts: Array.from(mergedMap.values()).map(mapWebsiteAccountToMobileItem),
    }
  }

  /**
   * MOB-042 & MOB-060: Team Accounting — Admin create account unified with
   * live website v1.0 `POST /api/admin/ledger/accounts` (minor units + discriminated identity).
   */
  async createAdminAccountingAccount(payload: {
    category: "suppliers" | "carriers" | "brokers" | "customers"
    name: string
    nameEn?: string
    code?: string
    defaultCurrency: "EGP" | "USD" | "EUR"
    monthKey?: string
    openingBalances?: { EGP?: number; USD?: number; EUR?: number }
    customerId?: string
    partyId?: string
    notes?: string
  }): Promise<Record<string, unknown>> {
    const openingMajor = payload.openingBalances?.[payload.defaultCurrency] ?? 0
    const body = buildWebsiteCreateAccountPayload({
      category: payload.category,
      name: payload.name,
      defaultCurrency: payload.defaultCurrency,
      monthKey: payload.monthKey || new Date().toISOString().slice(0, 7),
      openingMajor,
      customerId: payload.customerId,
      partyId: payload.partyId,
      notes: payload.notes,
    })
    return this.execute<Record<string, unknown>>(
      "/api/admin/ledger/accounts",
      {
        method: "POST",
        body: JSON.stringify(body),
      },
      {
        operation: "admin.ledger.accounts.create",
        isFinancialDecision: true,
        skipSessionRefresh: true,
      },
    )
  }

  /**
   * MOB-042 & MOB-060: Team Accounting — Account statement + period summary unified with
   * live website v1.0 `GET /api/admin/ledger/accounts/:id/statement` & `.../periods`.
   * Strictly separates filtered statement net from full-month period closing balance!
   */
  async getAdminAccountingStatement(
    accountId: string,
    params: {
      month?: string
      currency?: "EGP" | "USD" | "EUR"
      type?: string
      direction?: string
      q?: string
      accountMeta?: WebsiteLedgerAccountRow | null
    } = {},
  ): Promise<UnifiedAccountingStatementPayload> {
    const month = params.month || new Date().toISOString().slice(0, 7)
    const bounds = getMonthDateBounds(month)
    const stmtQs = new URLSearchParams({
      from: bounds.from,
      through: bounds.through,
      sort: "oldest",
      page: "1",
    })
    if (params.q && params.q.trim()) stmtQs.set("search", params.q.trim())

    const encodedId = encodeURIComponent(accountId)
    const [statement, period] = await Promise.all([
      this.execute<WebsiteLedgerStatementResponse>(
        `/api/admin/ledger/accounts/${encodedId}/statement?${stmtQs.toString()}`,
        { method: "GET" },
        { operation: "admin.ledger.statement" },
      ),
      this.execute<WebsiteLedgerPeriodPreviewResponse>(
        `/api/admin/ledger/accounts/${encodedId}/periods?month=${encodeURIComponent(month)}`,
        { method: "GET" },
        { operation: "admin.ledger.periods.preview" },
      ).catch((err) => {
        if (err instanceof NileLinkApiError && err.httpStatus === 404) return null
        throw err
      }),
    ])

    return adaptWebsiteStatementAndPeriod({
      accountId,
      monthKey: month,
      accountMeta: params.accountMeta ?? null,
      statement,
      period,
      baseUrl: this.baseUrl,
      userRole: this.scopeGuard.getScope()?.role,
    })
  }

  /**
   * MOB-042 & MOB-060: Team Accounting — Post entry / broker charge / voucher / carrier invoice
   * unified with live website v1.0 `POST /api/admin/ledger/accounts/:id/entries` (JSON or multipart PDF).
   * Uses stable `requestKey` idempotency and disables silent auto-retry on network drop (`isFinancialDecision: true`).
   */
  async createAdminAccountingEntry(
    accountId: string,
    payload: Record<string, unknown>,
    idempotencyKey?: string,
  ): Promise<Record<string, unknown>> {
    const requestKey =
      (typeof payload.requestKey === "string" && payload.requestKey.trim()) ||
      (idempotencyKey && idempotencyKey.trim()) ||
      `mob-${accountId.slice(0, 12)}-${Date.now()}`

    const websitePayload = buildWebsiteLedgerPostingPayload({
      requestKey,
      category:
        payload.category === "suppliers" ||
        payload.category === "carriers" ||
        payload.category === "brokers" ||
        payload.category === "customers"
          ? payload.category
          : undefined,
      accountCurrency:
        payload.accountCurrency === "EGP" ||
        payload.accountCurrency === "USD" ||
        payload.accountCurrency === "EUR"
          ? payload.accountCurrency
          : undefined,
      entryKind: (payload.entryKind as MobileCreateEntryAdapterInput["entryKind"]) ?? "payable",
      customTypeName: typeof payload.customTypeName === "string" ? payload.customTypeName : undefined,
      brokerClass:
        payload.brokerClass === "expense" || payload.brokerClass === "advance"
          ? payload.brokerClass
          : null,
      direction: payload.direction === "due_to_us" ? "due_to_us" : "due_by_us",
      amount: typeof payload.amount === "number" ? payload.amount : Number(payload.amount ?? 0),
      currency:
        payload.currency === "USD" || payload.currency === "EUR" ? payload.currency : "EGP",
      entryDate: typeof payload.entryDate === "string" ? payload.entryDate : new Date().toISOString().slice(0, 10),
      reference: typeof payload.reference === "string" ? payload.reference : undefined,
      shipmentId: typeof payload.shipmentId === "string" ? payload.shipmentId : undefined,
      driveDocumentId: typeof payload.driveDocumentId === "string" ? payload.driveDocumentId : undefined,
      description: typeof payload.description === "string" ? payload.description : undefined,
      applyCustomsConversion: Boolean(payload.applyCustomsConversion),
      customsRateId:
        typeof payload.customsRateId === "string" || typeof payload.customsRateId === "number"
          ? payload.customsRateId
          : null,
      dueDate: typeof payload.dueDate === "string" ? payload.dueDate : undefined,
      billOfLading: typeof payload.billOfLading === "string" ? payload.billOfLading : undefined,
      containers: Array.isArray(payload.containers)
        ? payload.containers.filter((c): c is string => typeof c === "string")
        : undefined,
    })

    const encodedId = encodeURIComponent(accountId)
    const rawPdf =
      payload.carrierPdf && typeof payload.carrierPdf === "object"
        ? (payload.carrierPdf as { fileName?: string; base64Content?: string; mimeType?: string })
        : null

    if (rawPdf && rawPdf.base64Content && websitePayload.carrierInvoice && typeof FormData !== "undefined") {
      const form = new FormData()
      form.append("entry", JSON.stringify(websitePayload))
      const binary =
        typeof Buffer !== "undefined"
          ? Uint8Array.from(Buffer.from(rawPdf.base64Content, "base64"))
          : Uint8Array.from(atob(rawPdf.base64Content), (c) => c.charCodeAt(0))
      const pdfBlob =
        typeof File !== "undefined"
          ? new File([binary], rawPdf.fileName || "carrier-invoice.pdf", {
              type: "application/pdf",
            })
          : new Blob([binary], { type: "application/pdf" })
      form.append("pdf", pdfBlob, rawPdf.fileName || "carrier-invoice.pdf")

      return this.execute<Record<string, unknown>>(
        `/api/admin/ledger/accounts/${encodedId}/entries`,
        {
          method: "POST",
          headers: { "Idempotency-Key": requestKey },
          body: form,
        },
        {
          operation: "admin.ledger.entry.create",
          isFinancialDecision: true,
          skipSessionRefresh: true,
        },
      )
    }

    return this.execute<Record<string, unknown>>(
      `/api/admin/ledger/accounts/${encodedId}/entries`,
      {
        method: "POST",
        headers: { "Idempotency-Key": requestKey },
        body: JSON.stringify(websitePayload),
      },
      {
        operation: "admin.ledger.entry.create",
        isFinancialDecision: true,
        skipSessionRefresh: true,
      },
    )
  }

  /**
   * MOB-042 & MOB-060: Official customs FX rates unified with live website v1.0
   * `GET /api/admin/ledger/currencies?currency=USD|EUR&date=YYYY-MM-DD`.
   */
  async getAdminAccountingExchangeRates(preview?: {
    currency: "EGP" | "USD" | "EUR"
    date: string
    amount: number
  }): Promise<Record<string, unknown>> {
    const queryDate = preview?.date || new Date().toISOString().slice(0, 10)
    const currenciesToQuery: readonly ("USD" | "EUR")[] =
      preview && (preview.currency === "USD" || preview.currency === "EUR")
        ? [preview.currency]
        : ["USD", "EUR"]

    const results = await Promise.all(
      currenciesToQuery.map((cur) =>
        this.execute<{ rate?: WebsiteCustomsRateRow | null }>(
          `/api/admin/ledger/currencies?currency=${cur}&date=${encodeURIComponent(queryDate)}`,
          { method: "GET" },
          { operation: "admin.ledger.currencies.get" },
        ).catch((err) => {
          if (err instanceof NileLinkApiError && err.httpStatus === 404) return { rate: null }
          throw err
        }),
      ),
    )

    const rates = results
      .map((r) => mapWebsiteCustomsRateToMobile(r.rate))
      .filter((item): item is NonNullable<typeof item> => item !== null)
    return { rates }
  }

  /**
   * MOB-042 & MOB-060: Admin record official customs FX rate unified with
   * live website v1.0 `POST /api/admin/ledger/currencies`.
   */
  async createAdminAccountingExchangeRate(payload: {
    currency: "USD" | "EUR"
    rateToEgp: number
    effectiveDate: string
    validThrough?: string
    source: string
    referenceNote?: string
  }): Promise<Record<string, unknown>> {
    const validThrough = payload.validThrough || `${payload.effectiveDate.slice(0, 4)}-12-31`
    return this.execute<Record<string, unknown>>(
      "/api/admin/ledger/currencies",
      {
        method: "POST",
        body: JSON.stringify({
          action: "rate",
          currency: payload.currency,
          effectiveDate: payload.effectiveDate,
          validThrough: validThrough < payload.effectiveDate ? payload.effectiveDate : validThrough,
          rate: formatWebsiteRateString(payload.rateToEgp),
          sourceUrl: normalizeOfficialCustomsSourceUrl(payload.source),
        }),
      },
      {
        operation: "admin.ledger.currencies.create",
        isFinancialDecision: true,
        skipSessionRefresh: true,
      },
    )
  }

  /**
   * MOB-042 & MOB-060: 3-step reconciled month close unified with live website v1.0
   * `POST /api/admin/ledger/accounts/:id/periods` (with optimistic `revision` & signed `statementMinor`).
   */
  async closeAdminAccountingMonth(
    accountId: string,
    payload: {
      monthKey: string
      currency: "EGP" | "USD" | "EUR"
      revision?: number
      recordedClosingBalance: number
      recordedDirection: "due_to_us" | "due_by_us" | "zero"
      zeroConfirmed?: boolean
      notes?: string
    },
  ): Promise<Record<string, unknown>> {
    const encodedId = encodeURIComponent(accountId)
    let revision = payload.revision
    if (typeof revision !== "number") {
      const preview = await this.execute<WebsiteLedgerPeriodPreviewResponse>(
        `/api/admin/ledger/accounts/${encodedId}/periods?month=${encodeURIComponent(payload.monthKey)}`,
        { method: "GET" },
        { operation: "admin.ledger.periods.preview" },
      )
      revision = preview.revision ?? 0
    }
    const body = buildWebsitePeriodClosePayload({
      monthKey: payload.monthKey,
      revision,
      recordedClosingBalance: payload.recordedClosingBalance,
      recordedDirection: payload.recordedDirection,
      notes: payload.notes,
    })
    return this.execute<Record<string, unknown>>(
      `/api/admin/ledger/accounts/${encodedId}/periods`,
      {
        method: "POST",
        body: JSON.stringify(body),
      },
      {
        operation: "admin.ledger.periods.close",
        isFinancialDecision: true,
        skipSessionRefresh: true,
      },
    )
  }

  /** MOB-060: Live voucher balances (`GET /api/admin/ledger/accounts/:id/vouchers`). */
  async getAdminAccountingVouchers(accountId: string): Promise<Record<string, unknown>> {
    return this.execute<Record<string, unknown>>(
      `/api/admin/ledger/accounts/${encodeURIComponent(accountId)}/vouchers`,
      { method: "GET" },
      { operation: "admin.ledger.vouchers" },
    )
  }

  /** MOB-060: Live mutual-account monthly settlement (`GET /api/admin/ledger/accounts/:id/settlement?month=...`). */
  async getAdminAccountingSettlement(
    accountId: string,
    month: string,
  ): Promise<Record<string, unknown>> {
    return this.execute<Record<string, unknown>>(
      `/api/admin/ledger/accounts/${encodeURIComponent(accountId)}/settlement?month=${encodeURIComponent(month)}`,
      { method: "GET" },
      { operation: "admin.ledger.settlement" },
    )
  }

  /** MOB-042 & MOB-060: Protected account report JSON (`GET /api/admin/ledger/accounts/:id/report`). */
  async getAdminAccountingReportJson(
    accountId: string,
    params: { month: string; currency?: "EGP" | "USD" | "EUR"; shipment?: string; scope?: "statement" | "month_close" },
  ): Promise<Record<string, unknown>> {
    const qs = new URLSearchParams({ month: params.month })
    if (params.shipment) qs.set("shipment", params.shipment)
    return this.execute<Record<string, unknown>>(
      `/api/admin/ledger/accounts/${encodeURIComponent(accountId)}/report?${qs.toString()}`,
      { method: "GET" },
      { operation: "admin.ledger.report.json" },
    )
  }

  /** MOB-042 & MOB-060: Protected English A4 PDF URL unified with live website `/periods/report` & `/export`. */
  getAdminAccountingReportPdfUrl(
    accountId: string,
    params: {
      month: string
      currency?: "EGP" | "USD" | "EUR"
      scope?: "statement" | "month_close"
      search?: string
      observedMinor?: number
      download?: boolean
    },
  ): string {
    return buildWebsiteReportPdfUrl(this.baseUrl, accountId, {
      month: params.month,
      scope: params.scope ?? "month_close",
      search: params.search,
      observedMinor: params.observedMinor,
      download: params.download,
    })
  }

  /** MOB-042 & MOB-060: Protected Carrier Invoice PDF URL unified with live website `/accounts/:id/carrier-invoices/:entryId/pdf`. */
  getAdminAccountingAttachmentUrl(
    accountId: string,
    entryId: string,
    download = false,
  ): string {
    return buildWebsiteCarrierPdfUrl(this.baseUrl, accountId, entryId, download)
  }

  /** MOB-040: Authenticated account deletion preflight (`GET /api/auth/account-deletion`). */
  async getAccountDeletionPreflight(): Promise<Record<string, unknown>> {
    return this.execute<Record<string, unknown>>(
      "/api/auth/account-deletion",
      { method: "GET" },
      { operation: "auth.accountDeletion.preflight" },
    )
  }

  /** MOB-040: Authenticated idempotent shared account deletion (`POST /api/auth/account-deletion`). */
  async submitAccountDeletion(
    payload: {
      currentPassword: string
      sourceChannel: "ios" | "android" | "web"
      transferAdminToUserId?: string
      nominatedSuccessorEmail?: string
      soleAdminClosureConfirmed?: boolean
    },
    idempotencyKey: string,
  ): Promise<Record<string, unknown>> {
    return this.execute<Record<string, unknown>>(
      "/api/auth/account-deletion",
      {
        method: "POST",
        headers: { "Idempotency-Key": idempotencyKey },
        body: JSON.stringify(payload),
      },
      { operation: "auth.accountDeletion.submit" },
    )
  }

  /** MOB-057: Public unauthenticated legal document URL (`/{locale}/{privacy-policy|terms|data-deletion}`). */
  getPublicLegalPageUrl(
    locale: "ar" | "en",
    page: "privacy-policy" | "terms" | "data-deletion",
  ): string {
    return `${this.baseUrl}/${locale}/${page}`
  }

  /** MOB-040 & MOB-057: Public unauthenticated Privacy Policy URL (`/{locale}/privacy-policy`). */
  getPublicPrivacyPolicyUrl(locale: "ar" | "en"): string {
    return this.getPublicLegalPageUrl(locale, "privacy-policy")
  }

  /** MOB-057: Public unauthenticated Terms of Use URL (`/{locale}/terms`). */
  getPublicTermsUrl(locale: "ar" | "en"): string {
    return this.getPublicLegalPageUrl(locale, "terms")
  }

  /** MOB-057: Public unauthenticated Data Deletion Instructions URL (`/{locale}/data-deletion`). */
  getPublicDataDeletionInstructionsUrl(locale: "ar" | "en"): string {
    return this.getPublicLegalPageUrl(locale, "data-deletion")
  }

  /** MOB-040: Public unauthenticated Web Account Deletion Execution URL (`/{locale}/delete-account`). */
  getPublicDeleteAccountUrl(locale: "ar" | "en"): string {
    return `${this.baseUrl}/${locale}/delete-account`
  }

  /** MOB-043: List employee sub-accounts for the main company account (`GET /api/portal/sub-accounts`). */
  async listPortalSubAccounts(): Promise<{ success?: boolean; subAccounts?: Record<string, unknown>[] }> {
    return this.execute<{ success?: boolean; subAccounts?: Record<string, unknown>[] }>(
      "/api/portal/sub-accounts",
      { method: "GET" },
      { operation: "portal.subAccounts.list" },
    )
  }

  /** MOB-043: Create a company employee sub-account (`POST /api/portal/sub-accounts`). Main company account only. */
  async createPortalSubAccount(payload: {
    firstName: string
    lastName: string
    email: string
    phone?: string
    jobTitle?: string
    password: string
    verifyNow?: boolean
  }): Promise<{ success?: boolean; subAccount?: Record<string, unknown> }> {
    if (this.scopeGuard.getScope()?.isSubAccount) {
      throw new NileLinkApiError({
        code: "forbidden",
        httpStatus: 403,
        serverMessage: "Only the main company account can manage employee sub-accounts",
        retryable: false,
        allowAutoRetry: false,
        operation: "portal.subAccounts.create",
      })
    }
    return this.execute<{ success?: boolean; subAccount?: Record<string, unknown> }>(
      "/api/portal/sub-accounts",
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
      {
        operation: "portal.subAccounts.create",
        idempotencyPayload: { email: payload.email.trim().toLowerCase() },
      },
    )
  }

  /** MOB-043: Verify/unverify/activate/suspend/update a company employee sub-account (`PATCH /api/portal/sub-accounts`). */
  async updatePortalSubAccount(payload: {
    subAccountId: string
    action: "verify" | "unverify" | "activate" | "suspend" | "update"
    firstName?: string
    lastName?: string
    phone?: string
    jobTitle?: string
  }): Promise<{ success?: boolean; subAccount?: Record<string, unknown> }> {
    if (this.scopeGuard.getScope()?.isSubAccount) {
      throw new NileLinkApiError({
        code: "forbidden",
        httpStatus: 403,
        serverMessage: "Only the main company account can manage employee sub-accounts",
        retryable: false,
        allowAutoRetry: false,
        operation: "portal.subAccounts.patch",
      })
    }
    return this.execute<{ success?: boolean; subAccount?: Record<string, unknown> }>(
      "/api/portal/sub-accounts",
      {
        method: "PATCH",
        body: JSON.stringify(payload),
      },
      {
        operation: "portal.subAccounts.patch",
        idempotencyPayload: payload,
      },
    )
  }

  /** MOB-043: Read-only Company WhatsApp inbox summary & membership probe (`GET /api/admin/whatsapp/conversations?summary=1`). */
  async getWhatsAppInboxSummary(): Promise<{ connected?: number; unread?: number }> {
    return this.execute<{ connected?: number; unread?: number }>(
      "/api/admin/whatsapp/conversations?summary=1",
      { method: "GET" },
      { operation: "admin.whatsapp.summary" },
    )
  }

  /** MOB-044: List Company WhatsApp conversations with server filter, search, and pagination (`GET /api/admin/whatsapp/conversations`). */
  async listWhatsAppConversations(
    params?: {
      filter?: "all" | "mine" | "unassigned" | "unread" | "waiting" | "closed"
      q?: string
      limit?: number
    },
    signal?: AbortSignal,
  ): Promise<Record<string, unknown>> {
    const query = new URLSearchParams()
    query.set("filter", params?.filter ?? "all")
    if (params?.q?.trim()) query.set("q", params.q.trim().slice(0, 100))
    if (params?.limit) query.set("limit", String(params.limit))
    return this.execute<Record<string, unknown>>(
      `/api/admin/whatsapp/conversations?${query.toString()}`,
      { method: "GET", ...(signal ? { signal } : {}) },
      { operation: "admin.whatsapp.conversations.list" },
    )
  }

  /** MOB-044: Read a single Company WhatsApp conversation & metadata (`GET /api/admin/whatsapp/conversations/{id}`). */
  async getWhatsAppConversation(
    conversationId: string,
    params?: { before?: number },
    signal?: AbortSignal,
  ): Promise<Record<string, unknown>> {
    const query = new URLSearchParams()
    if (params?.before) query.set("before", String(params.before))
    const suffix = query.toString() ? `?${query.toString()}` : ""
    return this.execute<Record<string, unknown>>(
      `/api/admin/whatsapp/conversations/${encodeURIComponent(conversationId)}${suffix}`,
      { method: "GET", ...(signal ? { signal } : {}) },
      { operation: "admin.whatsapp.conversations.detail" },
    )
  }

  /**
   * MOB-045: Mark a Company WhatsApp conversation read strictly for the authenticated user
   * (`POST /api/admin/whatsapp/conversations/{id}?last={lastMessageId}` with `x-nilelink-action: read`).
   * On native iOS/Android, approved Origin compatibility is attached automatically without altering Web CSRF.
   */
  async markWhatsAppConversationRead(
    conversationId: string,
    lastMessageId: number,
    signal?: AbortSignal,
  ): Promise<{ ok?: boolean }> {
    return this.execute<{ ok?: boolean }>(
      `/api/admin/whatsapp/conversations/${encodeURIComponent(conversationId)}?last=${encodeURIComponent(String(lastMessageId))}`,
      {
        method: "POST",
        headers: { "x-nilelink-action": "read" },
        ...(signal ? { signal } : {}),
      },
      { operation: "admin.whatsapp.conversations.markRead" },
    )
  }

  /**
   * MOB-046: Send a WhatsApp text reply (with optional quoted message `x-quote-id`),
   * server revision guard (`last`), and single-shot UUID (`key`).
   * Strictly sets `isFinancialDecision: true` so uncertain network/401/5xx outcomes
   * NEVER trigger an automatic retry that could duplicate customer WhatsApp messages!
   */
  async sendWhatsAppTextReply(params: {
    conversationId: string
    text: string
    key: string
    lastMessageId: number
    quoteMessageId?: number
  }): Promise<{ result?: string }> {
    const headers: Record<string, string> = {
      "x-nilelink-action": "reply",
      ...(params.quoteMessageId ? { "x-quote-id": String(params.quoteMessageId) } : {}),
    }
    return this.execute<{ result?: string }>(
      `/api/admin/whatsapp/conversations/${encodeURIComponent(params.conversationId)}`,
      {
        method: "POST",
        headers,
        body: JSON.stringify({
          text: params.text,
          key: params.key,
          last: params.lastMessageId,
        }),
      },
      {
        operation: "admin.whatsapp.conversations.reply",
        // Strictly disallow automatic retries on ambiguous/uncertain outcomes!
        isFinancialDecision: true,
        skipSessionRefresh: true,
      },
    )
  }

  /**
   * MOB-048: Build the authenticated Company WhatsApp audio playback endpoint
   * (`GET /api/admin/whatsapp/conversations/{id}?audio={messageId}`).
   */
  getWhatsAppAudioUrl(conversationId: string, messageId: number): string {
    return `${this.baseUrl}/api/admin/whatsapp/conversations/${encodeURIComponent(
      conversationId,
    )}?audio=${encodeURIComponent(String(messageId))}`
  }

  /**
   * MOB-049: Build the authenticated Company WhatsApp image/document media endpoint
   * (`GET /api/admin/whatsapp/conversations/{id}?media={messageId}`).
   */
  getWhatsAppMediaUrl(conversationId: string, messageId: number): string {
    return `${this.baseUrl}/api/admin/whatsapp/conversations/${encodeURIComponent(
      conversationId,
    )}?media=${encodeURIComponent(String(messageId))}`
  }

  /**
   * MOB-049 & MOB-061: Upload and send any server-accepted Company WhatsApp media attachment
   * (`image/jpeg|png` <= 5 MB, `video/mp4|3gpp` <= 16 MB, `image/webp` <= 100 KB,
   * `audio/mpeg|aac|amr` <= 4 MB, `application/pdf|text/plain|msword|ms-excel|ms-powerpoint|ooxml` <= 10 MB)
   * matching `lib/whatsapp/inbox.ts` (`0246d4e`) binary upload headers:
   * `Content-Type`, `x-filename`, `x-nilelink-action: reply`, `x-reply-key`, `x-reply-last`,
   * optional `x-quote-id`, and native approved `Origin`.
   * Supports real upload progress (`onProgress`) and `AbortSignal` cancellation.
   * Strictly disallows automatic retries on 401/5xx/network failure so files NEVER duplicate!
   */
  async sendWhatsAppAttachmentReply(params: {
    conversationId: string
    bytes: Uint8Array
    mimeType: string
    filename: string
    key: string
    lastMessageId: number
    quoteMessageId?: number
    signal?: AbortSignal
    onProgress?: (progress: { loaded: number; total: number; percent: number }) => void
  }): Promise<{ result?: string }> {
    const token = await this.getAuthToken()
    const originHeaders = buildMobileOriginCompatibilityHeaders({
      baseUrl: this.baseUrl,
      method: "POST",
      isNativeClient: this.isNativeClient,
    })
    const headers: Record<string, string> = {
      accept: "application/json",
      "content-type": params.mimeType,
      "x-filename": encodeURIComponent(params.filename),
      "x-nilelink-action": "reply",
      "x-reply-key": params.key,
      "x-reply-last": String(params.lastMessageId),
      ...originHeaders,
      ...(params.quoteMessageId ? { "x-quote-id": String(params.quoteMessageId) } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    }

    const url = `${this.baseUrl}/api/admin/whatsapp/conversations/${encodeURIComponent(
      params.conversationId,
    )}`
    const bodyBlob = new Blob([params.bytes as BlobPart], { type: params.mimeType })
    const totalBytes = params.bytes.byteLength

    // Use XHR for real byte-level upload progress ONLY when running with default fetch & XHR is available
    const canUseXhrProgress =
      Boolean(params.onProgress) &&
      this.fetchImpl === fetch &&
      typeof XMLHttpRequest !== "undefined"

    if (canUseXhrProgress) {
      return new Promise<{ result?: string }>((resolve, reject) => {
        if (params.signal?.aborted) {
          reject(
            classifyTransportError(Object.assign(new Error("Aborted"), { name: "AbortError" }), {
              operation: "admin.whatsapp.conversations.replyAttachment",
              isFinancialDecision: true,
            }),
          )
          return
        }
        const xhr = new XMLHttpRequest()
        xhr.open("POST", url, true)
        xhr.withCredentials = true
        for (const [k, v] of Object.entries(headers)) {
          xhr.setRequestHeader(k, v)
        }
        const scopeSignal = this.scopeGuard.getSignal()
        const onAbort = () => {
          try {
            xhr.abort()
          } catch {
            // Ignore abort errors
          }
        }
        params.signal?.addEventListener("abort", onAbort, { once: true })
        scopeSignal?.addEventListener("abort", onAbort, { once: true })

        xhr.upload.onprogress = (ev) => {
          const total = ev.lengthComputable && ev.total > 0 ? ev.total : totalBytes
          const loaded = Math.min(total, Math.max(0, ev.loaded))
          const percent = total > 0 ? Math.min(100, Math.round((loaded / total) * 100)) : 0
          params.onProgress?.({ loaded, total, percent })
        }

        const cleanup = () => {
          params.signal?.removeEventListener("abort", onAbort)
          scopeSignal?.removeEventListener("abort", onAbort)
        }

        xhr.onabort = () => {
          cleanup()
          reject(
            classifyTransportError(Object.assign(new Error("Aborted"), { name: "AbortError" }), {
              operation: "admin.whatsapp.conversations.replyAttachment",
              isFinancialDecision: true,
            }),
          )
        }
        xhr.onerror = () => {
          cleanup()
          reject(
            classifyTransportError(new Error("Network error during WhatsApp upload"), {
              operation: "admin.whatsapp.conversations.replyAttachment",
              isFinancialDecision: true,
            }),
          )
        }
        xhr.onload = () => {
          cleanup()
          let body: unknown = null
          try {
            body = xhr.responseText ? JSON.parse(xhr.responseText) : null
          } catch {
            body = null
          }
          if (xhr.status < 200 || xhr.status >= 300) {
            reject(
              classifyHttpError(xhr.status, body, xhr.getResponseHeader("retry-after"), {
                operation: "admin.whatsapp.conversations.replyAttachment",
                isFinancialDecision: true,
              }),
            )
            return
          }
          params.onProgress?.({ loaded: totalBytes, total: totalBytes, percent: 100 })
          resolve((body ?? { result: "unknown" }) as { result?: string })
        }
        xhr.send(bodyBlob)
      })
    }

    const scopeSignal = this.scopeGuard.getSignal()
    const effectiveSignal = params.signal ?? scopeSignal
    params.onProgress?.({ loaded: 0, total: totalBytes, percent: 0 })

    let response: Response
    try {
      response = await this.fetchImpl(url, {
        method: "POST",
        credentials: "include",
        headers,
        body: bodyBlob,
        ...(effectiveSignal ? { signal: effectiveSignal } : {}),
      })
    } catch (error) {
      throw classifyTransportError(error, {
        operation: "admin.whatsapp.conversations.replyAttachment",
        isFinancialDecision: true,
      })
    }

    let body: unknown = null
    try {
      body = await response.json()
    } catch {
      body = null
    }

    if (!response.ok) {
      throw classifyHttpError(response.status, body, response.headers.get("retry-after"), {
        operation: "admin.whatsapp.conversations.replyAttachment",
        isFinancialDecision: true,
      })
    }

    params.onProgress?.({ loaded: totalBytes, total: totalBytes, percent: 100 })
    return (body ?? { result: "unknown" }) as { result?: string }
  }

  /**
   * MOB-061: Authorized media download with real streaming byte progress and AbortSignal support.
   * Uses the staff session against `/api/admin/whatsapp/conversations/{id}?media|audio={messageId}`
   * without ever touching Meta tokens on the client!
   */
  async downloadWhatsAppMedia(params: {
    conversationId: string
    messageId: number
    queryKey?: "media" | "audio"
    signal?: AbortSignal
    onProgress?: (progress: { loaded: number; total: number; percent: number }) => void
  }): Promise<{ bytes: Uint8Array; contentType: string }> {
    const token = await this.getAuthToken()
    const headers: Record<string, string> = {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    }
    const url =
      params.queryKey === "audio"
        ? this.getWhatsAppAudioUrl(params.conversationId, params.messageId)
        : this.getWhatsAppMediaUrl(params.conversationId, params.messageId)

    const effectiveSignal = params.signal ?? this.scopeGuard.getSignal()
    let response: Response
    try {
      response = await this.fetchImpl(url, {
        method: "GET",
        credentials: "include",
        headers,
        ...(effectiveSignal ? { signal: effectiveSignal } : {}),
      })
    } catch (error) {
      throw classifyTransportError(error, {
        operation: "admin.whatsapp.conversations.media",
      })
    }

    if (!response.ok) {
      throw classifyHttpError(response.status, null, response.headers.get("retry-after"), {
        operation: "admin.whatsapp.conversations.media",
      })
    }

    const contentType =
      response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() ||
      "application/octet-stream"
    const contentLength = Number(response.headers.get("content-length") || 0)
    const knownTotal = Number.isFinite(contentLength) && contentLength > 0 ? contentLength : 0

    if (response.body && typeof response.body.getReader === "function") {
      const reader = response.body.getReader()
      const chunks: Uint8Array[] = []
      let loaded = 0
      while (true) {
        if (effectiveSignal?.aborted) {
          await reader.cancel().catch(() => {})
          throw classifyTransportError(Object.assign(new Error("Aborted"), { name: "AbortError" }), {
            operation: "admin.whatsapp.conversations.media",
          })
        }
        const { done, value } = await reader.read()
        if (done) break
        if (value) {
          chunks.push(value)
          loaded += value.byteLength
          const total = knownTotal || loaded
          params.onProgress?.({
            loaded,
            total,
            percent: total > 0 ? Math.min(100, Math.round((loaded / total) * 100)) : 0,
          })
        }
      }
      const merged = new Uint8Array(loaded)
      let offset = 0
      for (const chunk of chunks) {
        merged.set(chunk, offset)
        offset += chunk.byteLength
      }
      params.onProgress?.({ loaded, total: loaded, percent: 100 })
      return { bytes: merged, contentType }
    }

    const ab = await response.arrayBuffer()
    const bytes = new Uint8Array(ab)
    params.onProgress?.({ loaded: bytes.byteLength, total: bytes.byteLength, percent: 100 })
    return { bytes, contentType }
  }

  /**
   * MOB-048: Upload and send a Company WhatsApp voice note (`audio/ogg` Opus or `audio/mp4` AAC).
   * Strictly matches `lib/whatsapp/inbox.ts` binary upload headers (`Content-Type`,
   * `x-nilelink-action: reply`, `x-reply-key`, `x-reply-last`, optional `x-quote-id`, native `Origin`).
   * Strictly disallows automatic retries on 401/5xx/network failure so voice messages NEVER duplicate!
   */
  async sendWhatsAppVoiceReply(params: {
    conversationId: string
    audioBytes: Uint8Array
    mimeType: "audio/ogg" | "audio/mp4"
    key: string
    lastMessageId: number
    quoteMessageId?: number
  }): Promise<{ result?: string }> {
    const token = await this.getAuthToken()
    const originHeaders = buildMobileOriginCompatibilityHeaders({
      baseUrl: this.baseUrl,
      method: "POST",
      isNativeClient: this.isNativeClient,
    })
    const headers: Record<string, string> = {
      accept: "application/json",
      "content-type": params.mimeType,
      "x-nilelink-action": "reply",
      "x-reply-key": params.key,
      "x-reply-last": String(params.lastMessageId),
      ...originHeaders,
      ...(params.quoteMessageId ? { "x-quote-id": String(params.quoteMessageId) } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    }

    const effectiveSignal = this.scopeGuard.getSignal()
    const bodyBlob = new Blob([params.audioBytes as BlobPart], { type: params.mimeType })

    let response: Response
    try {
      response = await this.fetchImpl(
        `${this.baseUrl}/api/admin/whatsapp/conversations/${encodeURIComponent(params.conversationId)}`,
        {
          method: "POST",
          credentials: "include",
          headers,
          body: bodyBlob,
          ...(effectiveSignal ? { signal: effectiveSignal } : {}),
        },
      )
    } catch (error) {
      throw classifyTransportError(error, {
        operation: "admin.whatsapp.conversations.replyVoice",
        isFinancialDecision: true,
      })
    }

    let body: unknown = null
    try {
      body = await response.json()
    } catch {
      body = null
    }

    if (!response.ok) {
      throw classifyHttpError(response.status, body, response.headers.get("retry-after"), {
        operation: "admin.whatsapp.conversations.replyVoice",
        isFinancialDecision: true,
      })
    }

    return (body ?? { result: "unknown" }) as { result?: string }
  }

  /**
   * MOB-050: Hide a WhatsApp message strictly for the authenticated staff member's own view
   * (`POST /api/admin/whatsapp/conversations/{id}?message={messageId}` with `x-nilelink-action: hide`).
   * Original message remains untouched for the customer, other staff, and the `wa_audit` log.
   */
  async hideWhatsAppMessageForMe(
    conversationId: string,
    messageId: number,
  ): Promise<{ ok?: boolean }> {
    return this.execute<{ ok?: boolean }>(
      `/api/admin/whatsapp/conversations/${encodeURIComponent(
        conversationId,
      )}?message=${encodeURIComponent(String(messageId))}`,
      {
        method: "POST",
        headers: { "x-nilelink-action": "hide" },
      },
      { operation: "admin.whatsapp.conversations.hide" },
    )
  }

  /** MOB-043 / MOB-051: Employee Mailbox connection status (`GET /api/admin/mailbox?action=status`). */
  async getMailboxStatus(): Promise<Record<string, unknown>> {
    return this.execute<Record<string, unknown>>(
      "/api/admin/mailbox?action=status",
      { method: "GET" },
      { operation: "admin.mailbox.status" },
    )
  }

  /** MOB-051: Connect employee's own `@nilelinklogistics.com` work mailbox (`POST /api/admin/mailbox`). */
  async connectMailbox(params: {
    email: string
    password: string
  }): Promise<{ success?: boolean; connected?: boolean; email?: string }> {
    return this.execute<{ success?: boolean; connected?: boolean; email?: string }>(
      "/api/admin/mailbox",
      {
        method: "POST",
        body: JSON.stringify({
          action: "connect",
          email: params.email,
          password: params.password,
        }),
      },
      { operation: "admin.mailbox.connect", isFinancialDecision: true },
    )
  }

  /** MOB-051: Disconnect employee's own work mailbox (`POST /api/admin/mailbox`). */
  async disconnectMailbox(): Promise<{ success?: boolean; connected?: boolean }> {
    return this.execute<{ success?: boolean; connected?: boolean }>(
      "/api/admin/mailbox",
      {
        method: "POST",
        body: JSON.stringify({ action: "disconnect" }),
      },
      { operation: "admin.mailbox.disconnect", isFinancialDecision: true },
    )
  }

  /** MOB-051: List messages & folders in the employee's mailbox (`GET /api/admin/mailbox?action=list`). */
  async listMailboxMessages(
    params: { folder?: string; page?: number } = {},
    signal?: AbortSignal,
  ): Promise<Record<string, unknown>> {
    const query = new URLSearchParams()
    query.set("action", "list")
    query.set("folder", params.folder || "INBOX")
    query.set("page", String(Math.max(0, params.page ?? 0)))
    return this.execute<Record<string, unknown>>(
      `/api/admin/mailbox?${query.toString()}`,
      { method: "GET", ...(signal ? { signal } : {}) },
      { operation: "admin.mailbox.list" },
    )
  }

  /** MOB-051: Fetch a single email message (`GET /api/admin/mailbox?action=message`). */
  async getMailboxMessage(
    params: { folder: string; uid: number; uidValidity: string },
    signal?: AbortSignal,
  ): Promise<Record<string, unknown>> {
    const query = new URLSearchParams()
    query.set("action", "message")
    query.set("folder", params.folder)
    query.set("uid", String(params.uid))
    query.set("uidValidity", params.uidValidity)
    return this.execute<Record<string, unknown>>(
      `/api/admin/mailbox?${query.toString()}`,
      { method: "GET", ...(signal ? { signal } : {}) },
      { operation: "admin.mailbox.message" },
    )
  }

  /** MOB-051: Mark a mailbox message read (`POST /api/admin/mailbox` `{ action: "read" }`). */
  async markMailboxMessageRead(params: {
    folder: string
    uid: number
    uidValidity: string
  }): Promise<{ unread?: number }> {
    return this.execute<{ unread?: number }>(
      "/api/admin/mailbox",
      {
        method: "POST",
        body: JSON.stringify({
          action: "read",
          folder: params.folder,
          uid: params.uid,
          uidValidity: params.uidValidity,
        }),
      },
      { operation: "admin.mailbox.read" },
    )
  }

  /** MOB-052: Build authenticated mailbox attachment download URL (`GET /api/admin/mailbox?action=attachment`). */
  getMailboxAttachmentUrl(params: {
    folder: string
    uid: number
    uidValidity: string
    index: number
  }): string {
    const query = new URLSearchParams()
    query.set("action", "attachment")
    query.set("folder", params.folder)
    query.set("uid", String(params.uid))
    query.set("uidValidity", params.uidValidity)
    query.set("index", String(params.index))
    return `${this.baseUrl}/api/admin/mailbox?${query.toString()}`
  }

  /** MOB-054: Save employee signature personal details (`POST /api/admin/mailbox` `{ action: "personal" }`). */
  async saveMailboxPersonalDetails(details: {
    name: string
    title: string
    phone: string
  }): Promise<{
    personal?: {
      name: string
      title: string
      phone: string
      email?: string
      chatQuery?: string
    }
  }> {
    return this.execute<{
      personal?: {
        name: string
        title: string
        phone: string
        email?: string
        chatQuery?: string
      }
    }>(
      "/api/admin/mailbox",
      {
        method: "POST",
        body: JSON.stringify({
          action: "personal",
          details: {
            name: details.name,
            title: details.title,
            phone: details.phone,
          },
        }),
      },
      { operation: "admin.mailbox.personal" },
    )
  }

  /**
   * MOB-053: Send new email, quick reply, full reply, or Reply All (`POST /api/admin/mailbox` `{ action: "send" }`).
   * Strictly single-attempt with a stable UUID `requestId` — NEVER auto-retries on ambiguous/uncertain
   * network or server errors so outgoing customer emails can never be duplicated!
   */
  async sendMailboxEmail(payload: {
    requestId: string
    to: string[]
    cc: string[]
    subject: string
    text: string
    quote?: string
    includeSignature: boolean
    includePersonal?: boolean
    locale: "ar" | "en"
    reply?: { folder: string; uid: number; uidValidity: string }
    attachments: { name: string; contentType: string; base64: string }[]
  }): Promise<{
    success?: boolean
    accepted?: boolean
    partialDelivery?: boolean
    sentCopySaved?: boolean
    messageId?: string
    sentBody?: { text: string; html?: string }
  }> {
    return this.execute<{
      success?: boolean
      accepted?: boolean
      partialDelivery?: boolean
      sentCopySaved?: boolean
      messageId?: string
      sentBody?: { text: string; html?: string }
    }>(
      "/api/admin/mailbox",
      {
        method: "POST",
        body: JSON.stringify({
          action: "send",
          requestId: payload.requestId,
          to: payload.to,
          cc: payload.cc,
          subject: payload.subject,
          text: payload.text,
          ...(payload.quote ? { quote: payload.quote } : {}),
          includeSignature: payload.includeSignature,
          includePersonal: Boolean(payload.includePersonal),
          locale: payload.locale,
          ...(payload.reply ? { reply: payload.reply } : {}),
          attachments: payload.attachments,
        }),
      },
      {
        operation: "admin.mailbox.send",
        isFinancialDecision: true,
        skipSessionRefresh: true,
      },
    )
  }

  /**
   * MOB-059: Read-only MailEnable recipient-server delivery tracking query
   * (`GET /api/admin/mailbox?action=delivery&requestId=...`).
   *
   * Conditional on backend MailEnable integration: when the current v1.0 server does not
   * expose `action=delivery` (400 / 404 / 405 / 501 / 503), gracefully returns an honest
   * `server_integration_required` report with all To/CC recipients as `no_evidence` —
   * NEVER fabricates delivery confirmation and NEVER exposes raw SMTP/MTA logs.
   */
  async getMailboxDeliveryStatus(params: {
    requestId: string
    messageId?: string | null
    to: readonly string[]
    cc?: readonly string[]
    signal?: AbortSignal
  }): Promise<MailEnableDeliveryReport> {
    const query = new URLSearchParams({
      action: "delivery",
      requestId: params.requestId,
    })
    if (params.messageId && params.messageId.trim()) {
      query.set("messageId", params.messageId.trim())
    }

    try {
      const raw = await this.execute<Record<string, unknown>>(
        `/api/admin/mailbox?${query.toString()}`,
        { method: "GET", ...(params.signal ? { signal: params.signal } : {}) },
        { operation: "admin.mailbox.deliveryStatus" },
      )
      return parseMailEnableDeliveryReport(raw, {
        sendRequestId: params.requestId,
        messageId: params.messageId ?? null,
        to: params.to,
        cc: params.cc ?? [],
      })
    } catch (err) {
      if (
        err instanceof NileLinkApiError &&
        (err.httpStatus === 400 ||
          err.httpStatus === 404 ||
          err.httpStatus === 405 ||
          err.httpStatus === 501 ||
          err.httpStatus === 503)
      ) {
        return createUnconnectedMailEnableReport({
          sendRequestId: params.requestId,
          messageId: params.messageId ?? null,
          to: params.to,
          cc: params.cc ?? [],
          availability: "server_integration_required",
        })
      }
      if (err instanceof NileLinkApiError && (err.httpStatus === 401 || err.httpStatus === 403)) {
        throw err
      }
      return createUnconnectedMailEnableReport({
        sendRequestId: params.requestId,
        messageId: params.messageId ?? null,
        to: params.to,
        cc: params.cc ?? [],
        availability: "telemetry_unavailable",
      })
    }
  }

  /** MOB-043 / MOB-056: Read-only External Quotations per-staff unseen counter (`GET /api/admin/external-quotations?count=1`). */
  async getExternalQuotationsCount(signal?: AbortSignal): Promise<{ unread?: number }> {
    return this.execute<{ unread?: number }>(
      "/api/admin/external-quotations?count=1",
      { method: "GET", ...(signal ? { signal } : {}) },
      { operation: "admin.externalQuotations.count" },
    )
  }

  /** MOB-056: List External Quotations queue (`GET /api/admin/external-quotations`). */
  async listExternalQuotations(signal?: AbortSignal): Promise<Record<string, unknown>> {
    return this.execute<Record<string, unknown>>(
      "/api/admin/external-quotations",
      { method: "GET", ...(signal ? { signal } : {}) },
      { operation: "admin.externalQuotations.list" },
    )
  }

  /**
   * MOB-056: Mark visible pending external inquiries as seen for the current staff user ONLY
   * (`POST /api/admin/external-quotations/seen`). Strictly NEVER closes or marks inquiries replied!
   */
  async markExternalQuotationsSeen(ids: string[]): Promise<void> {
    if (!ids.length) return
    await this.execute<unknown>(
      "/api/admin/external-quotations/seen",
      {
        method: "POST",
        body: JSON.stringify(ids.slice(0, 100)),
      },
      { operation: "admin.externalQuotations.seen" },
    )
  }

  /**
   * MOB-056: Save a quotation invitation for an external customer (`POST /api/admin/quotation-invitations`)
   * with a stable UUID `operationId` and zero automatic retry.
   */
  async createQuotationInvitation(payload: {
    operationId: string
    email: string
    companyName: string
    subject: string
    origin?: string
    destination?: string
    currency: "EGP" | "USD" | "EUR"
    operationType: "none" | "import" | "export" | "transit"
    validUntil: string
    notes?: string
    items: { serviceKey: string; description: string; price: number }[]
  }): Promise<{ path?: string; error?: string }> {
    return this.execute<{ path?: string; error?: string }>(
      "/api/admin/quotation-invitations",
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
      {
        operation: "admin.quotationInvitations.create",
        isFinancialDecision: true,
        skipSessionRefresh: true,
      },
    )
  }

  /**
   * MOB-056: Send the prepared external quotation link via email (`POST /api/admin/external-quotations`).
   * Single-attempt with zero automatic retry; marks `replied_at` on the server ONLY upon confirmed receipt!
   */
  async sendExternalQuotationReply(payload: {
    id: string
    token: string
    locale: "ar" | "en"
  }): Promise<{ success?: boolean; error?: string }> {
    return this.execute<{ success?: boolean; error?: string }>(
      "/api/admin/external-quotations",
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
      {
        operation: "admin.externalQuotations.reply",
        isFinancialDecision: true,
        skipSessionRefresh: true,
      },
    )
  }

  /** MOB-043: Read-only Staff list for permission auditing (`GET /api/admin/staff`). */
  async getAdminStaffList(): Promise<{ success?: boolean; staff?: Record<string, unknown>[]; totalCount?: number }> {
    return this.execute<{ success?: boolean; staff?: Record<string, unknown>[]; totalCount?: number }>(
      "/api/admin/staff",
      { method: "GET" },
      { operation: "admin.staff.list" },
    )
  }

  /** Read-only public probe used by MOB-001 diagnostics without user credentials. */
  async checkEnvironmentHealth(signal?: AbortSignal): Promise<{ success: boolean; categories?: unknown[] }> {
    return this.execute<{ success: boolean; categories?: unknown[] }>(
      HEALTH_PROBE_ENDPOINT,
      {
        method: "GET",
        credentials: "omit",
        ...(signal ? { signal } : {}),
      },
      { operation: "diagnostics.health", skipSessionRefresh: true, skipScopeSignal: true },
    )
  }
}
