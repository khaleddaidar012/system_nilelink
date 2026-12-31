/**
 * MOB-043 — NileLink v1.0 Staff Permissions, Read/Reply Matrix, Company Sub-Accounts
 * & Native Mobile Session / Origin Compatibility Core.
 *
 * Pure TypeScript domain engine (zero React Native dependency -> runs in RN, Expo Web,
 * and deterministic Node tests):
 * - Mirrors website `v1.0` (`0c37932`) RBAC boundaries across:
 *   - `lib/auth/staff-categories.ts` (`operations`, `accounts`, `designer` read-only)
 *   - `lib/whatsapp/inbox.ts` (`wa_memberships`, `can_reply`, 24h `replyUntil`)
 *   - `lib/mailbox/handler.ts` (own mailbox only, `canPrepareQuotation`, read-only designer)
 *   - `lib/quotation-invitations/external.ts` (`canReplyExternalQuotes`)
 *   - `lib/auth/accounts-access.ts` & `lib/auth/shipment-access.ts`
 *   - `app/api/portal/sub-accounts/route.ts` (main company account vs `isSubAccount`)
 * - Computes safe native mobile `Origin` compatibility headers for approved NileLink
 *   origins on non-GET writes while NEVER overriding or spoofing `Origin` on Web browsers.
 * - Never alters OTP constants/settings, WhatsApp keys, or server permissions.
 */

import type { AppLocale } from "../i18n/translations"
import { DEFAULT_ALLOWED_API_HOSTS } from "../config/environmentCore"
import type { MobileUserRole } from "../services/apiContract"
import { isCustomerRole, isStaffRole } from "../navigation/routingCore"

export type StaffRoleCategory = "admin" | "operations" | "accounts" | "designer"

export type TeamModuleKey =
  | "whatsapp_inbox"
  | "employee_mailbox"
  | "external_quotations"
  | "accounting"
  | "service_requests"
  | "document_review"
  | "customers_directory"
  | "staff_management"

export type PermissionAccessReason =
  | "super_admin_full"
  | "granted_by_server"
  | "read_only_designer"
  | "operations_no_finance"
  | "missing_permission"
  | "missing_whatsapp_membership"
  | "whatsapp_reply_window_expired"
  | "whatsapp_assigned_to_other"
  | "mailbox_not_connected"
  | "non_staff_role"
  | "inactive_account"

export interface SanitizedStaffPermissions {
  staffCategory: StaffRoleCategory
  readOnly: boolean
  canSendAlerts: boolean
  canReviewDocuments: boolean
  canManageCustomers: boolean
  canViewShipmentData: boolean
  canMarkReadyForAccounts: boolean
  canReplyExternalQuotes: boolean
  canAccessAccounts: boolean
  createInvoice: boolean
  editInvoice: boolean
  issueTaxInvoice: boolean
  viewCustomerStatements: boolean
  exportCustomerStatements: boolean
  sendFinancialDocuments: boolean
  canUseTieredPricing: boolean
  canManageBackups: boolean
}

export interface LiveChannelAccessContext {
  whatsappConnected?: boolean
  whatsappHasMembership?: boolean
  whatsappUnread?: number
  mailboxAvailable?: boolean
  mailboxConnected?: boolean
  mailboxEmail?: string | null
  mailboxUnread?: number
  externalQuotesUnread?: number
  externalQuotesEndpointAllowed?: boolean
}

export interface ModulePermissionDecision {
  moduleKey: TeamModuleKey
  arTitle: string
  enTitle: string
  arSummary: string
  enSummary: string
  endpointPath: string
  requiresOriginOnWrite: boolean
  canRead: boolean
  canReply: boolean
  readReason: PermissionAccessReason
  replyReason: PermissionAccessReason
  badgeCount: number | null
}

export interface TeamAccessMatrixSnapshot {
  userId: string
  fullName: string
  email: string
  role: MobileUserRole | null
  status: string
  isSubAccount: boolean
  verifiedByCompany: boolean
  staffCategory: StaffRoleCategory
  readOnly: boolean
  sanitizedPermissions: SanitizedStaffPermissions
  modules: ModulePermissionDecision[]
  originPolicyMode: "native_approved_origin" | "web_browser_same_origin"
  otpAndPermissionsProtected: true
  checkedAtIso: string
}

export type PermissionsPreviewRolePreset =
  | "super_admin"
  | "ops_wa_agent"
  | "accounts_staff"
  | "external_quotes_staff"
  | "designer_ro"
  | "customer_sub"

export interface EndpointCompatibilityCheck {
  id: string
  endpoint: string
  method: "GET" | "POST" | "PATCH"
  arLabel: string
  enLabel: string
  requiresOriginHeader: boolean
  status: "accessible" | "forbidden_for_role" | "not_connected" | "error"
  httpStatus: number | null
  detailAr: string
  detailEn: string
}

export interface CompanySubAccountRecord {
  id: string
  firstName: string
  lastName: string
  name: string
  email: string
  phone: string
  jobTitle: string
  role: string
  status: "active" | "pending_verification" | "suspended" | "inactive" | string
  customerId: string | null
  emailVerified: boolean
  verifiedByCompany: boolean
  verifiedByCompanyAt: string | null
  parentUserId: string | null
  lastLoginAt: string | null
  createdAt: string | null
}

export interface CreateSubAccountDraft {
  firstName: string
  lastName: string
  email: string
  phone: string
  jobTitle: string
  password: string
  verifyNow: boolean
}

export interface SubAccountFieldErrors {
  firstName?: string
  lastName?: string
  email?: string
  password?: string
}

export type SubAccountPreviewSim = "main" | "sub_account" | "empty"

const FINANCIAL_PERMISSION_KEYS = [
  "canAccessAccounts",
  "createInvoice",
  "editInvoice",
  "issueTaxInvoice",
  "viewCustomerStatements",
  "exportCustomerStatements",
  "sendFinancialDocuments",
  "canUseTieredPricing",
] as const

