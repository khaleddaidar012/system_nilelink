/**
 * MOB-034 — NileLink Team Clients Directory & Stale-Safe Debounced Search Core.
 *
 * Pure TypeScript domain module (zero React Native dependency -> fast deterministic tests):
 * - Disambiguates similarly named companies via unique `customerCode`, `commercialRegisterNumber`,
 *   `taxCardNumber`, and city so staff NEVER pick the wrong company before viewing requests or quoting.
 * - Strictly separates Company Contact details (`customer.contactPhone` / `contactEmail`)
 *   from Primary Admin accounts and Sub-Accounts (`isSubAccount: true`) — NEVER mixes
 *   or substitutes phone numbers between company and sub-accounts.
 * - `ClientDirectorySearchController`: aborts superseded in-flight searches, ignores out-of-order
 *   late responses (`seq < activeSeq`), and IMMEDIATELY clears previous results on search error
 *   so a search failure NEVER displays a previous company's records (MOB-034 AC #2).
 * - Strips financial `recentInvoices` when `!capabilities.canViewFinancials` (defense-in-depth).
 */

import type { AppLocale } from "../i18n/translations"
import { isStaffRole } from "../navigation/routingCore"
import type { StaffCapabilities } from "./teamOverviewCore"

export type ClientAccountStatus =
  | "active"
  | "warning"
  | "under_review"
  | "unverified"
  | "inactive"

export interface TeamClientSummary {
  id: string
  customerCode: string
  companyName: string
  commercialRegisterNumber: string
  taxCardNumber: string | null
  contactEmail: string | null
  contactPhone: string | null
  city: string | null
  country: string | null
  accountStatus: ClientAccountStatus
  statusReason: string | null
  subAccountsCount: number
  totalDocs: number
  pendingCount: number
  expiringCount: number
  expiredCount: number
}

export interface TeamClientMember {
  id: string
  name: string
  email: string
  /** Personal member phone ONLY — strictly NEVER copied from company contactPhone */
  phone: string | null
  role: "customer_admin" | "customer"
  isSubAccount: boolean
  jobTitle: string | null
  status: string
  emailVerified: boolean
  whatsappVerified: boolean
}

export interface TeamClientDetailBundle {
  customer: TeamClientSummary
  primaryAdmins: TeamClientMember[]
  subAccounts: TeamClientMember[]
  complianceStats: {
    totalDocs: number
    approvedDocs: number
    pendingDocs: number
    expiringDocs: number
    expiredDocs: number
    rejectedDocs: number
    maxAllowed: number
  }
  recentInvoices: Array<{
    id: string
    invoiceNumber: string
    amount: number
    currency: string
    status: string
    dueDate: string | null
  }>
}

export interface ClientSearchState {
  status: "idle" | "loading" | "ready" | "error"
  query: string
  results: TeamClientSummary[]
  errorMessage: string | null
}

function asStr(val: unknown, fallback = ""): string {
  return typeof val === "string" ? val : fallback
}

function asNum(val: unknown, fallback = 0): number {
  const n = typeof val === "number" ? val : Number(val)
  return Number.isFinite(n) ? n : fallback
}

function normalizeAccountStatus(raw: unknown): ClientAccountStatus {
  const s = asStr(raw)
  if (
    s === "active" ||
    s === "warning" ||
    s === "under_review" ||
    s === "unverified" ||
    s === "inactive"
  ) {
    return s
  }
  return "active"
}

export function getClientStatusMeta(
  status: ClientAccountStatus,
  locale: AppLocale,
): { label: string; tone: "positive" | "warning" | "info" | "danger" | "neutral" } {
  const ar = locale === "ar"
  switch (status) {
    case "active":
      return { label: ar ? "حساب نشط" : "Active", tone: "positive" }
    case "warning":
      return { label: ar ? "يحتاج إجراء" : "Warning", tone: "warning" }
    case "under_review":
      return { label: ar ? "قيد المراجعة" : "Under Review", tone: "info" }
    case "unverified":
      return { label: ar ? "غير موثّق" : "Unverified", tone: "neutral" }
    case "inactive":
      return { label: ar ? "موقوف" : "Inactive", tone: "danger" }
  }
}

/**
 * Formats a clear disambiguation identifier for a company row so two companies
 * with similar or identical names are unmistakably distinct (MOB-034 AC #1).
 */
