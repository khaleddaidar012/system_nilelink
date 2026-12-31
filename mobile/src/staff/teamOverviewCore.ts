/**
 * MOB-030 — NileLink Team Overview, More Menu & Live Staff Permission Guard Core.
 *
 * Pure TypeScript domain module (zero React Native dependency -> fast deterministic tests):
 * - Mirrors server `lib/auth/staff-categories.ts` & `lib/auth/accounts-access.ts` so every
 *   KPI, work queue, shortcut, and Team More entry (including Accounting per MOB-042)
 *   reflects the staff member's LIVE server permissions.
 * - Strictly blocks customer roles from every staff/admin destination.
 * - Strips restricted financial & admin metrics on the client too (defense-in-depth):
 *   a Documents-only staff member sees their review queue with ZERO financial data!
 * - Recomputes visible destinations immediately upon live refresh so mid-session
 *   permission revocation removes revoked sections at once (MOB-030 AC #2).
 */

import type { AppLocale } from "../i18n/translations"
import type { MobileUserRole } from "../services/apiContract"
import { isStaffRole } from "../navigation/routingCore"

export type StaffRoleCategory = "admin" | "operations" | "accounts" | "designer"

export interface StaffCapabilities {
  role: MobileUserRole | null
  staffCategory: StaffRoleCategory
  readOnly: boolean
  canReviewDocuments: boolean
  canManageCustomers: boolean
  canViewRequests: boolean
  canViewFinancials: boolean
  /** MOB-030 + MOB-042: Controls visibility of Accounting entry in Team Overview & Team More! */
  canAccessAccounts: boolean
  canSendAlerts: boolean
  canManageBackups: boolean
  canManageStaff: boolean
  /** MOB-043 / MOB-044: Extended v1.0 read/reply capabilities (default-safe for existing callers). */
  canAccessWhatsApp?: boolean
  canReplyExternalQuotes?: boolean
  canMarkReadyForAccounts?: boolean
  canAccessMailbox?: boolean
  canPrepareQuotation?: boolean
}

export interface StaffDocumentsQueueSummary {
  pendingReviewDocs: number
  expiringSoonDocs: number
  expiredDocs: number
}

export interface StaffRequestsQueueSummary {
  totalServiceRequests: number
  pendingServiceRequests: number
  quotePendingRequests: number
  processingRequests: number
}

export interface StaffCustomersSummary {
  totalCustomers: number
  activeCustomers: number
  warningCustomers: number
  inactiveCustomers: number
}

export interface StaffFinancialsSummary {
  totalInvoices: number
  openInvoicesCount: number
  paidInvoicesCount: number
}

export interface StaffActivityItem {
  id: string
  titleAr: string
  titleEn: string
  summaryAr: string
  summaryEn: string
  actorName: string
  createdAt: string
}

export interface StaffSystemAlert {
  id: string
  level: "critical" | "warning" | "info"
  titleAr: string
  titleEn: string
  messageAr: string
  messageEn: string
}

export interface StaffOverviewSnapshot {
  timestamp: string
  systemStatus: "healthy" | "warning" | "critical"
  capabilities: StaffCapabilities
  workQueues: {
    documents: StaffDocumentsQueueSummary | null
    requests: StaffRequestsQueueSummary | null
    customers: StaffCustomersSummary | null
    financials: StaffFinancialsSummary | null
  }
  recentActivity: StaffActivityItem[]
  alerts: StaffSystemAlert[]
}

export type TeamDestinationKey =
  | "staff_home"
  | "staff_requests"
  | "staff_documents"
  | "staff_customers"
  | "staff_accounting"
  | "staff_whatsapp_inbox"
  | "staff_mailbox"
  | "staff_external_quotations"
  | "staff_messages"
  | "staff_permissions_access"
  | "staff_more"
  | "settings"

export interface TeamMenuDestination {
  key: TeamDestinationKey
  arTitle: string
  enTitle: string
  arSubtitle: string
  enSubtitle: string
  badgeCount?: number | null
  section: "workspace" | "finance" | "account"
}