const ACTIVE_USER_STATUSES = new Set(["active", "pending_verification"])
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function asBool(value: unknown, fallback = false): boolean {
  return typeof value === "boolean" ? value : fallback
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback
}

/**
 * Mirrors `lib/auth/staff-categories.ts` (`sanitizeStaffPermissions`):
 * - `super_admin` has full administrative rights.
 * - `designer` (or `readOnly: true`) is STRICTLY read-only with zero write/reply rights.
 * - `operations` can NEVER hold financial/accounting permissions even if raw input flags them.
 * - Non-staff roles receive all-false.
 */
export function sanitizeMobileStaffPermissions(
  role: MobileUserRole | null | undefined,
  rawPermissions?: Record<string, unknown> | null,
): SanitizedStaffPermissions {
  if (!isStaffRole(role)) {
    return {
      staffCategory: "operations",
      readOnly: true,
      canSendAlerts: false,
      canReviewDocuments: false,
      canManageCustomers: false,
      canViewShipmentData: false,
      canMarkReadyForAccounts: false,
      canReplyExternalQuotes: false,
      canAccessAccounts: false,
      createInvoice: false,
      editInvoice: false,
      issueTaxInvoice: false,
      viewCustomerStatements: false,
      exportCustomerStatements: false,
      sendFinancialDocuments: false,
      canUseTieredPricing: false,
      canManageBackups: false,
    }
  }

  if (role === "super_admin") {
    return {
      staffCategory: "admin",
      readOnly: false,
      canSendAlerts: true,
      canReviewDocuments: true,
      canManageCustomers: true,
      canViewShipmentData: true,
      canMarkReadyForAccounts: true,
      canReplyExternalQuotes: true,
      canAccessAccounts: true,
      createInvoice: true,
      editInvoice: true,
      issueTaxInvoice: true,
      viewCustomerStatements: true,
      exportCustomerStatements: true,
      sendFinancialDocuments: true,
      canUseTieredPricing: true,
      canManageBackups: true,
    }
  }

  const p = rawPermissions ?? {}
  const rawCat = asString(p.staffCategory)
  const staffCategory: StaffRoleCategory =
    rawCat === "accounts" || rawCat === "designer" || rawCat === "operations"
      ? rawCat
      : "operations"

  if (staffCategory === "designer" || p.readOnly === true) {
    return {
      staffCategory: "designer",
      readOnly: true,
      canSendAlerts: false,
      canReviewDocuments: p.canReviewDocuments !== false,
      canManageCustomers: p.canManageCustomers !== false,
      canViewShipmentData: p.canViewShipmentData !== false,
      canMarkReadyForAccounts: false,
      canReplyExternalQuotes: false,
      canAccessAccounts: p.canAccessAccounts !== false,
      createInvoice: false,
      editInvoice: false,
      issueTaxInvoice: false,
      viewCustomerStatements: p.viewCustomerStatements !== false,
      exportCustomerStatements: false,
      sendFinancialDocuments: false,
      canUseTieredPricing: false,
      canManageBackups: p.canManageBackups === true,
    }
  }

  const base: SanitizedStaffPermissions = {
    staffCategory,
    readOnly: false,
    canSendAlerts: asBool(p.canSendAlerts, staffCategory === "operations"),
    canReviewDocuments: asBool(p.canReviewDocuments, false),
    canManageCustomers: asBool(p.canManageCustomers, false),
    canViewShipmentData: asBool(
      p.canViewShipmentData,
      p.canViewRequests !== undefined ? asBool(p.canViewRequests) : staffCategory === "operations",
    ),
    canMarkReadyForAccounts: asBool(p.canMarkReadyForAccounts, staffCategory === "operations"),
    canReplyExternalQuotes: asBool(p.canReplyExternalQuotes, false),
    canAccessAccounts: asBool(p.canAccessAccounts, false),
    createInvoice: asBool(p.createInvoice, false),
    editInvoice: asBool(p.editInvoice, false),
    issueTaxInvoice: asBool(p.issueTaxInvoice, false),
    viewCustomerStatements: asBool(p.viewCustomerStatements, false),
    exportCustomerStatements: asBool(p.exportCustomerStatements, false),
    sendFinancialDocuments: asBool(p.sendFinancialDocuments, false),
    canUseTieredPricing: asBool(p.canUseTieredPricing, false),
    canManageBackups: asBool(p.canManageBackups, false),
  }

  if (staffCategory === "operations") {
    for (const key of FINANCIAL_PERMISSION_KEYS) {
      base[key] = false
    }
  }

  return base
}

/**
 * Evaluates whether a staff member may reply to a specific WhatsApp conversation,
 * matching `lib/whatsapp/inbox.ts` (`can_reply` + 24h `replyUntil` + `state === 'open'`).
 */
export function evaluateWhatsAppReplyAccess(params: {
  role: MobileUserRole | null
  readOnly: boolean
  userId: string
  hasChannelMembership: boolean
  conversationState: "open" | "closed"
  assigneeId: string | null
  replyUntilMs: number
  nowMs?: number
}): { canReply: boolean; reason: PermissionAccessReason } {
  if (!isStaffRole(params.role)) {
    return { canReply: false, reason: "non_staff_role" }
  }
  const now = params.nowMs ?? Date.now()
  if (params.role !== "super_admin") {
    if (params.readOnly) {
      return { canReply: false, reason: "read_only_designer" }
    }
    if (!params.hasChannelMembership) {
      return { canReply: false, reason: "missing_whatsapp_membership" }
    }
    if (params.assigneeId && params.assigneeId !== params.userId) {
      return { canReply: false, reason: "whatsapp_assigned_to_other" }
    }
  }
  if (params.conversationState !== "open" || params.replyUntilMs <= now) {
    return { canReply: false, reason: "whatsapp_reply_window_expired" }
  }
  return {
    canReply: true,
    reason: params.role === "super_admin" ? "super_admin_full" : "granted_by_server",
  }
}