export function buildCompanyDisambiguator(client: TeamClientSummary): string {
  const parts: string[] = []
  if (client.customerCode && client.customerCode !== "—") parts.push(client.customerCode)
  if (client.commercialRegisterNumber && client.commercialRegisterNumber !== "—") {
    parts.push(`CR ${client.commercialRegisterNumber}`)
  }
  if (client.city) parts.push(client.city)
  return parts.join(" · ") || client.id.slice(-8).toUpperCase()
}

export function parseAdminCustomersResponse(raw: Record<string, unknown>): TeamClientSummary[] {
  const list = Array.isArray(raw.customers) ? raw.customers : []
  return list
    .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === "object"))
    .map((c) => {
      const id = asStr(c.id, asStr(c._id))
      const code = asStr(c.customerCode).trim()
      return {
        id,
        customerCode: code || `ID-${id.slice(-6).toUpperCase()}`,
        companyName: asStr(c.companyName, "—"),
        commercialRegisterNumber: asStr(c.commercialRegisterNumber, "—"),
        taxCardNumber: typeof c.taxCardNumber === "string" && c.taxCardNumber.trim() ? c.taxCardNumber.trim() : null,
        contactEmail: typeof c.contactEmail === "string" && c.contactEmail.trim() ? c.contactEmail.trim() : null,
        contactPhone: typeof c.contactPhone === "string" && c.contactPhone.trim() ? c.contactPhone.trim() : null,
        city: typeof c.city === "string" && c.city.trim() ? c.city.trim() : null,
        country: typeof c.country === "string" && c.country.trim() ? c.country.trim() : null,
        accountStatus: normalizeAccountStatus(c.accountStatus),
        statusReason: typeof c.statusReason === "string" && c.statusReason.trim() ? c.statusReason.trim() : null,
        subAccountsCount: asNum(c.subAccountsCount, 0),
        totalDocs: asNum(c.totalDocs, 0),
        pendingCount: asNum(c.pendingCount, 0),
        expiringCount: asNum(c.expiringCount, 0),
        expiredCount: asNum(c.expiredCount, 0),
      }
    })
}

export function parseAdminCustomerDetailResponse(
  raw: Record<string, unknown>,
  capabilities: StaffCapabilities,
): TeamClientDetailBundle | null {
  if (!isStaffRole(capabilities.role)) return null
  const cObj =
    raw.customer && typeof raw.customer === "object"
      ? (raw.customer as Record<string, unknown>)
      : null
  if (!cObj) return null

  const [customer] = parseAdminCustomersResponse({ customers: [cObj] })
  if (!customer) return null

  const rawUsers = Array.isArray(raw.users) ? raw.users : []
  const members: TeamClientMember[] = rawUsers
    .filter((u): u is Record<string, unknown> => Boolean(u && typeof u === "object"))
    .map((u) => {
      const rawPhone = typeof u.phone === "string" ? u.phone.trim() : ""
      return {
        id: asStr(u.id, asStr(u._id)),
        name: asStr(u.name, "User"),
        email: asStr(u.email),
        // Strictly keep member's OWN phone (never substitute customer.contactPhone!)
        phone: rawPhone || null,
        role: u.role === "customer_admin" ? "customer_admin" : "customer",
        isSubAccount: u.isSubAccount === true || u.role === "customer",
        jobTitle: typeof u.jobTitle === "string" && u.jobTitle.trim() ? u.jobTitle.trim() : null,
        status: asStr(u.status, "active"),
        emailVerified: u.emailVerified === true,
        whatsappVerified: u.whatsappVerified === true,
      }
    })

  const primaryAdmins = members.filter((m) => !m.isSubAccount)
  const subAccounts = members.filter((m) => m.isSubAccount)

  const cs =
    raw.complianceStats && typeof raw.complianceStats === "object"
      ? (raw.complianceStats as Record<string, unknown>)
      : {}

  const rawInvoices =
    capabilities.canViewFinancials && Array.isArray(raw.recentInvoices)
      ? raw.recentInvoices
      : []

  return {
    customer: {
      ...customer,
      subAccountsCount: subAccounts.length,
    },
    primaryAdmins,
    subAccounts,
    complianceStats: {
      totalDocs: asNum(cs.totalDocs, customer.totalDocs),
      approvedDocs: asNum(cs.approvedDocs, 0),
      pendingDocs: asNum(cs.pendingDocs, customer.pendingCount),
      expiringDocs: asNum(cs.expiringDocs, customer.expiringCount),
      expiredDocs: asNum(cs.expiredDocs, customer.expiredCount),
      rejectedDocs: asNum(cs.rejectedDocs, 0),
      maxAllowed: asNum(cs.maxAllowed, 20),
    },
    recentInvoices: rawInvoices
      .filter((inv): inv is Record<string, unknown> => Boolean(inv && typeof inv === "object"))
      .map((inv) => ({
        id: asStr(inv.id, asStr(inv._id)),
        invoiceNumber: asStr(inv.invoiceNumber, "—"),
        amount: asNum(inv.amount, 0),
        currency: asStr(inv.currency, "EGP"),
        status: asStr(inv.status, "issued"),
        dueDate: typeof inv.dueDate === "string" ? inv.dueDate : null,
      })),
  }
}