export type TeamPreviewRolePreset = "super_admin" | "docs_staff" | "accounts_staff" | "designer"

function asNumber(value: unknown, fallback = 0): number {
  const n = typeof value === "number" ? value : Number(value)
  return Number.isFinite(n) ? n : fallback
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback
}

/**
 * Derives live `StaffCapabilities` strictly from server `GET /api/auth/me` or
 * `GET /api/admin/overview` permissions payload. Customers always get all-false!
 */
export function resolveStaffCapabilities(params: {
  role: MobileUserRole | null | undefined
  rawPermissions?: Record<string, unknown> | null
}): StaffCapabilities {
  const role = params.role ?? null
  if (!isStaffRole(role)) {
    return {
      role,
      staffCategory: "operations",
      readOnly: true,
      canReviewDocuments: false,
      canManageCustomers: false,
      canViewRequests: false,
      canViewFinancials: false,
      canAccessAccounts: false,
      canSendAlerts: false,
      canManageBackups: false,
      canManageStaff: false,
      canAccessWhatsApp: false,
      canReplyExternalQuotes: false,
      canMarkReadyForAccounts: false,
      canAccessMailbox: false,
      canPrepareQuotation: false,
    }
  }

  const isSuperAdmin = role === "super_admin"
  const p = params.rawPermissions ?? {}
  const rawCat = asString(p.staffCategory)
  const staffCategory: StaffRoleCategory =
    isSuperAdmin
      ? "admin"
      : rawCat === "accounts" || rawCat === "designer" || rawCat === "operations"
        ? rawCat
        : "operations"
  const readOnly = staffCategory === "designer" || p.readOnly === true

  const canAccessAccounts =
    isSuperAdmin || (staffCategory !== "operations" && p.canAccessAccounts === true)
  const canViewFinancials =
    isSuperAdmin ||
    canAccessAccounts ||
    (staffCategory !== "operations" &&
      (p.canViewFinancials === true ||
        p.createInvoice === true ||
        p.editInvoice === true ||
        p.issueTaxInvoice === true ||
        p.viewCustomerStatements === true))

  return {
    role,
    staffCategory,
    readOnly,
    canReviewDocuments: isSuperAdmin || p.canReviewDocuments === true,
    canManageCustomers: isSuperAdmin || p.canManageCustomers === true,
    canViewRequests:
      isSuperAdmin ||
      p.canViewRequests === true ||
      (p.canViewRequests !== false && p.canViewShipmentData !== false),
    canViewFinancials,
    canAccessAccounts,
    canSendAlerts: isSuperAdmin || (!readOnly && p.canSendAlerts === true),
    canManageBackups: isSuperAdmin || p.canManageBackups === true,
    canManageStaff: isSuperAdmin,
    canAccessWhatsApp:
      isSuperAdmin ||
      (!readOnly &&
        (staffCategory === "operations" || staffCategory === "accounts") &&
        p.canAccessWhatsApp !== false),
    canReplyExternalQuotes: isSuperAdmin || (!readOnly && p.canReplyExternalQuotes === true),
    canMarkReadyForAccounts:
      isSuperAdmin ||
      (!readOnly &&
        (p.canMarkReadyForAccounts === true ||
          (p.canMarkReadyForAccounts === undefined && staffCategory === "operations"))),
    canAccessMailbox: true,
    canPrepareQuotation: !readOnly,
  }
}

/**
 * Parses `GET /api/admin/overview` and strictly strips any section not authorized by
 * live server capabilities (defense-in-depth so Documents staff NEVER sees financial KPIs!).
 */
