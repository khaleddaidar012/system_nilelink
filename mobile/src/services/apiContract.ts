/**
 * MOB-002 — Unified Mobile API Contract, Error Classification, Idempotency & Tenant Isolation.
 *
 * Pure TypeScript core (runs in React Native, Expo Web, and Node automated contract tests):
 * - Distinguishes session_expired (401), forbidden/cross-tenant (403), not_found (404),
 *   conflict (409), validation (400/422), rate_limited (429), server_error (5xx), and network_offline.
 * - Never auto-retries financial decisions (quote accept/reject, payments, approvals).
 * - Builds deterministic `Idempotency-Key` headers bound to `(userId, operation, payloadHash)`.
 * - Enforces account-scope isolation: switching users or logging out immediately aborts all
 *   in-flight requests and wipes scoped caches.
 * - Deduplicates concurrent `POST /api/auth/refresh` calls via a single-flight mutex.
 */

export type MobileUserRole = "customer" | "customer_admin" | "staff" | "super_admin"

export type ApiErrorCode =
  | "session_expired"
  | "forbidden"
  | "not_found"
  | "conflict"
  | "validation"
  | "rate_limited"
  | "network_offline"
  | "server_error"
  | "aborted"
  | "unknown"

export interface ApiErrorDetails {
  code: ApiErrorCode
  httpStatus?: number
  serverMessage?: string
  fieldErrors?: Record<string, string>
  retryAfterSeconds?: number
  retryable: boolean
  allowAutoRetry: boolean
  operation?: string
}

export class NileLinkApiError extends Error {
  readonly code: ApiErrorCode
  readonly httpStatus?: number
  readonly serverMessage?: string
  readonly fieldErrors?: Record<string, string>
  readonly retryAfterSeconds?: number
  readonly retryable: boolean
  readonly allowAutoRetry: boolean
  readonly operation?: string

  constructor(details: ApiErrorDetails) {
    super(details.serverMessage || `NILELINK_API_${details.code.toUpperCase()}`)
    this.name = "NileLinkApiError"
    this.code = details.code
    this.httpStatus = details.httpStatus
    this.serverMessage = details.serverMessage
    this.fieldErrors = details.fieldErrors
    this.retryAfterSeconds = details.retryAfterSeconds
    this.retryable = details.retryable
    this.allowAutoRetry = details.allowAutoRetry
    this.operation = details.operation
  }
}

export interface ErrorClassificationOptions {
  operation?: string
  isFinancialDecision?: boolean
  isIdempotent?: boolean
}

export function parseRetryAfterSeconds(headerValue: string | null | undefined): number | undefined {
  if (!headerValue) return undefined
  const asNum = Number(headerValue.trim())
  if (Number.isFinite(asNum) && asNum >= 0) return Math.ceil(asNum)
  const asDate = Date.parse(headerValue)
  if (!Number.isNaN(asDate)) {
    return Math.max(0, Math.ceil((asDate - Date.now()) / 1000))
  }
  return undefined
}