/**
 * Cancels superseded in-flight searches, ignores late out-of-order responses, and
 * clears results immediately on error so previous company results NEVER linger on error!
 */
export class ClientDirectorySearchController {
  private activeSeq = 0
  private activeAbort: AbortController | null = null
  private state: ClientSearchState = {
    status: "idle",
    query: "",
    results: [],
    errorMessage: null,
  }

  getState(): ClientSearchState {
    return this.state
  }

  cancel(): void {
    this.activeSeq += 1
    this.activeAbort?.abort()
    this.activeAbort = null
  }

  async runSearch(params: {
    query: string
    fetcher: (query: string, signal: AbortSignal) => Promise<TeamClientSummary[]>
    onStateChange?: (next: ClientSearchState) => void
  }): Promise<ClientSearchState> {
    this.activeAbort?.abort()
    const controller = new AbortController()
    this.activeAbort = controller
    this.activeSeq += 1
    const seq = this.activeSeq

    // Clear stale results immediately when starting a new query so a failure NEVER leaks prior company!
    this.state = {
      status: "loading",
      query: params.query,
      results: [],
      errorMessage: null,
    }
    params.onStateChange?.(this.state)

    try {
      const results = await params.fetcher(params.query, controller.signal)
      if (seq !== this.activeSeq || controller.signal.aborted) {
        return this.state
      }
      this.state = {
        status: "ready",
        query: params.query,
        results,
        errorMessage: null,
      }
      params.onStateChange?.(this.state)
      return this.state
    } catch (err) {
      if (seq !== this.activeSeq || controller.signal.aborted) {
        return this.state
      }
      // Strictly empty results on search failure (MOB-034 AC #2!)
      this.state = {
        status: "error",
        query: params.query,
        results: [],
        errorMessage: err instanceof Error ? err.message : "Search failed",
      }
      params.onStateChange?.(this.state)
      return this.state
    }
  }
}

/**
 * Isolated Web Preview dataset featuring TWO similarly named companies with distinct
 * `customerCode`, `commercialRegisterNumber`, city, and separate sub-account contacts!
 */