/**
 * Builds the full Read vs Reply capability matrix for a NileLink account against
 * website `v1.0` rules (zero side effects; safe for both live sessions and tests).
 */
export function resolveTeamAccessMatrix(params: {
  userId: string
  fullName: string
  email: string
  role: MobileUserRole | null
  status?: string | null
  isSubAccount?: boolean
  verifiedByCompany?: boolean
  rawPermissions?: Record<string, unknown> | null
  channels?: LiveChannelAccessContext
  isNativeClient: boolean
  checkedAtIso?: string
}): TeamAccessMatrixSnapshot {
  const status = (params.status ?? "active").trim().toLowerCase()
  const isActive = ACTIVE_USER_STATUSES.has(status)
  const sanitized = sanitizeMobileStaffPermissions(
    isActive ? params.role : null,
    params.rawPermissions,
  )
  const ch = params.channels ?? {}
  const staff = isActive && isStaffRole(params.role)
  const isSuper = isActive && params.role === "super_admin"
  const isRo = sanitized.readOnly

  // 1. WhatsApp Inbox (lib/whatsapp/inbox.ts: super_admin OR operations/accounts with wa_memberships)
  const waCategoryEligible =
    isSuper || (staff && (sanitized.staffCategory === "operations" || sanitized.staffCategory === "accounts"))
  const waHasMembership = isSuper || Boolean(ch.whatsappHasMembership ?? ch.whatsappConnected)
  const waCanRead = staff && waCategoryEligible && waHasMembership
  const waCanReply = waCanRead && !isRo
  const waReadReason: PermissionAccessReason = !staff
    ? isActive
      ? "non_staff_role"
      : "inactive_account"
    : isSuper
      ? "super_admin_full"
      : !waCategoryEligible
        ? "read_only_designer"
        : waHasMembership
          ? "granted_by_server"
          : "missing_whatsapp_membership"
  const waReplyReason: PermissionAccessReason = waCanReply
    ? isSuper
      ? "super_admin_full"
      : "granted_by_server"
    : isRo
      ? "read_only_designer"
      : waReadReason

  // 2. Employee Mailbox (lib/mailbox/handler.ts: own mailbox only; designer read-only cannot prepare quotations)
  const mailCanRead = staff
  const mailConnected = ch.mailboxConnected !== false
  const mailCanReply = staff && !isRo && mailConnected
  const mailReplyReason: PermissionAccessReason = !staff
    ? "non_staff_role"
    : isRo
      ? "read_only_designer"
      : !mailConnected
        ? "mailbox_not_connected"
        : isSuper
          ? "super_admin_full"
          : "granted_by_server"

  // 3. External Quotations (lib/quotation-invitations/external.ts: !designer && (super_admin || canReplyExternalQuotes))
  const extCanRead =
    staff && !isRo && (isSuper || sanitized.canReplyExternalQuotes || ch.externalQuotesEndpointAllowed === true)
  const extCanReply = extCanRead && !isRo
  const extReason: PermissionAccessReason = !staff
    ? "non_staff_role"
    : isRo
      ? "read_only_designer"
      : extCanRead
        ? isSuper
          ? "super_admin_full"
          : "granted_by_server"
        : "missing_permission"

  // 4. Accounting (lib/auth/accounts-access.ts + staff-categories.ts)
  const accCanRead = staff && (isSuper || sanitized.canAccessAccounts)
  const accCanWrite =
    accCanRead && !isRo && (isSuper || sanitized.createInvoice || sanitized.editInvoice || sanitized.canAccessAccounts)
  const accReadReason: PermissionAccessReason = !staff
    ? "non_staff_role"
    : isSuper
      ? "super_admin_full"
      : sanitized.staffCategory === "operations"
        ? "operations_no_finance"
        : accCanRead
          ? "granted_by_server"
          : "missing_permission"

  // 5. Service Requests & Shipments
  const reqCanRead = staff && (isSuper || sanitized.canViewShipmentData)
  const reqCanWrite = reqCanRead && !isRo

  // 6. Document Review Queue
  const docCanRead = staff && (isSuper || sanitized.canReviewDocuments)
  const docCanWrite = docCanRead && !isRo

  // 7. Customers Directory
  const custCanRead =
    staff && (isSuper || sanitized.canManageCustomers || sanitized.canReviewDocuments || sanitized.canAccessAccounts)
  const custCanWrite = staff && !isRo && (isSuper || sanitized.canManageCustomers)

  // 8. Staff & Roles Management
  const staffMgmtRead = staff
  const staffMgmtWrite = isSuper

  const modules: ModulePermissionDecision[] = [
    {
      moduleKey: "whatsapp_inbox",
      arTitle: "صندوق واتساب الشركة",
      enTitle: "Company WhatsApp Inbox",
      arSummary: "قراءة المحادثات والرد ضمن نافذة 24 ساعة وعضوية القسم المعتمدة",
      enSummary: "Department-scoped WhatsApp queue with 24h reply-window & membership checks",
      endpointPath: "/api/admin/whatsapp/conversations",
      requiresOriginOnWrite: true,
      canRead: waCanRead,
      canReply: waCanReply,
      readReason: waReadReason,
      replyReason: waReplyReason,
      badgeCount: waCanRead && typeof ch.whatsappUnread === "number" ? ch.whatsappUnread : null,
    },
    {
      moduleKey: "employee_mailbox",
      arTitle: "صندوق بريد الموظف",
      enTitle: "Employee Mailbox",
      arSummary: "بريد الموظف الشخصي فقط عبر خادم الموقع (تشفير AES-GCM بدون كشف كلمات المرور)",
      enSummary: "Own mailbox only via server gateway (AES-GCM sealed credentials)",
      endpointPath: "/api/admin/mailbox",
      requiresOriginOnWrite: true,
      canRead: mailCanRead,
      canReply: mailCanReply,
      readReason: staff ? (isSuper ? "super_admin_full" : "granted_by_server") : "non_staff_role",
      replyReason: mailReplyReason,
      badgeCount: mailCanRead && typeof ch.mailboxUnread === "number" ? ch.mailboxUnread : null,
    },
    {
      moduleKey: "external_quotations",
      arTitle: "طلبات عروض الأسعار الخارجية",
      enTitle: "External Quotation Requests",
      arSummary: "عرض طلبات الزوار والرد عبر رابط الدعوة مع عداد غير المقروء لكل موظف",
      enSummary: "External quote queue, per-staff seen counter, and invitation reply flow",
      endpointPath: "/api/admin/external-quotations",
      requiresOriginOnWrite: true,
      canRead: extCanRead,
      canReply: extCanReply,
      readReason: extReason,
      replyReason: extReason,
      badgeCount: extCanRead && typeof ch.externalQuotesUnread === "number" ? ch.externalQuotesUnread : null,
    },
    {
      moduleKey: "accounting",
      arTitle: "الحسابات والخزينة",
      enTitle: "Accounting & Ledger",
      arSummary: "فصل تام بين العمليات والحسابات (لا يظهر لفريق العمليات)",
      enSummary: "Strict Operations vs Accounts separation (hidden from operations staff)",
      endpointPath: "/api/admin/accounting/*",
      requiresOriginOnWrite: true,
      canRead: accCanRead,
      canReply: accCanWrite,
      readReason: accReadReason,
      replyReason: accCanWrite
        ? isSuper
          ? "super_admin_full"
          : "granted_by_server"
        : isRo
          ? "read_only_designer"
          : accReadReason,
      badgeCount: null,
    },
    {
      moduleKey: "service_requests",
      arTitle: "طلبات العملاء والتشغيل",
      enTitle: "Service Requests & Operations",
      arSummary: "متابعة الطلبات وتحديث المراحل وإرسال عروض الأسعار",
      enSummary: "Manage active shipment requests, milestones, UCR & customer quotes",
      endpointPath: "/api/admin/requests",
      requiresOriginOnWrite: true,
      canRead: reqCanRead,
      canReply: reqCanWrite,
      readReason: reqCanRead ? (isSuper ? "super_admin_full" : "granted_by_server") : "missing_permission",
      replyReason: reqCanWrite
        ? isSuper
          ? "super_admin_full"
          : "granted_by_server"
        : isRo
          ? "read_only_designer"
          : "missing_permission",
      badgeCount: null,
    },
    {
      moduleKey: "document_review",
      arTitle: "مراجعة الوثائق والامتثال",
      enTitle: "Document Review Queue",
      arSummary: "فحص السجل التجاري والبطاقة الضريبية ومستندات الشحنات",
      enSummary: "Approve or reject company compliance & shipment documents",
      endpointPath: "/api/admin/documents",
      requiresOriginOnWrite: false,
      canRead: docCanRead,
      canReply: docCanWrite,
      readReason: docCanRead ? (isSuper ? "super_admin_full" : "granted_by_server") : "missing_permission",
      replyReason: docCanWrite
        ? isSuper
          ? "super_admin_full"
          : "granted_by_server"
        : isRo
          ? "read_only_designer"
          : "missing_permission",
      badgeCount: null,
    },
    {
      moduleKey: "customers_directory",
      arTitle: "دليل العملاء والحسابات الفرعية",
      enTitle: "Customers & Sub-Accounts",
      arSummary: "عرض الشركات وحالة الامتثال وتغيير حالة العميل للمصرح لهم",
      enSummary: "Inspect client companies, sub-account counts, and compliance state",
      endpointPath: "/api/admin/customers",
      requiresOriginOnWrite: false,
      canRead: custCanRead,
      canReply: custCanWrite,
      readReason: custCanRead ? (isSuper ? "super_admin_full" : "granted_by_server") : "missing_permission",
      replyReason: custCanWrite
        ? isSuper
          ? "super_admin_full"
          : "granted_by_server"
        : isRo
          ? "read_only_designer"
          : "missing_permission",
      badgeCount: null,
    },
    {
      moduleKey: "staff_management",
      arTitle: "إدارة فريق العمل والصلاحيات",
      enTitle: "Staff Accounts & Permissions",
      arSummary: "قراءة قائمة الفريق للموظفين؛ التعديل والإنشاء للمدير العام فقط",
      enSummary: "Staff list read access; creating or modifying staff is Super Admin only",
      endpointPath: "/api/admin/staff",
      requiresOriginOnWrite: true,
      canRead: staffMgmtRead,
      canReply: staffMgmtWrite,
      readReason: staffMgmtRead ? (isSuper ? "super_admin_full" : "granted_by_server") : "non_staff_role",
      replyReason: staffMgmtWrite ? "super_admin_full" : "missing_permission",
      badgeCount: null,
    },
  ]

  return {
    userId: params.userId,
    fullName: params.fullName,
    email: params.email,
    role: params.role,
    status,
    isSubAccount: Boolean(params.isSubAccount),
    verifiedByCompany: Boolean(params.verifiedByCompany),
    staffCategory: sanitized.staffCategory,
    readOnly: sanitized.readOnly,
    sanitizedPermissions: sanitized,
    modules,
    originPolicyMode: params.isNativeClient
      ? "native_approved_origin"
      : "web_browser_same_origin",
    otpAndPermissionsProtected: true,
    checkedAtIso: params.checkedAtIso ?? new Date().toISOString(),
  }
}