export function classifyHttpError(
  httpStatus: number,
  body: unknown,
  retryAfterHeader?: string | null,
  options: ErrorClassificationOptions = {},
): NileLinkApiError {
  const obj = body && typeof body === "object" ? (body as Record<string, unknown>) : {}
  const serverMessage =
    typeof obj.error === "string"
      ? obj.error
      : typeof obj.message === "string"
        ? obj.message
        : undefined

  let fieldErrors: Record<string, string> | undefined
  if (obj.fieldErrors && typeof obj.fieldErrors === "object") {
    fieldErrors = Object.fromEntries(
      Object.entries(obj.fieldErrors as Record<string, unknown>).map(([k, v]) => [k, String(v)]),
    )
  } else if (typeof obj.field === "string" && obj.field.trim()) {
    fieldErrors = { [obj.field.trim()]: serverMessage || "Conflict" }
  } else if (Array.isArray(obj.details)) {
    const mapped: Record<string, string> = {}
    for (const entry of obj.details) {
      if (entry && typeof entry === "object") {
        const rec = entry as { path?: unknown[]; message?: unknown }
        const key = Array.isArray(rec.path) ? rec.path.join(".") : "form"
        if (typeof rec.message === "string") mapped[key] = rec.message
      }
    }
    if (Object.keys(mapped).length > 0) fieldErrors = mapped
  }

  const isFinancial = Boolean(options.isFinancialDecision)
  const canSafelyAutoRetry = !isFinancial && Boolean(options.isIdempotent)

  if (httpStatus === 401) {
    return new NileLinkApiError({
      code: "session_expired",
      httpStatus,
      serverMessage,
      retryable: !isFinancial,
      allowAutoRetry: !isFinancial,
      operation: options.operation,
    })
  }
  if (httpStatus === 403) {
    return new NileLinkApiError({
      code: "forbidden",
      httpStatus,
      serverMessage,
      retryable: false,
      allowAutoRetry: false,
      operation: options.operation,
    })
  }
  if (httpStatus === 404) {
    return new NileLinkApiError({
      code: "not_found",
      httpStatus,
      serverMessage,
      retryable: false,
      allowAutoRetry: false,
      operation: options.operation,
    })
  }
  if (httpStatus === 409) {
    return new NileLinkApiError({
      code: "conflict",
      httpStatus,
      serverMessage,
      fieldErrors,
      retryable: false,
      allowAutoRetry: false,
      operation: options.operation,
    })
  }
  if (httpStatus === 400 || httpStatus === 422) {
    return new NileLinkApiError({
      code: "validation",
      httpStatus,
      serverMessage,
      fieldErrors,
      retryable: false,
      allowAutoRetry: false,
      operation: options.operation,
    })
  }
  if (httpStatus === 429) {
    return new NileLinkApiError({
      code: "rate_limited",
      httpStatus,
      serverMessage,
      retryAfterSeconds: parseRetryAfterSeconds(retryAfterHeader),
      retryable: true,
      allowAutoRetry: false,
      operation: options.operation,
    })
  }
  if (httpStatus >= 500) {
    return new NileLinkApiError({
      code: "server_error",
      httpStatus,
      serverMessage,
      retryable: true,
      allowAutoRetry: canSafelyAutoRetry,
      operation: options.operation,
    })
  }
  return new NileLinkApiError({
    code: "unknown",
    httpStatus,
    serverMessage,
    retryable: false,
    allowAutoRetry: false,
    operation: options.operation,
  })
}

export function classifyTransportError(
  error: unknown,
  options: ErrorClassificationOptions = {},
): NileLinkApiError {
  if (error instanceof NileLinkApiError) return error
  const name = error instanceof Error ? error.name : ""
  const message = error instanceof Error ? error.message : String(error)
  if (name === "AbortError" || /aborted/i.test(message)) {
    return new NileLinkApiError({
      code: "aborted",
      serverMessage: "Request cancelled due to navigation or account switch",
      retryable: false,
      allowAutoRetry: false,
      operation: options.operation,
    })
  }
  return new NileLinkApiError({
    code: "network_offline",
    serverMessage: message || "Network unavailable",
    retryable: true,
    allowAutoRetry: !options.isFinancialDecision && Boolean(options.isIdempotent),
    operation: options.operation,
  })
}

/** Stable recursive canonical JSON serializer for deterministic idempotency hashing. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value)
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(",")}]`
  }
  const keys = Object.keys(value as Record<string, unknown>).sort()
  const pairs = keys.map(
    (key) => `${JSON.stringify(key)}:${canonicalJson((value as Record<string, unknown>)[key])}`,
  )
  return `{${pairs.join(",")}}`
}

/** Deterministic 64-bit FNV-1a hex hash (runtime-agnostic across RN, Web, and Node). */
function fnv1a64Hex(input: string): string {
  let h1 = 0x811c9dc5
  let h2 = 0x01000193
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i)
    h1 ^= c
    h1 = Math.imul(h1, 0x01000193)
    h2 ^= c ^ (i & 0xff)
    h2 = Math.imul(h2, 0x01000193)
  }
  return (h1 >>> 0).toString(16).padStart(8, "0") + (h2 >>> 0).toString(16).padStart(8, "0")
}