export function parseStaffOverviewResponse(
  raw: Record<string, unknown>,
  fallbackRole: MobileUserRole | null = "staff",
): StaffOverviewSnapshot {
  const rawPerms =
    raw.permissions && typeof raw.permissions === "object"
      ? (raw.permissions as Record<string, unknown>)
      : null
  const effectiveRole =
    rawPerms && typeof rawPerms.role === "string"
      ? (rawPerms.role as MobileUserRole)
      : fallbackRole
  const capabilities = resolveStaffCapabilities({ role: effectiveRole, rawPermissions: rawPerms })

  const wq =
    raw.workQueues && typeof raw.workQueues === "object"
      ? (raw.workQueues as Record<string, unknown>)
      : {}

  const rawDocs =
    wq.documents && typeof wq.documents === "object"
      ? (wq.documents as Record<string, unknown>)
      : null
  const rawReqs =
    wq.requests && typeof wq.requests === "object"
      ? (wq.requests as Record<string, unknown>)
      : null
  const rawCusts =
    wq.customers && typeof wq.customers === "object"
      ? (wq.customers as Record<string, unknown>)
      : null
  const rawFin =
    wq.financials && typeof wq.financials === "object"
      ? (wq.financials as Record<string, unknown>)
      : null

  const recentActivity: StaffActivityItem[] = Array.isArray(raw.recentActivity)
    ? raw.recentActivity
        .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === "object"))
        .slice(0, 8)
        .map((item) => ({
          id: asString(item.id, String(Math.random())),
          titleAr: asString(item.titleAr, asString(item.titleEn, "نشاط")),
          titleEn: asString(item.titleEn, asString(item.titleAr, "Activity")),
          summaryAr: asString(item.summaryAr, ""),
          summaryEn: asString(item.summaryEn, ""),
          actorName: asString(item.actorName, "System"),
          createdAt: asString(item.createdAt, new Date().toISOString()),
        }))
    : []

  const alerts: StaffSystemAlert[] = Array.isArray(raw.alerts)
    ? raw.alerts
        .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === "object"))
        .map((a) => ({
          id: asString(a.id, String(Math.random())),
          level: a.level === "critical" || a.level === "warning" ? a.level : "info",
          titleAr: asString(a.titleAr, asString(a.titleEn)),
          titleEn: asString(a.titleEn, asString(a.titleAr)),
          messageAr: asString(a.messageAr, asString(a.messageEn)),
          messageEn: asString(a.messageEn, asString(a.messageAr)),
        }))
    : []

  const statusVal = asString(raw.systemStatus)
  const systemStatus: "healthy" | "warning" | "critical" =
    statusVal === "critical" || statusVal === "warning" ? statusVal : "healthy"

  return {
    timestamp: asString(raw.timestamp, new Date().toISOString()),
    systemStatus,
    capabilities,
    workQueues: {
      documents:
        capabilities.canReviewDocuments && rawDocs
          ? {
              pendingReviewDocs: asNumber(rawDocs.pendingReviewDocs),
              expiringSoonDocs: asNumber(rawDocs.expiringSoonDocs),
              expiredDocs: asNumber(rawDocs.expiredDocs),
            }
          : null,
      requests:
        capabilities.canViewRequests && rawReqs
          ? {
              totalServiceRequests: asNumber(rawReqs.totalServiceRequests),
              pendingServiceRequests: asNumber(rawReqs.pendingServiceRequests),
              quotePendingRequests: asNumber(rawReqs.quotePendingRequests),
              processingRequests: asNumber(rawReqs.processingRequests),
            }
          : null,
      customers:
        (capabilities.canManageCustomers ||
          capabilities.canReviewDocuments ||
          capabilities.canViewFinancials) &&
        rawCusts
          ? {
              totalCustomers: asNumber(rawCusts.totalCustomers),
              activeCustomers: asNumber(rawCusts.activeCustomers),
              warningCustomers: asNumber(rawCusts.warningCustomers),
              inactiveCustomers: asNumber(rawCusts.inactiveCustomers),
            }
          : null,
      // Strictly null unless live server permissions grant financial visibility!
      financials:
        capabilities.canViewFinancials && rawFin
          ? {
              totalInvoices: asNumber(rawFin.totalInvoices),
              openInvoicesCount: asNumber(rawFin.openInvoicesCount),
              paidInvoicesCount: asNumber(rawFin.paidInvoicesCount),
            }
          : null,
    },
    recentActivity,
    alerts,
  }
}