/**
 * Builds Origin compatibility headers for website `v1.0` write endpoints (`POST`/`PUT`/`PATCH`/`DELETE`):
 * - On Native iOS/Android (`isNativeClient === true`), attaches the approved `baseUrl` origin
 *   plus `x-nilelink-client: mobile-native` ONLY for non-GET/HEAD requests targeting approved
 *   NileLink hosts (so the 32 `origin === url.origin` endpoints accept authenticated native
 *   sessions without disabling Web CSRF checks!).
 * - On Web browsers (`isNativeClient === false`), returns `{}` so the browser's genuine
 *   Same-Origin `Origin` protection is preserved 100% untouched.
 */
export function buildMobileOriginCompatibilityHeaders(params: {
  baseUrl: string
  method?: string
  isNativeClient: boolean
  allowedHosts?: readonly string[]
}): Record<string, string> {
  if (!params.isNativeClient) return {}
  const method = (params.method ?? "GET").toUpperCase()
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return {}

  let parsed: URL
  try {
    parsed = new URL(params.baseUrl)
  } catch {
    return {}
  }

  const allowed = params.allowedHosts ?? DEFAULT_ALLOWED_API_HOSTS
  const host = parsed.hostname.toLowerCase()
  const isApprovedHost = allowed.some((h) => h.toLowerCase() === host)
  const isSecureOrApproved = parsed.protocol === "https:" && isApprovedHost

  if (!isSecureOrApproved) {
    return {}
  }

  return {
    origin: parsed.origin,
    "x-nilelink-client": "mobile-native",
  }
}