/**
 * Generates an Idempotency-Key bound strictly to (userId, operation, canonical payload).
 * Same user + same operation + same content => same key across safe retries.
 * Different user or modified payload => distinct key.
 */
export function buildDeterministicIdempotencyKey(params: {
  userId: string
  operation: string
  payload: unknown
  attemptWindow?: string
}): string {
  const safeUser = params.userId.trim() || "anonymous"
  const safeOp = params.operation.trim().replace(/[^a-zA-Z0-9._-]/g, "_")
  const digest = fnv1a64Hex(
    `${safeUser}|${safeOp}|${params.attemptWindow ?? ""}|${canonicalJson(params.payload)}`,
  )
  return `nl_${safeOp}_${digest}`
}

export interface ActiveAccountScope {
  userId: string
  customerId: string | null
  role: MobileUserRole
  /** MOB-043: Track sub-account flag & permission fingerprint so role/permission changes wipe caches immediately. */
  isSubAccount?: boolean
  permissionsHash?: string
}

/**
 * Manages active tenant/account lifecycle on the device:
 * - Switching accounts or logging out immediately aborts all in-flight requests from the old account.
 * - Clears all scoped cached entries so zero cross-tenant data survives a switch.
 * - Serializes concurrent `POST /api/auth/refresh` attempts (single-flight mutex).
 */
export class AccountScopeGuard {
  private scope: ActiveAccountScope | null = null
  private abortController = new AbortController()
  private readonly cache = new Map<string, unknown>()
  private inflightRefresh: Promise<boolean> | null = null

  getScope(): ActiveAccountScope | null {
    return this.scope
  }

  getSignal(): AbortSignal {
    return this.abortController.signal
  }

  setScope(next: ActiveAccountScope): { switched: boolean; clearedCacheEntries: number } {
    const sameAccount =
      this.scope !== null &&
      this.scope.userId === next.userId &&
      this.scope.customerId === next.customerId &&
      this.scope.role === next.role &&
      Boolean(this.scope.isSubAccount) === Boolean(next.isSubAccount) &&
      (this.scope.permissionsHash ?? "") === (next.permissionsHash ?? "")

    if (sameAccount) {
      return { switched: false, clearedCacheEntries: 0 }
    }

    const clearedCacheEntries = this.cache.size
    this.abortController.abort()
    this.abortController = new AbortController()
    this.cache.clear()
    this.inflightRefresh = null
    this.scope = { ...next }
    return { switched: true, clearedCacheEntries }
  }

  clearScope(): { clearedCacheEntries: number } {
    const clearedCacheEntries = this.cache.size
    this.abortController.abort()
    this.abortController = new AbortController()
    this.cache.clear()
    this.inflightRefresh = null
    this.scope = null
    return { clearedCacheEntries }
  }

  setCached<T>(key: string, value: T): void {
    const prefix = this.scope ? `${this.scope.userId}:${this.scope.customerId ?? "staff"}:` : "guest:"
    this.cache.set(`${prefix}${key}`, value)
  }

  getCached<T>(key: string): T | undefined {
    const prefix = this.scope ? `${this.scope.userId}:${this.scope.customerId ?? "staff"}:` : "guest:"
    return this.cache.get(`${prefix}${key}`) as T | undefined
  }

  getCacheSize(): number {
    return this.cache.size
  }