export function canStaffAccessDestination(
  destination: TeamDestinationKey,
  capabilities: StaffCapabilities,
): boolean {
  if (!isStaffRole(capabilities.role)) return false
  switch (destination) {
    case "staff_home":
    case "staff_more":
    case "staff_messages":
    case "staff_permissions_access":
    case "settings":
      return true
    case "staff_requests":
      return capabilities.canViewRequests
    case "staff_documents":
      return capabilities.canReviewDocuments
    case "staff_customers":
      return (
        capabilities.canManageCustomers ||
        capabilities.canReviewDocuments ||
        capabilities.canViewFinancials
      )
    case "staff_accounting":
      return capabilities.canAccessAccounts
    case "staff_whatsapp_inbox":
      return Boolean(
        capabilities.role === "super_admin" ||
          (!capabilities.readOnly &&
            capabilities.staffCategory !== "designer" &&
            capabilities.canAccessWhatsApp !== false),
      )
    case "staff_mailbox":
      return isStaffRole(capabilities.role)
    case "staff_external_quotations":
      return Boolean(
        capabilities.role === "super_admin" ||
          (!capabilities.readOnly &&
            capabilities.staffCategory !== "designer" &&
            capabilities.canReplyExternalQuotes === true),
      )
    default:
      return false
  }
}

/**
 * Returns ONLY the authorized Team More menu destinations for the active staff member.
 * Strictly includes Accounting (`الحسابات`) ONLY when `canAccessAccounts === true` (MOB-042).
 */