/**
 * Company Sub-Account Management Rules (`app/api/portal/sub-accounts/route.ts`):
 * - ONLY an active main company user (`customer` or `customer_admin` with `isSubAccount !== true`)
 *   may list, create, verify, unverify, activate, or suspend employee sub-accounts.
 * - Sub-accounts (`isSubAccount === true`) are strictly blocked from managing sub-accounts.
 */
export function canActorManageSubAccounts(actor: {
  role: MobileUserRole | null | undefined
  status?: string | null
  isSubAccount?: boolean
  customerId?: string | null
}): boolean {
  if (!isCustomerRole(actor.role)) return false
  if (actor.isSubAccount) return false
  if (!actor.customerId || !actor.customerId.trim()) return false
  const st = (actor.status ?? "active").trim().toLowerCase()
  return ACTIVE_USER_STATUSES.has(st)
}

export function canActorOperateOnSubAccount(
  actor: {
    role: MobileUserRole | null | undefined
    status?: string | null
    isSubAccount?: boolean
    customerId?: string | null
  },
  target: Pick<CompanySubAccountRecord, "customerId">,
): boolean {
  if (!canActorManageSubAccounts(actor)) return false
  return Boolean(target.customerId && target.customerId === actor.customerId)
}

export function parseSubAccountsResponse(
  raw: unknown,
  fallbackCustomerId: string | null = null,
): CompanySubAccountRecord[] {
  if (!raw || typeof raw !== "object") return []
  const obj = raw as Record<string, unknown>
  const list = Array.isArray(obj.subAccounts) ? obj.subAccounts : []
  return list
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
    .map((item) => {
      const firstName = asString(item.firstName)
      const lastName = asString(item.lastName)
      const email = asString(item.email)
      return {
        id: asString(item.id),
        firstName,
        lastName,
        name: asString(item.name, `${firstName} ${lastName}`.trim() || email),
        email,
        phone: asString(item.phone),
        jobTitle: asString(item.jobTitle),
        role: asString(item.role, "customer"),
        status: asString(item.status, "pending_verification"),
        customerId: asString(item.customerId, fallbackCustomerId ?? "") || fallbackCustomerId,
        emailVerified: Boolean(item.emailVerified),
        verifiedByCompany: Boolean(item.verifiedByCompany),
        verifiedByCompanyAt: typeof item.verifiedByCompanyAt === "string" ? item.verifiedByCompanyAt : null,
        parentUserId: typeof item.parentUserId === "string" ? item.parentUserId : null,
        lastLoginAt: typeof item.lastLoginAt === "string" ? item.lastLoginAt : null,
        createdAt: typeof item.createdAt === "string" ? item.createdAt : null,
      }
    })
    .filter((rec) => rec.id.length > 0)
}

export function validateCreateSubAccountDraft(
  draft: CreateSubAccountDraft,
  locale: AppLocale,
): SubAccountFieldErrors {
  const ar = locale === "ar"
  const errors: SubAccountFieldErrors = {}
  if (draft.firstName.trim().length < 2) {
    errors.firstName = ar
      ? "الاسم الأول مطلوب (حرفان على الأقل)."
      : "First name must be at least 2 characters."
  }
  if (draft.lastName.trim().length < 1) {
    errors.lastName = ar ? "الاسم الأخير مطلوب." : "Last name is required."
  }
  if (!EMAIL_REGEX.test(draft.email.trim())) {
    errors.email = ar ? "أدخل بريدًا إلكترونيًا صحيحًا." : "Enter a valid email address."
  }
  if (draft.password.length < 8) {
    errors.password = ar
      ? "كلمة المرور يجب أن تكون 8 أحرف على الأقل."
      : "Password must be at least 8 characters."
  }
  return errors
}

export function getAccessReasonLabel(reason: PermissionAccessReason, locale: AppLocale): string {
  const ar = locale === "ar"
  switch (reason) {
    case "super_admin_full":
      return ar ? "مدير عام · صلاحية كاملة" : "Super Admin · Full Access"
    case "granted_by_server":
      return ar ? "مصرّح من الخادم" : "Granted by server"
    case "read_only_designer":
      return ar ? "للقراءة فقط (حساب مصمم)" : "Read-only (Designer role)"
    case "operations_no_finance":
      return ar ? "محظور على فريق العمليات (فصل مالي)" : "Blocked for Operations (finance isolation)"
    case "missing_whatsapp_membership":
      return ar ? "غير مضاف لعضوية قناة واتساب" : "No WhatsApp channel membership"
    case "whatsapp_reply_window_expired":
      return ar ? "انتهت نافذة الرد 24 ساعة أو المحادثة مغلقة" : "24h reply window expired or closed"
    case "whatsapp_assigned_to_other":
      return ar ? "المحادثة معيّنة لموظف آخر" : "Assigned to another staff member"
    case "mailbox_not_connected":
      return ar ? "بريد الموظف غير مربوط بعد" : "Employee mailbox not connected yet"
    case "non_staff_role":
      return ar ? "متاح لفريق نايل لينك فقط" : "Restricted to NileLink staff only"
    case "inactive_account":
      return ar ? "الحساب غير نشط" : "Account inactive"
    default:
      return ar ? "غير مصرّح لهذا الحساب" : "Not authorized for this account"
  }
}