  /** Ensures N concurrent 401 responses perform at most ONE refresh call. */
  async runSingleFlightRefresh(refreshFn: () => Promise<boolean>): Promise<boolean> {
    if (!this.inflightRefresh) {
      this.inflightRefresh = Promise.resolve()
        .then(refreshFn)
        .catch(() => false)
        .finally(() => {
          this.inflightRefresh = null
        })
    }
    return this.inflightRefresh
  }
}

export interface AuthMeUser {
  id: string
  email: string
  username?: string
  role: MobileUserRole
  firstName: string
  lastName: string
  jobTitle?: string
  phone?: string
  avatarUrl?: string
  hasCompletedOnboarding?: boolean
  status?: string
  staffPermissions?: Record<string, unknown>
  emailVerified?: boolean
  whatsappVerified?: boolean
  isSubAccount?: boolean
  verifiedByCompany?: boolean
}

export interface AuthMeCustomer {
  id: string
  companyName: string
  commercialRegisterNumber?: string
  taxCardNumber?: string
  accountStatus?: string
  statusReason?: string
  contactPhone?: string
  contactEmail?: string
  country?: string
  city?: string
}

export interface AuthMeResponse {
  authenticated: boolean
  user?: AuthMeUser
  customer?: AuthMeCustomer | null
  unreadNotificationsCount?: number
}

export interface ApiContractOperationSpec {
  id: string
  group: "auth" | "customer_portal" | "staff_admin" | "accounting" | "mobile_push"
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE"
  path: string
  roles: ("public" | "authenticated" | "customer" | "staff" | "super_admin")[]
  requiresIdempotencyKey: boolean
  isFinancialDecision: boolean
  tenantScoped: boolean
  statusOnCurrentBranch: "verified_in_d1" | "production_accounting_branch"
}