export function getVisibleTeamMoreDestinations(
  capabilities: StaffCapabilities,
  queues?: StaffOverviewSnapshot["workQueues"] | null,
  whatsAppUnreadCount?: number | null,
  mailboxUnreadCount?: number | null,
  externalQuotesUnreadCount?: number | null,
): TeamMenuDestination[] {
  if (!isStaffRole(capabilities.role)) return []
  const items: TeamMenuDestination[] = []

  if (capabilities.canAccessAccounts) {
    items.push({
      key: "staff_accounting",
      arTitle: "الحسابات والخزينة",
      enTitle: "Accounting",
      arSubtitle: "لوحة الحسابات، دليل الجهات، كشف الحساب، التحويل الجمركي وإقفال الشهر",
      enSubtitle: "Accounting overview, ledger directory, statements, FX & month close",
      badgeCount: queues?.financials?.openInvoicesCount ?? null,
      section: "finance",
    })
  }

  if (canStaffAccessDestination("staff_external_quotations", capabilities)) {
    items.push({
      key: "staff_external_quotations",
      arTitle: "عروض الأسعار الخارجية",
      enTitle: "External Quotations",
      arSubtitle: "طلبات التسعير الواردة من الموقع الخارجي وعداد الجديد وتجهيز الرد",
      enSubtitle: "Public website quote inquiries, per-staff new badge & quotation reply",
      badgeCount:
        externalQuotesUnreadCount && externalQuotesUnreadCount > 0
          ? externalQuotesUnreadCount
          : null,
      section: "workspace",
    })
  }

  if (canStaffAccessDestination("staff_whatsapp_inbox", capabilities)) {
    items.push({
      key: "staff_whatsapp_inbox",
      arTitle: "صندوق واتساب الشركة",
      enTitle: "Company WhatsApp Inbox",
      arSubtitle: "محادثات عملاء واتساب حسب القسم، الفلاتر الستة وحالة التعيين (منفصل عن محادثات البوابة)",
      enSubtitle: "Department WhatsApp conversations, 6 queue filters & assignment (separate from portal chat)",
      badgeCount: whatsAppUnreadCount && whatsAppUnreadCount > 0 ? whatsAppUnreadCount : null,
      section: "workspace",
    })
  }

  if (canStaffAccessDestination("staff_mailbox", capabilities)) {
    items.push({
      key: "staff_mailbox",
      arTitle: "صندوق بريد الموظف",
      enTitle: "Employee Mailbox",
      arSubtitle: "ربط بريد العمل، الوارد والمرسل والمحذوفات، عرض المحادثات والعرض الفردي والويب ميل",
      enSubtitle: "Connect work email, deduplicated folders, thread & single views, and webmail",
      badgeCount: mailboxUnreadCount && mailboxUnreadCount > 0 ? mailboxUnreadCount : null,
      section: "workspace",
    })
  }

  if (capabilities.canViewRequests) {
    items.push({
      key: "staff_requests",
      arTitle: "طلبات العملاء والتشغيل",
      enTitle: "Requests & Operations",
      arSubtitle: "متابعة الطلبات النشطة والمراحل والتسعير وأرقام UCR",
      enSubtitle: "Active requests, milestones, pricing & UCR operations",
      badgeCount: queues?.requests?.pendingServiceRequests ?? null,
      section: "workspace",
    })
  }

  if (capabilities.canReviewDocuments) {
    items.push({
      key: "staff_documents",
      arTitle: "طابور مراجعة الوثائق",
      enTitle: "Document Review Queue",
      arSubtitle: "اعتماد ورفض المستندات وتنبيهات انتهاء الصلاحية",
      enSubtitle: "Approve/reject company & request files and expiry warnings",
      badgeCount: queues?.documents?.pendingReviewDocs ?? null,
      section: "workspace",
    })
  }

  if (
    capabilities.canManageCustomers ||
    capabilities.canReviewDocuments ||
    capabilities.canViewFinancials
  ) {
    items.push({
      key: "staff_customers",
      arTitle: "دليل العملاء والشركات",
      enTitle: "Customers Directory",
      arSubtitle: "بحث عن الشركات ومراجعة حالة الامتثال والملفات",
      enSubtitle: "Search customer companies, compliance health & files",
      badgeCount: queues?.customers?.totalCustomers ?? null,
      section: "workspace",
    })
  }

  items.push(
    {
      key: "staff_permissions_access",
      arTitle: "الصلاحيات وحالة الربط",
      enTitle: "Permissions & Access Matrix",
      arSubtitle: "مراجعة صلاحيات القراءة والرد لواتساب والبريد والعروض والحسابات",
      enSubtitle: "Live read/reply matrix for WhatsApp, Mailbox, Quotes & API Origin",
      section: "account",
    },
    {
      key: "staff_messages",
      arTitle: "المحادثات الداخلية والعملاء",
      enTitle: "Team & Client Messages",
      arSubtitle: "الردود المباشرة مع العملاء ومجموعات الفريق الداخلية",
      enSubtitle: "Direct client conversations & internal staff channels",
      section: "account",
    },
    {
      key: "settings",
      arTitle: "الإعدادات واللغة والمظهر",
      enTitle: "Settings & Preferences",
      arSubtitle: "اللغة، المظهر، الإشعارات وصوت التنبيه",
      enSubtitle: "Language, theme, notifications & sound",
      section: "account",
    },
  )

  return items
}