export function createIsolatedWebPreviewAccessMatrix(
  preset: PermissionsPreviewRolePreset,
  locale: AppLocale,
): {
  matrix: TeamAccessMatrixSnapshot
  probes: EndpointCompatibilityCheck[]
} {
  const ar = locale === "ar"
  const now = new Date().toISOString()

  if (preset === "customer_sub") {
    const matrix = resolveTeamAccessMatrix({
      userId: "usr_cust_sub_09",
      fullName: ar ? "سلمى محمود (حساب فرعي)" : "Salma Mahmoud (Sub-Account)",
      email: "salma.ops@zanaty-trade.com",
      role: "customer",
      status: "active",
      isSubAccount: true,
      verifiedByCompany: true,
      rawPermissions: null,
      isNativeClient: true,
      checkedAtIso: now,
    })
    return {
      matrix,
      probes: [
        {
          id: "me",
          endpoint: "/api/auth/me",
          method: "GET",
          arLabel: "جلسة الحساب الحالية",
          enLabel: "Active Session (/api/auth/me)",
          requiresOriginHeader: false,
          status: "accessible",
          httpStatus: 200,
          detailAr: "جلسة عميل فرعي موثّقة من الشركة — معزولة تمامًا عن مسارات الفريق",
          detailEn: "Verified customer sub-account — strictly isolated from staff endpoints",
        },
        {
          id: "wa",
          endpoint: "/api/admin/whatsapp/conversations?summary=1",
          method: "GET",
          arLabel: "صندوق واتساب الشركة",
          enLabel: "Company WhatsApp Summary",
          requiresOriginHeader: false,
          status: "forbidden_for_role",
          httpStatus: 404,
          detailAr: "محجوب تمامًا عن حسابات العملاء (لا يظهر أي بيانات)",
          detailEn: "Strictly hidden from customer roles (zero data leaked)",
        },
        {
          id: "mail",
          endpoint: "/api/admin/mailbox?action=status",
          method: "GET",
          arLabel: "صندوق بريد الموظف",
          enLabel: "Employee Mailbox Status",
          requiresOriginHeader: false,
          status: "forbidden_for_role",
          httpStatus: 403,
          detailAr: "محظور 403 STAFF_REQUIRED",
          detailEn: "Blocked 403 STAFF_REQUIRED",
        },
        {
          id: "sub",
          endpoint: "/api/portal/sub-accounts",
          method: "GET",
          arLabel: "إدارة الحسابات الفرعية للشركة",
          enLabel: "Company Sub-Accounts API",
          requiresOriginHeader: false,
          status: "forbidden_for_role",
          httpStatus: 403,
          detailAr: "إدارة الحسابات الفرعية مقتصرة على الحساب الرئيسي للشركة فقط",
          detailEn: "Only the main company account can manage employee sub-accounts",
        },
      ],
    }
  }

  if (preset === "ops_wa_agent") {
    const matrix = resolveTeamAccessMatrix({
      userId: "usr_staff_ops_02",
      fullName: ar ? "أحمد طارق (عمليات وواتساب)" : "Ahmed Tarek (Ops & WhatsApp)",
      email: "ops.wa@nilelinklogistics.com",
      role: "staff",
      status: "active",
      rawPermissions: {
        staffCategory: "operations",
        readOnly: false,
        canReviewDocuments: true,
        canViewShipmentData: true,
        canMarkReadyForAccounts: true,
        canManageCustomers: false,
        canReplyExternalQuotes: false,
        canAccessAccounts: false,
        canSendAlerts: true,
      },
      channels: {
        whatsappConnected: true,
        whatsappHasMembership: true,
        whatsappUnread: 4,
        mailboxAvailable: true,
        mailboxConnected: true,
        mailboxEmail: "ahmed@nilelinklogistics.com",
        mailboxUnread: 2,
        externalQuotesEndpointAllowed: false,
      },
      isNativeClient: true,
      checkedAtIso: now,
    })
    return {
      matrix,
      probes: buildPreviewProbesFromMatrix(matrix),
    }
  }

  if (preset === "accounts_staff") {
    const matrix = resolveTeamAccessMatrix({
      userId: "usr_staff_acc_03",
      fullName: ar ? "كريم عادل (الحسابات)" : "Karim Adel (Accounts)",
      email: "accounts@nilelinklogistics.com",
      role: "staff",
      status: "active",
      rawPermissions: {
        staffCategory: "accounts",
        readOnly: false,
        canAccessAccounts: true,
        createInvoice: true,
        editInvoice: true,
        viewCustomerStatements: true,
        exportCustomerStatements: true,
        canReviewDocuments: false,
        canViewShipmentData: false,
        canReplyExternalQuotes: false,
      },
      channels: {
        whatsappConnected: false,
        whatsappHasMembership: false,
        mailboxAvailable: true,
        mailboxConnected: true,
        mailboxEmail: "accounts@nilelinklogistics.com",
        mailboxUnread: 1,
        externalQuotesEndpointAllowed: false,
      },
      isNativeClient: true,
      checkedAtIso: now,
    })
    return {
      matrix,
      probes: buildPreviewProbesFromMatrix(matrix),
    }
  }

  if (preset === "external_quotes_staff") {
    const matrix = resolveTeamAccessMatrix({
      userId: "usr_staff_sales_04",
      fullName: ar ? "ندى شريف (عروض خارجية)" : "Nada Sherif (External Quotes)",
      email: "quotes@nilelinklogistics.com",
      role: "staff",
      status: "active",
      rawPermissions: {
        staffCategory: "operations",
        readOnly: false,
        canReviewDocuments: false,
        canViewShipmentData: true,
        canManageCustomers: true,
        canReplyExternalQuotes: true,
        canAccessAccounts: false,
      },
      channels: {
        whatsappConnected: true,
        whatsappHasMembership: true,
        whatsappUnread: 1,
        mailboxAvailable: true,
        mailboxConnected: true,
        mailboxEmail: "quotes@nilelinklogistics.com",
        mailboxUnread: 5,
        externalQuotesUnread: 2,
        externalQuotesEndpointAllowed: true,
      },
      isNativeClient: true,
      checkedAtIso: now,
    })
    return {
      matrix,
      probes: buildPreviewProbesFromMatrix(matrix),
    }
  }

  if (preset === "designer_ro") {
    const matrix = resolveTeamAccessMatrix({
      userId: "usr_staff_des_05",
      fullName: ar ? "يوسف حسام (مصمم · قراءة فقط)" : "Youssef Hossam (Designer · RO)",
      email: "design@nilelinklogistics.com",
      role: "staff",
      status: "active",
      rawPermissions: {
        staffCategory: "designer",
        readOnly: true,
        canReviewDocuments: true,
        canManageCustomers: true,
        canViewShipmentData: true,
        canAccessAccounts: true,
        canReplyExternalQuotes: false,
      },
      channels: {
        whatsappConnected: false,
        whatsappHasMembership: false,
        mailboxAvailable: true,
        mailboxConnected: false,
        externalQuotesEndpointAllowed: false,
      },
      isNativeClient: true,
      checkedAtIso: now,
    })
    return {
      matrix,
      probes: buildPreviewProbesFromMatrix(matrix),
    }
  }

  // Super Admin
  const matrix = resolveTeamAccessMatrix({
    userId: "usr_admin_01",
    fullName: ar ? "محمد الزناتي (مدير عام)" : "Mohamed El-Zanaty (Super Admin)",
    email: "admin@nilelinklogistics.com",
    role: "super_admin",
    status: "active",
    rawPermissions: {
      staffCategory: "admin",
      readOnly: false,
      canReviewDocuments: true,
      canManageCustomers: true,
      canViewShipmentData: true,
      canAccessAccounts: true,
      canReplyExternalQuotes: true,
      canSendAlerts: true,
      canManageBackups: true,
    },
    channels: {
      whatsappConnected: true,
      whatsappHasMembership: true,
      whatsappUnread: 6,
      mailboxAvailable: true,
      mailboxConnected: true,
      mailboxEmail: "m.zanaty@nilelinklogistics.com",
      mailboxUnread: 3,
      externalQuotesUnread: 2,
      externalQuotesEndpointAllowed: true,
    },
    isNativeClient: true,
    checkedAtIso: now,
  })
  return {
    matrix,
    probes: buildPreviewProbesFromMatrix(matrix),
  }
}