export function createIsolatedWebPreviewClients(locale: AppLocale): TeamClientSummary[] {
  const ar = locale === "ar"
  return [
    {
      id: "cust_zanaty",
      customerCode: "NL-C-0014",
      companyName: ar
        ? "شركة الزناتي للاستيراد والتصدير"
        : "Zanaty Import & Export Co.",
      commercialRegisterNumber: "CR-882410",
      taxCardNumber: "TAX-441-882-014",
      contactEmail: "company@zanaty-alex.example",
      contactPhone: "+20 3 542 1100",
      city: ar ? "الإسكندرية" : "Alexandria",
      country: ar ? "مصر" : "Egypt",
      accountStatus: "active",
      statusReason: null,
      subAccountsCount: 2,
      totalDocs: 6,
      pendingCount: 1,
      expiringCount: 1,
      expiredCount: 0,
    },
    {
      id: "cust_zanaty_damietta",
      customerCode: "NL-C-0082",
      companyName: ar
        ? "شركة الزناتي للاستيراد والتصدير"
        : "Zanaty Import & Export Co.",
      commercialRegisterNumber: "CR-994120",
      taxCardNumber: "TAX-779-301-082",
      contactEmail: "freezone@zanaty-damietta.example",
      contactPhone: "+20 57 229 8840",
      city: ar ? "دمياط — المنطقة الحرة" : "Damietta Free Zone",
      country: ar ? "مصر" : "Egypt",
      accountStatus: "warning",
      statusReason: ar ? "البطاقة الضريبية قاربت على الانتهاء" : "Tax card expiring soon",
      subAccountsCount: 1,
      totalDocs: 4,
      pendingCount: 0,
      expiringCount: 2,
      expiredCount: 0,
    },
    {
      id: "cust_delta",
      customerCode: "NL-C-0029",
      companyName: ar
        ? "شركة الدلتا للصناعات الهندسية"
        : "Delta Engineering Industries",
      commercialRegisterNumber: "CR-441920",
      taxCardNumber: "TAX-220-550-029",
      contactEmail: "supply@delta-eng.example",
      contactPhone: "+20 2 2617 4400",
      city: ar ? "العاشر من رمضان" : "10th of Ramadan",
      country: ar ? "مصر" : "Egypt",
      accountStatus: "active",
      statusReason: null,
      subAccountsCount: 1,
      totalDocs: 5,
      pendingCount: 1,
      expiringCount: 0,
      expiredCount: 0,
    },
    {
      id: "cust_redsea",
      customerCode: "NL-C-0041",
      companyName: ar
        ? "شركة البحر الأحمر للتوريدات"
        : "Red Sea Medical Supplies",
      commercialRegisterNumber: "CR-910234",
      taxCardNumber: "TAX-603-112-041",
      contactEmail: "logistics@redsea.example",
      contactPhone: "+20 2 2418 9020",
      city: ar ? "القاهرة" : "Cairo",
      country: ar ? "مصر" : "Egypt",
      accountStatus: "under_review",
      statusReason: ar ? "بانتظار اعتماد السجل التجاري" : "Awaiting CR approval",
      subAccountsCount: 0,
      totalDocs: 3,
      pendingCount: 1,
      expiringCount: 0,
      expiredCount: 1,
    },
  ]
}

export function createIsolatedWebPreviewClientDetail(
  customerId: string,
  locale: AppLocale,
  capabilities: StaffCapabilities,
): TeamClientDetailBundle {
  const ar = locale === "ar"
  const list = createIsolatedWebPreviewClients(locale)
  const client = list.find((c) => c.id === customerId) ?? list[0]

  const primaryAdmins: TeamClientMember[] = [
    {
      id: `adm_${client.id}`,
      name:
        client.id === "cust_zanaty_damietta"
          ? ar
            ? "حسام الزناتي"
            : "Hossam El-Zanaty"
          : ar
            ? "معاذ الزناتي"
            : "Moaz El-Zanaty",
      email: client.contactEmail ?? "admin@company.example",
      phone:
        client.id === "cust_zanaty_damietta"
          ? "+20 109 888 2211"
          : "+20 100 555 0144",
      role: "customer_admin",
      isSubAccount: false,
      jobTitle: ar ? "المدير العام" : "Managing Director",
      status: "active",
      emailVerified: true,
      whatsappVerified: true,
    },
  ]

  const subAccounts: TeamClientMember[] =
    client.subAccountsCount > 0
      ? [
          {
            id: `sub_${client.id}_1`,
            name: ar ? "سارة المهدي" : "Sara El-Mahdy",
            email: `sara.${client.customerCode.toLowerCase()}@company.example`,
            phone: null, // Intentionally empty to prove company phone is NEVER mixed into sub-account!
            role: "customer",
            isSubAccount: true,
            jobTitle: ar ? "منسق عمليات لوجستية" : "Logistics Coordinator",
            status: "active",
            emailVerified: true,
            whatsappVerified: false,
          },
        ]
      : []

  return {
    customer: client,
    primaryAdmins,
    subAccounts,
    complianceStats: {
      totalDocs: client.totalDocs,
      approvedDocs: Math.max(0, client.totalDocs - client.pendingCount - client.expiredCount),
      pendingDocs: client.pendingCount,
      expiringDocs: client.expiringCount,
      expiredDocs: client.expiredCount,
      rejectedDocs: 0,
      maxAllowed: 20,
    },
    recentInvoices: capabilities.canViewFinancials
      ? [
          {
            id: `inv_${client.id}_1`,
            invoiceNumber: `INV-2026-${client.customerCode.slice(-4)}`,
            amount: 42500,
            currency: "EGP",
            status: "issued",
            dueDate: "2027-01-15T00:00:00Z",
          },
        ]
      : [],
  }
}