export function createIsolatedWebPreviewStaffOverview(
  preset: TeamPreviewRolePreset,
  locale: AppLocale,
): StaffOverviewSnapshot {
  const ar = locale === "ar"
  const now = new Date().toISOString()

  if (preset === "docs_staff") {
    return parseStaffOverviewResponse(
      {
        timestamp: now,
        systemStatus: "healthy",
        permissions: {
          role: "staff",
          staffCategory: "operations",
          readOnly: false,
          canReviewDocuments: true,
          canManageCustomers: false,
          canViewRequests: false,
          canViewShipmentData: false,
          canViewFinancials: false,
          canAccessAccounts: false,
          canSendAlerts: true,
          canManageBackups: false,
        },
        workQueues: {
          documents: { pendingReviewDocs: 7, expiringSoonDocs: 4, expiredDocs: 1 },
          requests: null,
          customers: { totalCustomers: 42, activeCustomers: 36, warningCustomers: 5, inactiveCustomers: 1 },
          // Strictly null — zero financial numbers exposed to Documents-only staff!
          financials: null,
        },
        recentActivity: [
          {
            id: "act_doc_1",
            titleAr: "رفع مستند جديد للمراجعة",
            titleEn: "New document awaiting review",
            summaryAr: "البطاقة الضريبية — شركة الزناتي للاستيراد",
            summaryEn: "Tax Card — Zanaty Import Co.",
            actorName: ar ? "نظام البوابة" : "Portal System",
            createdAt: now,
          },
        ],
        alerts: [],
      },
      "staff",
    )
  }

  if (preset === "accounts_staff") {
    return parseStaffOverviewResponse(
      {
        timestamp: now,
        systemStatus: "healthy",
        permissions: {
          role: "staff",
          staffCategory: "accounts",
          readOnly: false,
          canReviewDocuments: false,
          canManageCustomers: false,
          canViewRequests: false,
          canViewShipmentData: false,
          canViewFinancials: true,
          canAccessAccounts: true,
          canSendAlerts: false,
          canManageBackups: false,
        },
        workQueues: {
          documents: null,
          requests: null,
          customers: { totalCustomers: 42, activeCustomers: 36, warningCustomers: 5, inactiveCustomers: 1 },
          financials: { totalInvoices: 64, openInvoicesCount: 9, paidInvoicesCount: 55 },
        },
        recentActivity: [
          {
            id: "act_fin_1",
            titleAr: "تسجيل دفعة جزئية على فاتورة",
            titleEn: "Partial invoice payment recorded",
            summaryAr: "INV-2026-0041 — شركة الزناتي",
            summaryEn: "INV-2026-0041 — Zanaty Co.",
            actorName: ar ? "كريم عادل" : "Karim Adel",
            createdAt: now,
          },
        ],
        alerts: [],
      },
      "staff",
    )
  }

  // Super Admin or Read-Only Designer
  const isDesigner = preset === "designer"
  return parseStaffOverviewResponse(
    {
      timestamp: now,
      systemStatus: "healthy",
      permissions: {
        role: isDesigner ? "staff" : "super_admin",
        staffCategory: isDesigner ? "designer" : "admin",
        readOnly: isDesigner,
        canReviewDocuments: true,
        canManageCustomers: true,
        canViewRequests: true,
        canViewShipmentData: true,
        canViewFinancials: true,
        canAccessAccounts: true,
        canSendAlerts: !isDesigner,
        canManageBackups: true,
      },
      workQueues: {
        documents: { pendingReviewDocs: 7, expiringSoonDocs: 4, expiredDocs: 1 },
        requests: {
          totalServiceRequests: 58,
          pendingServiceRequests: 14,
          quotePendingRequests: 5,
          processingRequests: 6,
        },
        customers: { totalCustomers: 42, activeCustomers: 36, warningCustomers: 5, inactiveCustomers: 1 },
        financials: { totalInvoices: 64, openInvoicesCount: 9, paidInvoicesCount: 55 },
      },
      recentActivity: [
        {
          id: "act_1",
          titleAr: "طلب خدمة جديد (شحن بحري وتخليص)",
          titleEn: "New service request (Sea Freight & Customs)",
          summaryAr: "NL20260049-1 — شركة الزناتي",
          summaryEn: "NL20260049-1 — Zanaty Co.",
          actorName: ar ? "معاذ الزناتي" : "Moaz El-Zanaty",
          createdAt: now,
        },
        {
          id: "act_2",
          titleAr: "مستند بانتظار المراجعة",
          titleEn: "Document pending compliance review",
          summaryAr: "السجل التجاري 2026 — شركة الدلتا",
          summaryEn: "Commercial Register 2026 — Delta Co.",
          actorName: ar ? "فريق الامتثال" : "Compliance Team",
          createdAt: now,
        },
      ],
      alerts: [],
    },
    isDesigner ? "staff" : "super_admin",
  )
}