function buildPreviewProbesFromMatrix(
  matrix: TeamAccessMatrixSnapshot,
): EndpointCompatibilityCheck[] {
  const byKey = new Map(matrix.modules.map((m) => [m.moduleKey, m]))
  const wa = byKey.get("whatsapp_inbox")!
  const mail = byKey.get("employee_mailbox")!
  const ext = byKey.get("external_quotations")!
  const acc = byKey.get("accounting")!

  return [
    {
      id: "me",
      endpoint: "/api/auth/me",
      method: "GET",
      arLabel: "جلسة الحساب والصلاحيات الحية",
      enLabel: "Live Session & Permissions (/api/auth/me)",
      requiresOriginHeader: false,
      status: "accessible",
      httpStatus: 200,
      detailAr: "جلسة موثّقة بالصلاحيات الحقيقية من Cloudflare D1",
      detailEn: "Authenticated session with live Cloudflare D1 permissions",
    },
    {
      id: "wa",
      endpoint: "/api/admin/whatsapp/conversations?summary=1",
      method: "GET",
      arLabel: "صندوق واتساب الشركة (فحص العضوية)",
      enLabel: "WhatsApp Inbox Summary & Membership",
      requiresOriginHeader: false,
      status: wa.canRead ? "accessible" : "forbidden_for_role",
      httpStatus: wa.canRead ? 200 : 404,
      detailAr: wa.canRead
        ? wa.canReply
          ? `متصل · قراءة ورد مفعّلان (${wa.badgeCount ?? 0} غير مقروء)`
          : "قراءة فقط · الرد مقيد بالصلاحية"
        : "محجوب (404) — غير مضاف لعضوية قناة واتساب أو حساب قراءة فقط",
      detailEn: wa.canRead
        ? wa.canReply
          ? `Connected · Read & Reply enabled (${wa.badgeCount ?? 0} unread)`
          : "Read-only · Reply blocked by role"
        : "Hidden (404) — no WhatsApp channel membership or read-only category",
    },
    {
      id: "wa_write",
      endpoint: "/api/admin/whatsapp/conversations/{id}",
      method: "POST",
      arLabel: "رد واتساب (توافق Origin للموبايل)",
      enLabel: "WhatsApp Reply (Mobile Origin Guard)",
      requiresOriginHeader: true,
      status: wa.canReply ? "accessible" : "forbidden_for_role",
      httpStatus: wa.canReply ? 200 : 403,
      detailAr: wa.canReply
        ? "جاهز للرد على الموبايل عبر ترويسة Origin المعتمدة مع بقاء فحص الويب"
        : "محظور الرد لهذا الحساب — فحص الخادم يمنع أي كتابة غير مصرح بها",
      detailEn: wa.canReply
        ? "Native mobile writes send approved Origin header while preserving Web CSRF"
        : "Reply blocked for this account — server rejects unauthorized writes",
    },
    {
      id: "mail",
      endpoint: "/api/admin/mailbox?action=status",
      method: "GET",
      arLabel: "صندوق بريد الموظف",
      enLabel: "Employee Mailbox Status",
      requiresOriginHeader: false,
      status: !mail.canRead
        ? "forbidden_for_role"
        : mail.canReply
          ? "accessible"
          : "not_connected",
      httpStatus: mail.canRead ? 200 : 403,
      detailAr: mail.canReply
        ? `مربوط ببريد الموظف فقط (${mail.badgeCount ?? 0} غير مقروء) · POST يتطلب Origin`
        : "حساب قراءة فقط أو البريد غير مربوط بعد",
      detailEn: mail.canReply
        ? `Connected to own mailbox only (${mail.badgeCount ?? 0} unread) · POST enforces Origin`
        : "Read-only account or employee mailbox not connected yet",
    },
    {
      id: "ext_quotes",
      endpoint: "/api/admin/external-quotations?count=1",
      method: "GET",
      arLabel: "عروض الأسعار الخارجية",
      enLabel: "External Quotations Queue",
      requiresOriginHeader: false,
      status: ext.canRead ? "accessible" : "forbidden_for_role",
      httpStatus: ext.canRead ? 200 : 403,
      detailAr: ext.canRead
        ? `مصرّح بالاطلاع والرد (${ext.badgeCount ?? 0} طلبات جديدة)`
        : "محظور 403 — يتطلب صلاحية canReplyExternalQuotes",
      detailEn: ext.canRead
        ? `Authorized to view & reply (${ext.badgeCount ?? 0} unseen)`
        : "Blocked 403 — requires canReplyExternalQuotes permission",
    },
    {
      id: "accounting",
      endpoint: "/api/admin/accounting/*",
      method: "GET",
      arLabel: "الحسابات والخزينة",
      enLabel: "Accounting & Ledger",
      requiresOriginHeader: true,
      status: acc.canRead ? "accessible" : "forbidden_for_role",
      httpStatus: acc.canRead ? 200 : 403,
      detailAr: acc.canRead
        ? acc.canReply
          ? "مصرّح بالقراءة والقيود المالية"
          : "قراءة فقط — ممنوع إضافة أو تعديل قيود"
        : "معزول تمامًا عن فريق العمليات (403)",
      detailEn: acc.canRead
        ? acc.canReply
          ? "Authorized for ledger reads & entries"
          : "Read-only — creating or editing entries blocked"
        : "Strictly isolated from Operations staff (403)",
    },
  ]
}