export const MOBILE_API_CONTRACT_CATALOG: readonly ApiContractOperationSpec[] = [
  {
    id: "auth.me",
    group: "auth",
    method: "GET",
    path: "/api/auth/me",
    roles: ["authenticated"],
    requiresIdempotencyKey: false,
    isFinancialDecision: false,
    tenantScoped: true,
    statusOnCurrentBranch: "verified_in_d1",
  },
  {
    id: "auth.login",
    group: "auth",
    method: "POST",
    path: "/api/auth/login",
    roles: ["public"],
    requiresIdempotencyKey: false,
    isFinancialDecision: false,
    tenantScoped: false,
    statusOnCurrentBranch: "verified_in_d1",
  },
  {
    id: "auth.refresh",
    group: "auth",
    method: "POST",
    path: "/api/auth/refresh",
    roles: ["authenticated"],
    requiresIdempotencyKey: false,
    isFinancialDecision: false,
    tenantScoped: true,
    statusOnCurrentBranch: "verified_in_d1",
  },
  {
    id: "auth.logout",
    group: "auth",
    method: "POST",
    path: "/api/auth/logout",
    roles: ["authenticated"],
    requiresIdempotencyKey: false,
    isFinancialDecision: false,
    tenantScoped: true,
    statusOnCurrentBranch: "verified_in_d1",
  },
  {
    id: "portal.requests.list",
    group: "customer_portal",
    method: "GET",
    path: "/api/portal/requests",
    roles: ["customer"],
    requiresIdempotencyKey: false,
    isFinancialDecision: false,
    tenantScoped: true,
    statusOnCurrentBranch: "verified_in_d1",
  },
  {
    id: "portal.requests.create",
    group: "customer_portal",
    method: "POST",
    path: "/api/portal/requests",
    roles: ["customer"],
    requiresIdempotencyKey: true,
    isFinancialDecision: false,
    tenantScoped: true,
    statusOnCurrentBranch: "verified_in_d1",
  },
  {
    id: "portal.requests.tracking",
    group: "customer_portal",
    method: "GET",
    path: "/api/portal/requests/{id}/tracking",
    roles: ["customer"],
    requiresIdempotencyKey: false,
    isFinancialDecision: false,
    tenantScoped: true,
    statusOnCurrentBranch: "verified_in_d1",
  },
  {
    id: "portal.quotes.list",
    group: "customer_portal",
    method: "GET",
    path: "/api/portal/quotes",
    roles: ["customer"],
    requiresIdempotencyKey: false,
    isFinancialDecision: false,
    tenantScoped: true,
    statusOnCurrentBranch: "verified_in_d1",
  },
  {
    id: "portal.quotes.detail",
    group: "customer_portal",
    method: "GET",
    path: "/api/portal/quotes/{id}",
    roles: ["customer"],
    requiresIdempotencyKey: false,
    isFinancialDecision: false,
    tenantScoped: true,
    statusOnCurrentBranch: "verified_in_d1",
  },
  {
    id: "portal.quotes.action",
    group: "customer_portal",
    method: "POST",
    path: "/api/portal/quotes/{id}/action",
    roles: ["customer"],
    requiresIdempotencyKey: true,
    isFinancialDecision: true,
    tenantScoped: true,
    statusOnCurrentBranch: "verified_in_d1",
  },
  {
    id: "portal.financials",
    group: "customer_portal",
    method: "GET",
    path: "/api/portal/financials",
    roles: ["customer"],
    requiresIdempotencyKey: false,
    isFinancialDecision: false,
    tenantScoped: true,
    statusOnCurrentBranch: "verified_in_d1",
  },
  {
    id: "portal.documents.list",
    group: "customer_portal",
    method: "GET",
    path: "/api/portal/documents",
    roles: ["customer"],
    requiresIdempotencyKey: false,
    isFinancialDecision: false,
    tenantScoped: true,
    statusOnCurrentBranch: "verified_in_d1",
  },
  {
    id: "portal.documents.upload",
    group: "customer_portal",
    method: "POST",
    path: "/api/portal/documents/upload",
    roles: ["customer"],
    requiresIdempotencyKey: true,
    isFinancialDecision: false,
    tenantScoped: true,
    statusOnCurrentBranch: "verified_in_d1",
  },
  {
    id: "portal.notifications.list",
    group: "customer_portal",
    method: "GET",
    path: "/api/portal/notifications",
    roles: ["authenticated"],
    requiresIdempotencyKey: false,
    isFinancialDecision: false,
    tenantScoped: true,
    statusOnCurrentBranch: "verified_in_d1",
  },
  {
    id: "portal.notifications.markRead",
    group: "customer_portal",
    method: "POST",
    path: "/api/portal/notifications/mark-read",
    roles: ["authenticated"],
    requiresIdempotencyKey: false,
    isFinancialDecision: false,
    tenantScoped: true,
    statusOnCurrentBranch: "verified_in_d1",
  },
  {
    id: "admin.overview",
    group: "staff_admin",
    method: "GET",
    path: "/api/admin/overview",
    roles: ["staff", "super_admin"],
    requiresIdempotencyKey: false,
    isFinancialDecision: false,
    tenantScoped: false,
    statusOnCurrentBranch: "verified_in_d1",
  },
  {
    id: "admin.requests.list",
    group: "staff_admin",
    method: "GET",
    path: "/api/admin/requests",
    roles: ["staff", "super_admin"],
    requiresIdempotencyKey: false,
    isFinancialDecision: false,
    tenantScoped: false,
    statusOnCurrentBranch: "verified_in_d1",
  },
  {
    id: "admin.requests.tracking.update",
    group: "staff_admin",
    method: "PUT",
    path: "/api/admin/requests/{id}/tracking",
    roles: ["staff", "super_admin"],
    requiresIdempotencyKey: true,
    isFinancialDecision: false,
    tenantScoped: false,
    statusOnCurrentBranch: "verified_in_d1",
  },
  {
    id: "admin.quotes.create",
    group: "staff_admin",
    method: "POST",
    path: "/api/admin/quotes",
    roles: ["staff", "super_admin"],
    requiresIdempotencyKey: true,
    isFinancialDecision: true,
    tenantScoped: false,
    statusOnCurrentBranch: "verified_in_d1",
  },
  {
    id: "admin.accounting.workspace",
    group: "accounting",
    method: "GET",
    path: "/api/admin/accounting/*",
    roles: ["staff", "super_admin"],
    requiresIdempotencyKey: false,
    isFinancialDecision: false,
    tenantScoped: false,
    statusOnCurrentBranch: "production_accounting_branch",
  },
  {
    id: "mobile.devices.register",
    group: "mobile_push",
    method: "POST",
    path: "/api/mobile/devices",
    roles: ["authenticated"],
    requiresIdempotencyKey: false,
    isFinancialDecision: false,
    tenantScoped: true,
    statusOnCurrentBranch: "verified_in_d1",
  },
  {
    id: "mobile.preferences.sync",
    group: "mobile_push",
    method: "PUT",
    path: "/api/mobile/notification-preferences",
    roles: ["authenticated"],
    requiresIdempotencyKey: false,
    isFinancialDecision: false,
    tenantScoped: true,
    statusOnCurrentBranch: "verified_in_d1",
  },
  {
    id: "portal.subAccounts.list",
    group: "customer_portal",
    method: "GET",
    path: "/api/portal/sub-accounts",
    roles: ["customer", "authenticated"],
    requiresIdempotencyKey: false,
    isFinancialDecision: false,
    tenantScoped: true,
    statusOnCurrentBranch: "verified_in_d1",
  },
  {
    id: "portal.subAccounts.create",
    group: "customer_portal",
    method: "POST",
    path: "/api/portal/sub-accounts",
    roles: ["customer", "authenticated"],
    requiresIdempotencyKey: true,
    isFinancialDecision: false,
    tenantScoped: true,
    statusOnCurrentBranch: "verified_in_d1",
  },
  {
    id: "portal.subAccounts.patch",
    group: "customer_portal",
    method: "PATCH",
    path: "/api/portal/sub-accounts",
    roles: ["customer", "authenticated"],
    requiresIdempotencyKey: true,
    isFinancialDecision: false,
    tenantScoped: true,
    statusOnCurrentBranch: "verified_in_d1",
  },
  {
    id: "admin.whatsapp.summary",
    group: "staff_admin",
    method: "GET",
    path: "/api/admin/whatsapp/conversations?summary=1",
    roles: ["staff", "super_admin"],
    requiresIdempotencyKey: false,
    isFinancialDecision: false,
    tenantScoped: false,
    statusOnCurrentBranch: "production_accounting_branch",
  },
  {
    id: "admin.whatsapp.conversations.list",
    group: "staff_admin",
    method: "GET",
    path: "/api/admin/whatsapp/conversations",
    roles: ["staff", "super_admin"],
    requiresIdempotencyKey: false,
    isFinancialDecision: false,
    tenantScoped: false,
    statusOnCurrentBranch: "production_accounting_branch",
  },
  {
    id: "admin.whatsapp.conversations.detail",
    group: "staff_admin",
    method: "GET",
    path: "/api/admin/whatsapp/conversations/{id}",
    roles: ["staff", "super_admin"],
    requiresIdempotencyKey: false,
    isFinancialDecision: false,
    tenantScoped: false,
    statusOnCurrentBranch: "production_accounting_branch",
  },
  {
    id: "admin.whatsapp.conversations.markRead",
    group: "staff_admin",
    method: "POST",
    path: "/api/admin/whatsapp/conversations/{id}?last={last}",
    roles: ["staff", "super_admin"],
    requiresIdempotencyKey: false,
    isFinancialDecision: false,
    tenantScoped: true,
    statusOnCurrentBranch: "production_accounting_branch",
  },
  {
    id: "admin.whatsapp.conversations.reply",
    group: "staff_admin",
    method: "POST",
    path: "/api/admin/whatsapp/conversations/{id}",
    roles: ["staff", "super_admin"],
    requiresIdempotencyKey: false,
    isFinancialDecision: true,
    tenantScoped: true,
    statusOnCurrentBranch: "production_accounting_branch",
  },
  {
    id: "admin.whatsapp.conversations.replyVoice",
    group: "staff_admin",
    method: "POST",
    path: "/api/admin/whatsapp/conversations/{id}",
    roles: ["staff", "super_admin"],
    requiresIdempotencyKey: false,
    isFinancialDecision: true,
    tenantScoped: true,
    statusOnCurrentBranch: "production_accounting_branch",
  },
  {
    id: "admin.whatsapp.conversations.audio",
    group: "staff_admin",
    method: "GET",
    path: "/api/admin/whatsapp/conversations/{id}?audio={messageId}",
    roles: ["staff", "super_admin"],
    requiresIdempotencyKey: false,
    isFinancialDecision: false,
    tenantScoped: true,
    statusOnCurrentBranch: "production_accounting_branch",
  },
  {
    id: "admin.whatsapp.conversations.replyAttachment",
    group: "staff_admin",
    method: "POST",
    path: "/api/admin/whatsapp/conversations/{id}",
    roles: ["staff", "super_admin"],
    requiresIdempotencyKey: false,
    isFinancialDecision: true,
    tenantScoped: true,
    statusOnCurrentBranch: "production_accounting_branch",
  },
  {
    id: "admin.whatsapp.conversations.media",
    group: "staff_admin",
    method: "GET",
    path: "/api/admin/whatsapp/conversations/{id}?media={messageId}",
    roles: ["staff", "super_admin"],
    requiresIdempotencyKey: false,
    isFinancialDecision: false,
    tenantScoped: true,
    statusOnCurrentBranch: "production_accounting_branch",
  },
  {
    id: "admin.whatsapp.conversations.hide",
    group: "staff_admin",
    method: "POST",
    path: "/api/admin/whatsapp/conversations/{id}?message={messageId}",
    roles: ["staff", "super_admin"],
    requiresIdempotencyKey: false,
    isFinancialDecision: false,
    tenantScoped: true,
    statusOnCurrentBranch: "production_accounting_branch",
  },
  {
    id: "admin.mailbox.status",
    group: "staff_admin",
    method: "GET",
    path: "/api/admin/mailbox?action=status",
    roles: ["staff", "super_admin"],
    requiresIdempotencyKey: false,
    isFinancialDecision: false,
    tenantScoped: true,
    statusOnCurrentBranch: "production_accounting_branch",
  },
  {
    id: "admin.mailbox.connect",
    group: "staff_admin",
    method: "POST",
    path: "/api/admin/mailbox",
    roles: ["staff", "super_admin"],
    requiresIdempotencyKey: false,
    isFinancialDecision: true,
    tenantScoped: true,
    statusOnCurrentBranch: "production_accounting_branch",
  },
  {
    id: "admin.mailbox.disconnect",
    group: "staff_admin",
    method: "POST",
    path: "/api/admin/mailbox",
    roles: ["staff", "super_admin"],
    requiresIdempotencyKey: false,
    isFinancialDecision: true,
    tenantScoped: true,
    statusOnCurrentBranch: "production_accounting_branch",
  },
  {
    id: "admin.mailbox.list",
    group: "staff_admin",
    method: "GET",
    path: "/api/admin/mailbox?action=list&folder={folder}&page={page}",
    roles: ["staff", "super_admin"],
    requiresIdempotencyKey: false,
    isFinancialDecision: false,
    tenantScoped: true,
    statusOnCurrentBranch: "production_accounting_branch",
  },
  {
    id: "admin.mailbox.message",
    group: "staff_admin",
    method: "GET",
    path: "/api/admin/mailbox?action=message&folder={folder}&uid={uid}&uidValidity={uidValidity}",
    roles: ["staff", "super_admin"],
    requiresIdempotencyKey: false,
    isFinancialDecision: false,
    tenantScoped: true,
    statusOnCurrentBranch: "production_accounting_branch",
  },
  {
    id: "admin.mailbox.read",
    group: "staff_admin",
    method: "POST",
    path: "/api/admin/mailbox",
    roles: ["staff", "super_admin"],
    requiresIdempotencyKey: false,
    isFinancialDecision: false,
    tenantScoped: true,
    statusOnCurrentBranch: "production_accounting_branch",
  },
  {
    id: "admin.mailbox.attachment",
    group: "staff_admin",
    method: "GET",
    path: "/api/admin/mailbox?action=attachment&folder={folder}&uid={uid}&uidValidity={uidValidity}&index={index}",
    roles: ["staff", "super_admin"],
    requiresIdempotencyKey: false,
    isFinancialDecision: false,
    tenantScoped: true,
    statusOnCurrentBranch: "production_accounting_branch",
  },
  {
    id: "admin.mailbox.send",
    group: "staff_admin",
    method: "POST",
    path: "/api/admin/mailbox",
    roles: ["staff", "super_admin"],
    requiresIdempotencyKey: true,
    isFinancialDecision: true,
    tenantScoped: true,
    statusOnCurrentBranch: "production_accounting_branch",
  },
  {
    id: "admin.mailbox.personal",
    group: "staff_admin",
    method: "POST",
    path: "/api/admin/mailbox",
    roles: ["staff", "super_admin"],
    requiresIdempotencyKey: false,
    isFinancialDecision: false,
    tenantScoped: true,
    statusOnCurrentBranch: "production_accounting_branch",
  },
  {
    id: "admin.whatsapp.conversations.media",
    group: "staff_admin",
    method: "GET",
    path: "/api/admin/whatsapp/conversations/{id}?media={messageId}",
    roles: ["staff", "super_admin"],
    requiresIdempotencyKey: false,
    isFinancialDecision: false,
    tenantScoped: true,
    statusOnCurrentBranch: "production_accounting_branch",
  },
  {
    id: "admin.externalQuotations.count",
    group: "staff_admin",
    method: "GET",
    path: "/api/admin/external-quotations?count=1",
    roles: ["staff", "super_admin"],
    requiresIdempotencyKey: false,
    isFinancialDecision: false,
    tenantScoped: false,
    statusOnCurrentBranch: "production_accounting_branch",
  },
  {
    id: "admin.externalQuotations.list",
    group: "staff_admin",
    method: "GET",
    path: "/api/admin/external-quotations",
    roles: ["staff", "super_admin"],
    requiresIdempotencyKey: false,
    isFinancialDecision: false,
    tenantScoped: false,
    statusOnCurrentBranch: "production_accounting_branch",
  },
  {
    id: "admin.externalQuotations.seen",
    group: "staff_admin",
    method: "POST",
    path: "/api/admin/external-quotations/seen",
    roles: ["staff", "super_admin"],
    requiresIdempotencyKey: false,
    isFinancialDecision: false,
    tenantScoped: true,
    statusOnCurrentBranch: "production_accounting_branch",
  },
  {
    id: "admin.externalQuotations.reply",
    group: "staff_admin",
    method: "POST",
    path: "/api/admin/external-quotations",
    roles: ["staff", "super_admin"],
    requiresIdempotencyKey: true,
    isFinancialDecision: true,
    tenantScoped: false,
    statusOnCurrentBranch: "production_accounting_branch",
  },
  {
    id: "admin.quotationInvitations.create",
    group: "staff_admin",
    method: "POST",
    path: "/api/admin/quotation-invitations",
    roles: ["staff", "super_admin"],
    requiresIdempotencyKey: true,
    isFinancialDecision: true,
    tenantScoped: false,
    statusOnCurrentBranch: "production_accounting_branch",
  },
] as const