export function createIsolatedWebPreviewSubAccounts(
  sim: SubAccountPreviewSim,
  locale: AppLocale,
): {
  companyName: string
  customerId: string
  actorIsSubAccount: boolean
  actorEmail: string
  subAccounts: CompanySubAccountRecord[]
} {
  const ar = locale === "ar"
  const companyName = ar ? "شركة الزناتي للاستيراد والتصدير" : "El-Zanaty Import & Export Co."
  const customerId = "cust_prev_zanaty_01"

  if (sim === "sub_account") {
    return {
      companyName,
      customerId,
      actorIsSubAccount: true,
      actorEmail: "salma.ops@zanaty-trade.com",
      subAccounts: [],
    }
  }

  if (sim === "empty") {
    return {
      companyName,
      customerId,
      actorIsSubAccount: false,
      actorEmail: "moaz@zanaty-trade.com",
      subAccounts: [],
    }
  }

  return {
    companyName,
    customerId,
    actorIsSubAccount: false,
    actorEmail: "moaz@zanaty-trade.com",
    subAccounts: [
      {
        id: "sub_prev_1",
        firstName: ar ? "سلمى" : "Salma",
        lastName: ar ? "محمود" : "Mahmoud",
        name: ar ? "سلمى محمود" : "Salma Mahmoud",
        email: "salma.ops@zanaty-trade.com",
        phone: "+201012345678",
        jobTitle: ar ? "منسّقة شحن واستيراد" : "Import Operations Coordinator",
        role: "customer",
        status: "active",
        customerId,
        emailVerified: true,
        verifiedByCompany: true,
        verifiedByCompanyAt: "2026-12-20T10:15:00.000Z",
        parentUserId: "usr_prev_main_01",
        lastLoginAt: "2026-12-30T14:22:00.000Z",
        createdAt: "2026-12-20T10:15:00.000Z",
      },
      {
        id: "sub_prev_2",
        firstName: ar ? "عمر" : "Omar",
        lastName: ar ? "خالد" : "Khaled",
        name: ar ? "عمر خالد" : "Omar Khaled",
        email: "omar.docs@zanaty-trade.com",
        phone: "+201098765432",
        jobTitle: ar ? "مسؤول مستندات وتخليص" : "Customs Documentation Officer",
        role: "customer",
        status: "pending_verification",
        customerId,
        emailVerified: false,
        verifiedByCompany: false,
        verifiedByCompanyAt: null,
        parentUserId: "usr_prev_main_01",
        lastLoginAt: null,
        createdAt: "2026-12-29T09:00:00.000Z",
      },
      {
        id: "sub_prev_3",
        firstName: ar ? "طارق" : "Tarek",
        lastName: ar ? "سعيد" : "Saeed",
        name: ar ? "طارق سعيد" : "Tarek Saeed",
        email: "tarek.archive@zanaty-trade.com",
        phone: "",
        jobTitle: ar ? "مساعد متابعة سابق" : "Former Logistics Assistant",
        role: "customer",
        status: "suspended",
        customerId,
        emailVerified: true,
        verifiedByCompany: true,
        verifiedByCompanyAt: "2026-11-05T11:00:00.000Z",
        parentUserId: "usr_prev_main_01",
        lastLoginAt: "2026-12-01T16:40:00.000Z",
        createdAt: "2026-11-05T11:00:00.000Z",
      },
    ],
  }
}
