/**
 * MOB-060 — Unified Website v1.0 `/api/admin/ledger/*` Compatibility Adapter Core.
 *
 * Bridges NileLink mobile accounting screens (`TeamAccountingScreen` / `teamAccountingCore`)
 * directly to the REAL deployed website v1.0 ledger endpoints (`/api/admin/ledger/*` on
 * shared Cloudflare D1 `ledger_accounts`, `ledger_periods`, `ledger_entries`, `ledger_customs_rates`)
 * WITHOUT creating a parallel ledger and WITHOUT falling back to mock/preview data on failure.
 *
 * Parity guarantees verified directly against `nile_link_system` v1.0 (`lib/accounting/*`):
 * - Exact integer minor-unit arithmetic (`amountMinor`, `openingMinor`, `closingMinor`, `statementMinor`).
 * - Exact `party_role` mapping (`mutual_supplier`, `carrier`, `one_sided_supplier`, `customer`).
 * - Exact sign convention: `receivable` & `disbursement` = `+amountMinor` (due_to_us);
 *   `payable` & `receipt` = `-amountMinor` (due_by_us).
 * - Strict separation between Filtered Statement Net (`filteredNetMinor`, `filteredReceivableMinor`,
 *   `filteredPayableMinor`) and Full-Month Closing Balance (`closingMinor`) — never mixes currencies!
 * - Stable per-draft `requestKey` idempotency preventing duplicate entries on double-tap or network retry.
 * - Broker custom types requiring ONLY type, amount, and date (`optionalNotes` on server).
 * - Official customs FX conversion using exact `rate_micros` & `customsRateId` (`effective_date <= postingDate`).
 * - Carrier invoice PDF multipart upload (`entry` + `pdf`) and authorized account-scoped PDF download URL.
 * - Revision-locked month close (`POST /api/admin/ledger/accounts/:id/periods`) with carry-forward.
 */

import type {
  AccountingAccountItem,
  AccountingCategory,
  AccountingCurrency,
  AccountingCurrencyLedgerSummary,
  AccountingDirection,
  AccountingEntryKind,
  AccountingLedgerEntry,
  AccountingOverviewPayload,
  AccountingPermissions,
  AccountingRecordedDirection,
  AccountingStatementPayload,
  CustomsExchangeRate,
} from "./teamAccountingCore"

export type WebsiteLedgerRole =
  | "mutual_supplier"
  | "carrier"
  | "one_sided_supplier"
  | "customer"

export type WebsiteLedgerPaymentMethod =
  | "cash"
  | "bank_transfer"
  | "cheque"
  | "card"
  | "other"

export interface LedgerEndpointParityRow {
  operationAr: string
  operationEn: string
  legacyMobilePath: string
  websiteLedgerPath: string
  status: "unified"
}

export const MOB060_ENDPOINT_PARITY_MAP: readonly LedgerEndpointParityRow[] = [
  {
    operationAr: "الملخص والدليل وإنشاء حساب",
    operationEn: "Overview, Directory & Create Account",
    legacyMobilePath: "/api/admin/accounting/overview & /accounts",
    websiteLedgerPath: "GET/POST /api/admin/ledger/accounts",
    status: "unified",
  },
  {
    operationAr: "كشف الحساب والفترات",
    operationEn: "Account Statement & Period Summary",
    legacyMobilePath: "/api/admin/accounting/accounts/[id]",
    websiteLedgerPath: "GET /api/admin/ledger/accounts/[id]/statement & /periods",
    status: "unified",
  },
  {
    operationAr: "تسجيل الحركات وفاتورة الناقل PDF",
    operationEn: "Post Entries & Carrier Invoice Multipart PDF",
    legacyMobilePath: "/api/admin/accounting/accounts/[id]/entries",
    websiteLedgerPath: "POST /api/admin/ledger/accounts/[id]/entries (JSON / multipart)",
    status: "unified",
  },
  {
    operationAr: "العملات وسعر الصرف الجمركي",
    operationEn: "Currencies & Official Customs FX Rates",
    legacyMobilePath: "/api/admin/accounting/exchange-rates",
    websiteLedgerPath: "GET/POST /api/admin/ledger/currencies",
    status: "unified",
  },
  {
    operationAr: "إقفال الشهر وترحيل الختامي",
    operationEn: "Reconciled Month Close & Carry-Forward",
    legacyMobilePath: "/api/admin/accounting/accounts/[id]/close-month",
    websiteLedgerPath: "GET/POST /api/admin/ledger/accounts/[id]/periods",
    status: "unified",
  },
  {
    operationAr: "تقارير الشهر الكامل والكشف المفلتر PDF",
    operationEn: "Full-Month English PDF & Filtered Statement Export",
    legacyMobilePath: "/api/admin/accounting/accounts/[id]/report",
    websiteLedgerPath: "/api/admin/ledger/accounts/[id]/periods/report & /export & /report",
    status: "unified",
  },
  {
    operationAr: "معاينة وتنزيل فاتورة الناقل PDF",
    operationEn: "Carrier Invoice PDF Preview & Download",
    legacyMobilePath: "/api/admin/accounting/entries/[entryId]/attachment",
    websiteLedgerPath: "GET /api/admin/ledger/accounts/[id]/carrier-invoices/[entryId]/pdf",
    status: "unified",
  },
] as const

export const OFFICIAL_CUSTOMS_RATE_HOSTS = [
  "customs.gov.eg",
  "www.customs.gov.eg",
  "nafeza.gov.eg",
  "www.nafeza.gov.eg",
] as const

export const DEFAULT_OFFICIAL_CUSTOMS_SOURCE_URL = "https://www.customs.gov.eg/"

/** Exact conversion from major currency units (e.g. 1250.5) to integer minor units (125050). */
export function majorToMinor(amount: number): number {
  if (!Number.isFinite(amount)) return 0
  const scaled = Math.round(amount * 100)
  return Object.is(scaled, -0) ? 0 : scaled
}

/** Exact conversion from integer minor units (e.g. 125050) to major currency units (1250.5). */
export function minorToMajor(minor: number | null | undefined): number {
  if (typeof minor !== "number" || !Number.isFinite(minor)) return 0
  const value = Math.round(minor) / 100
  return Object.is(value, -0) ? 0 : value
}

/** Exact conversion from website `rate_micros` (rate * 1,000,000) to decimal FX rate. */
export function microsToRate(rateMicros: number | null | undefined): number {
  if (typeof rateMicros !== "number" || !Number.isFinite(rateMicros) || rateMicros <= 0) return 0
  return Math.round(rateMicros) / 1_000_000
}

/** Mirrors `lib/accounting/currency-formats.ts` `customsAmountMinor` using exact BigInt half-up rounding. */
export function computeWebsiteCustomsAmountMinor(
  originalMinor: number,
  rateMicros: number,
): number | null {
  if (
    !Number.isSafeInteger(originalMinor) ||
    originalMinor <= 0 ||
    !Number.isSafeInteger(rateMicros) ||
    rateMicros <= 0
  ) {
    return null
  }
  const rounded = (BigInt(originalMinor) * BigInt(rateMicros) + BigInt(500_000)) / BigInt(1_000_000)
  if (rounded <= BigInt(0) || rounded > BigInt(Number.MAX_SAFE_INTEGER)) return null
  return Number(rounded)
}

export function formatWebsiteRateString(rate: number): string {
  if (!Number.isFinite(rate) || rate <= 0) return "0"
  const fixed = rate.toFixed(6).replace(/\.?0+$/, "")
  return fixed
}

export function normalizeOfficialCustomsSourceUrl(rawSource: string): string {
  const trimmed = rawSource.trim()
  try {
    const parsed = new URL(trimmed)
    if (
      parsed.protocol === "https:" &&
      !parsed.username &&
      !parsed.password &&
      !parsed.port &&
      (OFFICIAL_CUSTOMS_RATE_HOSTS as readonly string[]).includes(parsed.hostname.toLowerCase())
    ) {
      return parsed.toString()
    }
  } catch {
    // Plain-text label (e.g. "Nafeza" / "Egyptian Customs") -> map to official HTTPS URL
  }
  if (/nafeza|نافذة/i.test(trimmed)) return "https://www.nafeza.gov.eg/"
  return DEFAULT_OFFICIAL_CUSTOMS_SOURCE_URL
}

export function categoryToWebsiteLedgerRole(category: AccountingCategory): WebsiteLedgerRole {
  switch (category) {
    case "suppliers":
      return "mutual_supplier"
    case "carriers":
      return "carrier"
    case "brokers":
      return "one_sided_supplier"
    case "customers":
      return "customer"
  }
}

export function websiteLedgerRoleToCategory(role: string | null | undefined): AccountingCategory {
  switch ((role ?? "").trim().toLowerCase()) {
    case "carrier":
      return "carriers"
    case "one_sided_supplier":
    case "broker":
      return "brokers"
    case "customer":
      return "customers"
    case "mutual_supplier":
    case "supplier":
    default:
      return "suppliers"
  }
}

export function normalizeLedgerCurrency(value: unknown): AccountingCurrency {
  if (value === "USD" || value === "EUR" || value === "EGP") return value
  return "EGP"
}

export function getMonthDateBounds(monthKey: string): { from: string; through: string } {
  const safeMonth = /^\d{4}-(0[1-9]|1[0-2])$/.test(monthKey) ? monthKey : "2026-12"
  const [yearStr, monthStr] = safeMonth.split("-")
  const year = Number(yearStr)
  const monthNum = Number(monthStr)
  const lastDay = new Date(Date.UTC(year, monthNum, 0)).getUTCDate()
  return {
    from: `${safeMonth}-01`,
    through: `${safeMonth}-${String(lastDay).padStart(2, "0")}`,
  }
}

export function getPreviousMonthKey(monthKey: string): string {
  const [y, m] = monthKey.split("-").map(Number)
  if (!y || !m) return monthKey
  if (m === 1) return `${String(y - 1).padStart(4, "0")}-12`
  return `${String(y).padStart(4, "0")}-${String(m - 1).padStart(2, "0")}`
}

export function getNextMonthKey(monthKey: string): string {
  const [y, m] = monthKey.split("-").map(Number)
  if (!y || !m) return monthKey
  if (m === 12) return `${String(y + 1).padStart(4, "0")}-01`
  return `${String(y).padStart(4, "0")}-${String(m + 1).padStart(2, "0")}`
}

export interface WebsiteLedgerAccountRow {
  id: string
  party_id: string
  party_role: WebsiteLedgerRole | string
  currency: string
  cutover_period: string
  archived_at: string | null
  name: string
  summary: {
    receivableMinor: number
    payableMinor: number
    balanceMinor: number
    openingMinor: number
    lastPosting: string | null
    periodStatus: string
  } | null
}

export interface WebsiteLedgerAccountsResponse {
  accounts?: WebsiteLedgerAccountRow[]
  totalsByCurrency?: Record<string, number>
  nextOffset?: number | null
}

export interface WebsiteLedgerStatementRow {
  id: string
  posting_date: string
  amount_minor: number
  kind: string
  reason: string | null
  custom_type_name: string | null
  customsConversion?: {
    id: number
    currency: string
    effective_date: string
    valid_through: string
    rate_micros: number
    source_url: string
    originalMinor: number
  } | null
  source_kind: string
  source_ref: string
  reversal_of: string | null
  hasCarrierPdf?: number | boolean
  shipment_id: string | null
  attachment_id: string | null
  runningMinor: number
}

export interface WebsiteLedgerStatementResponse {
  rows?: WebsiteLedgerStatementRow[]
  currency?: string
  openingMinor?: number
  closingMinor?: number
  filteredNetMinor?: number
  filteredReceivableMinor?: number
  filteredPayableMinor?: number
  matchingRows?: number
  hiddenRows?: number
  page?: number
  hasNext?: boolean
}

export interface WebsiteLedgerPeriodPreviewResponse {
  currency?: string
  month?: string
  status?: string
  revision?: number
  openingMinor?: number
  receivableMinor?: number
  payableMinor?: number
  collectedMinor?: number
  paidMinor?: number
  closingMinor?: number
  movementCount?: number
  closeBlock?: string | null
  statementMinor?: number | null
  closedAt?: string | null
}

export interface WebsiteCustomsRateRow {
  id: number
  currency: string
  effective_date: string
  valid_through: string
  rate_micros: number
  source_url: string
}

export interface MobileFilteredStatementTotals {
  filteredReceivable: number
  filteredPayable: number
  filteredNet: number
  matchingRows: number
  hiddenRows: number
}

export interface UnifiedAccountingStatementPayload extends AccountingStatementPayload {
  /** Period revision from `GET /api/admin/ledger/accounts/:id/periods` for optimistic month-close locking. */
  periodRevision?: number
  closeBlock?: string | null
  /** Strictly separated filtered-rows totals (never confused with full-month `summary.closingBalance`!). */
  filteredSummary?: MobileFilteredStatementTotals
  sourceLedger: "website_ledger_v1"
}

export function buildDefaultLivePermissions(role: string | null | undefined): AccountingPermissions {
  const isSuper = role === "super_admin"
  const isStaff = role === "staff" || isSuper
  return {
    canViewAccounting: isStaff,
    canCreateAccount: isSuper,
    canAddEntry: isStaff,
    canCloseMonth: isStaff,
    canExportPdf: isStaff,
    canManageExchangeRates: isSuper,
    readOnly: !isStaff,
    totalsScope: isSuper ? "global" : "scoped",
    allowedCategories: null,
    allowedAccountIds: null,
  }
}

export function mapWebsiteAccountToMobileItem(row: WebsiteLedgerAccountRow): AccountingAccountItem {
  const currency = normalizeLedgerCurrency(row.currency)
  const balance = minorToMajor(row.summary?.balanceMinor ?? 0)
  const status: "open" | "closed" =
    row.summary?.periodStatus === "closed" ? "closed" : "open"
  return {
    _id: row.id,
    category: websiteLedgerRoleToCategory(row.party_role),
    name: row.name,
    nameEn: row.name,
    code: row.party_id ? row.party_id.slice(0, 12) : null,
    defaultCurrency: currency,
    isArchived: Boolean(row.archived_at),
    primaryBalance: balance,
    monthStatus: status,
    balancesByCurrency: {
      EGP: currency === "EGP" ? balance : 0,
      USD: currency === "USD" ? balance : 0,
      EUR: currency === "EUR" ? balance : 0,
    },
    statusesByCurrency: {
      EGP: currency === "EGP" ? status : "open",
      USD: currency === "USD" ? status : "open",
      EUR: currency === "EUR" ? status : "open",
    },
  }
}

/**
 * Adapts `GET /api/admin/ledger/accounts?month=YYYY-MM` response into `AccountingOverviewPayload`
 * while strictly isolating the requested currency (NEVER summing EGP + USD + EUR!).
 */
export function adaptWebsiteAccountsToOverview(
  raw: WebsiteLedgerAccountsResponse,
  params: { monthKey: string; currency: AccountingCurrency; userRole?: string | null },
): AccountingOverviewPayload {
  const allAccounts = Array.isArray(raw.accounts) ? raw.accounts : []
  const currencyAccounts = allAccounts.filter(
    (a) => !a.archived_at && normalizeLedgerCurrency(a.currency) === params.currency,
  )

  const categoryDefs: readonly { category: AccountingCategory; labelEn: string }[] = [
    { category: "suppliers", labelEn: "Suppliers & Mutual Accounts" },
    { category: "carriers", labelEn: "Shipping Lines & Carriers" },
    { category: "brokers", labelEn: "Customs Brokers" },
    { category: "customers", labelEn: "Customers" },
  ]

  let totalDueToUsMinor = 0
  let totalDueByUsMinor = 0
  let netMinor = 0

  const categories = categoryDefs.map((def) => {
    const items = currencyAccounts.filter(
      (a) => websiteLedgerRoleToCategory(a.party_role) === def.category,
    )
    let catNetMinor = 0
    let openMonths = 0
    let closedMonths = 0

    for (const acc of items) {
      const balMinor = acc.summary?.balanceMinor ?? 0
      catNetMinor += balMinor
      netMinor += balMinor
      totalDueToUsMinor += Math.max(0, acc.summary?.receivableMinor ?? 0)
      totalDueByUsMinor += Math.max(0, acc.summary?.payableMinor ?? 0)
      if (acc.summary?.periodStatus === "closed") closedMonths += 1
      else openMonths += 1
    }

    return {
      category: def.category,
      labelEn: def.labelEn,
      accountCount: items.length,
      netBalance: minorToMajor(catNetMinor),
      currency: params.currency,
      openMonths,
      closedMonths,
    }
  })

  // If server returned exact admin `totalsByCurrency` for this currency, prefer exact BigInt total
  const serverNetMinor = raw.totalsByCurrency?.[params.currency]
  const effectiveNetMajor =
    typeof serverNetMinor === "number" && Number.isFinite(serverNetMinor)
      ? minorToMajor(serverNetMinor)
      : minorToMajor(netMinor)

  const permissions = buildDefaultLivePermissions(params.userRole)

  return {
    monthKey: params.monthKey,
    currency: params.currency,
    availableCurrencies: ["EGP", "USD", "EUR"],
    summary: {
      currency: params.currency,
      netBalance: effectiveNetMajor,
      totalDueToUs: minorToMajor(totalDueToUsMinor),
      totalDueByUs: minorToMajor(totalDueByUsMinor),
      monthlyCollections: 0,
      totalsScope: permissions.totalsScope,
      visibleAccountCount: currencyAccounts.length,
    },
    categories,
    permissions,
  }
}

export function mapWebsiteEntryKindToMobile(
  kind: string,
  sourceKind: string,
  customTypeName: string | null,
): { entryKind: AccountingEntryKind; brokerClass: "expense" | "advance" | null } {
  if (customTypeName && (sourceKind === "broker_expense" || sourceKind === "broker_advance")) {
    return {
      entryKind: "custom",
      brokerClass: sourceKind === "broker_advance" ? "advance" : "expense",
    }
  }
  if (sourceKind === "carrier_invoice") return { entryKind: "carrier_invoice", brokerClass: null }
  if (sourceKind === "customer_invoice") return { entryKind: "customer_invoice", brokerClass: null }
  if (sourceKind === "broker_expense") return { entryKind: "expense", brokerClass: "expense" }
  if (sourceKind === "broker_advance") return { entryKind: "advance", brokerClass: "advance" }
  if (kind === "disbursement") return { entryKind: "payment", brokerClass: null }
  if (kind === "receipt") return { entryKind: "receipt", brokerClass: null }
  if (kind === "receivable") return { entryKind: "receivable", brokerClass: null }
  return { entryKind: "payable", brokerClass: null }
}

/**
 * Adapts live `GET /api/admin/ledger/accounts/:id/statement` + `GET .../periods` responses
 * into `UnifiedAccountingStatementPayload` with exact minor->major conversion and strict
 * separation between filtered statement totals and full-month balances.
 */
export function adaptWebsiteStatementAndPeriod(params: {
  accountId: string
  monthKey: string
  accountMeta?: WebsiteLedgerAccountRow | null
  statement: WebsiteLedgerStatementResponse
  period?: WebsiteLedgerPeriodPreviewResponse | null
  baseUrl?: string
  userRole?: string | null
}): UnifiedAccountingStatementPayload {
  const currency = normalizeLedgerCurrency(
    params.statement.currency ?? params.period?.currency ?? params.accountMeta?.currency,
  )
  const category = websiteLedgerRoleToCategory(params.accountMeta?.party_role)
  const rows = Array.isArray(params.statement.rows) ? params.statement.rows : []

  const entries: AccountingLedgerEntry[] = rows.map((row) => {
    const mapped = mapWebsiteEntryKindToMobile(row.kind, row.source_kind, row.custom_type_name)
    const direction: AccountingDirection = row.amount_minor >= 0 ? "due_to_us" : "due_by_us"
    const hasPdf = row.hasCarrierPdf === 1 || row.hasCarrierPdf === true
    const pdfUrl =
      hasPdf && params.baseUrl
        ? buildWebsiteCarrierPdfUrl(params.baseUrl, params.accountId, row.id, false)
        : undefined
    const fx = row.customsConversion
      ? {
          originalAmount: minorToMajor(row.customsConversion.originalMinor),
          originalCurrency: normalizeLedgerCurrency(row.customsConversion.currency),
          targetCurrency: "EGP" as const,
          rate: microsToRate(row.customsConversion.rate_micros),
          convertedAmount: minorToMajor(Math.abs(row.amount_minor)),
          effectiveDate: row.customsConversion.effective_date,
          source: row.customsConversion.source_url,
          rateId: String(row.customsConversion.id),
        }
      : null

    return {
      _id: row.id,
      accountId: params.accountId,
      category,
      entryDate: row.posting_date,
      monthKey: row.posting_date.slice(0, 7),
      entryKind: mapped.entryKind,
      customTypeName: row.custom_type_name,
      brokerClass: mapped.brokerClass,
      direction,
      amount: minorToMajor(Math.abs(row.amount_minor)),
      currency,
      originalCurrency: fx?.originalCurrency ?? currency,
      originalAmount: fx?.originalAmount ?? minorToMajor(Math.abs(row.amount_minor)),
      reference: row.source_ref ?? "",
      shipmentId: row.shipment_id ?? undefined,
      driveDocumentId: row.attachment_id ?? undefined,
      description: row.reason ?? "",
      runningBalance: minorToMajor(row.runningMinor),
      customsConversion: fx,
      carrierPdf: hasPdf
        ? {
            fileName: `carrier-invoice-${row.id}.pdf`,
            mimeType: "application/pdf",
            sizeBytes: 0,
            downloadUrl: pdfUrl,
          }
        : null,
    }
  })

  const periodStatus: "open" | "closed" =
    params.period?.status === "closed" ? "closed" : "open"
  const closingMinor = params.period?.closingMinor ?? params.statement.closingMinor ?? 0
  const openingMinor = params.period?.openingMinor ?? params.statement.openingMinor ?? 0
  const statementMinor = params.period?.statementMinor

  const reconciliation =
    periodStatus === "closed" && typeof statementMinor === "number"
      ? {
          recordedClosingBalance: minorToMajor(Math.abs(statementMinor)),
          recordedDirection: (statementMinor === 0
            ? "zero"
            : statementMinor > 0
              ? "due_to_us"
              : "due_by_us") as AccountingRecordedDirection,
          difference: minorToMajor(closingMinor - statementMinor),
          matched: closingMinor === statementMinor,
          closedAt: params.period?.closedAt ?? null,
        }
      : null

  const activeSummary: AccountingCurrencyLedgerSummary = {
    currency,
    openingBalance: minorToMajor(openingMinor),
    totalDueToUs: minorToMajor(
      params.period?.receivableMinor ?? params.statement.filteredReceivableMinor ?? 0,
    ),
    totalDueByUs: minorToMajor(
      params.period?.payableMinor ?? params.statement.filteredPayableMinor ?? 0,
    ),
    totalPaid: minorToMajor(params.period?.paidMinor ?? 0),
    totalReceived: minorToMajor(params.period?.collectedMinor ?? 0),
    closingBalance: minorToMajor(closingMinor),
    monthStatus: periodStatus,
    reconciliation,
  }

  const emptySummary = (cur: AccountingCurrency): AccountingCurrencyLedgerSummary => ({
    currency: cur,
    openingBalance: 0,
    totalDueToUs: 0,
    totalDueByUs: 0,
    totalPaid: 0,
    totalReceived: 0,
    closingBalance: 0,
    monthStatus: "open",
    reconciliation: null,
  })

  const matchingRows =
    typeof params.statement.matchingRows === "number"
      ? params.statement.matchingRows
      : entries.length
  const hiddenRows =
    typeof params.statement.hiddenRows === "number" ? params.statement.hiddenRows : 0

  return {
    monthKey: params.monthKey,
    currency,
    account: {
      _id: params.accountId,
      category,
      name: params.accountMeta?.name ?? params.accountId,
      nameEn: params.accountMeta?.name ?? params.accountId,
      code: params.accountMeta?.party_id ? params.accountMeta.party_id.slice(0, 12) : null,
      defaultCurrency: currency,
      isArchived: Boolean(params.accountMeta?.archived_at),
    },
    summary: activeSummary,
    currencyBalances: {
      EGP: currency === "EGP" ? activeSummary : emptySummary("EGP"),
      USD: currency === "USD" ? activeSummary : emptySummary("USD"),
      EUR: currency === "EUR" ? activeSummary : emptySummary("EUR"),
    },
    unfilteredEntriesCount: matchingRows + hiddenRows,
    entries,
    permissions: buildDefaultLivePermissions(params.userRole),
    periodRevision: params.period?.revision,
    closeBlock: params.period?.closeBlock ?? null,
    filteredSummary: {
      filteredReceivable: minorToMajor(params.statement.filteredReceivableMinor ?? 0),
      filteredPayable: minorToMajor(params.statement.filteredPayableMinor ?? 0),
      filteredNet: minorToMajor(params.statement.filteredNetMinor ?? 0),
      matchingRows,
      hiddenRows,
    },
    sourceLedger: "website_ledger_v1",
  }
}

export interface MobileCreateEntryAdapterInput {
  requestKey: string
  category?: AccountingCategory
  accountCurrency?: AccountingCurrency
  entryKind: AccountingEntryKind
  customTypeName?: string
  brokerClass?: "expense" | "advance" | null
  direction: AccountingDirection
  amount: number
  currency: AccountingCurrency
  entryDate: string
  reference?: string
  shipmentId?: string
  driveDocumentId?: string
  description?: string
  paymentMethod?: WebsiteLedgerPaymentMethod
  applyCustomsConversion?: boolean
  customsRateId?: string | number | null
  dueDate?: string
  billOfLading?: string
  containers?: string[]
}

export interface WebsiteLedgerPostingPayload {
  requestKey: string
  postingDate: string
  kind: "receivable" | "payable" | "receipt" | "disbursement"
  amountMinor: number
  sourceKind: string
  sourceRef?: string
  reason?: string
  customTypeName?: string
  movementCurrency?: AccountingCurrency
  customsRateId?: number
  shipmentId?: string
  attachmentId?: string
  paymentMethod?: WebsiteLedgerPaymentMethod
  carrierInvoice?: {
    dueDate?: string
    billOfLading?: string
    containers: string[]
  }
}

/**
 * Translates a mobile entry submission into the 100% exact `nile_link_system` v1.0
 * `ledgerPostingInput` Zod schema (`lib/accounting/posting.ts`).
 */
export function buildWebsiteLedgerPostingPayload(
  input: MobileCreateEntryAdapterInput,
): WebsiteLedgerPostingPayload {
  const amountMinor = majorToMinor(Math.abs(input.amount))
  const category = input.category ?? "suppliers"
  const ref = input.reference?.trim() || undefined
  const reason = input.description?.trim() || undefined
  const isBroker = category === "brokers"

  let kind: WebsiteLedgerPostingPayload["kind"]
  let sourceKind: string
  let paymentMethod: WebsiteLedgerPaymentMethod | undefined
  let customTypeName: string | undefined
  let carrierInvoice: WebsiteLedgerPostingPayload["carrierInvoice"] | undefined

  if (input.entryKind === "carrier_invoice" || (category === "carriers" && input.entryKind === "payable")) {
    kind = "payable"
    sourceKind = "carrier_invoice"
    carrierInvoice = {
      containers: Array.isArray(input.containers) ? input.containers : [],
      ...(input.dueDate ? { dueDate: input.dueDate } : {}),
      ...(input.billOfLading ? { billOfLading: input.billOfLading } : {}),
    }
  } else if (input.entryKind === "custom" && isBroker) {
    if (input.brokerClass === "advance") {
      kind = "disbursement"
      sourceKind = "broker_advance"
      paymentMethod = input.paymentMethod ?? "cash"
    } else {
      kind = "payable"
      sourceKind = "broker_expense"
    }
    customTypeName = input.customTypeName?.trim() || undefined
  } else if (input.entryKind === "expense") {
    kind = "payable"
    sourceKind = isBroker ? "broker_expense" : "mutual_supplier_service"
  } else if (input.entryKind === "advance") {
    kind = "disbursement"
    sourceKind = isBroker ? "broker_advance" : "disbursement_voucher"
    paymentMethod = input.paymentMethod ?? "cash"
  } else if (input.entryKind === "payment") {
    kind = "disbursement"
    sourceKind = "disbursement_voucher"
    paymentMethod = input.paymentMethod ?? "bank_transfer"
  } else if (input.entryKind === "receipt") {
    kind = "receipt"
    sourceKind = "receipt_voucher"
    paymentMethod = input.paymentMethod ?? "bank_transfer"
  } else if (input.entryKind === "receivable" || input.entryKind === "customer_invoice") {
    kind = "receivable"
    sourceKind = "mutual_supplier_service"
  } else {
    kind = "payable"
    sourceKind = isBroker ? "broker_fee" : "mutual_supplier_service"
  }

  const parsedRateId =
    input.customsRateId !== undefined && input.customsRateId !== null
      ? Number(input.customsRateId)
      : NaN
  const shouldAttachCustomsFx =
    Boolean(input.applyCustomsConversion) &&
    input.currency !== "EGP" &&
    (!input.accountCurrency || input.accountCurrency === "EGP") &&
    Number.isInteger(parsedRateId) &&
    parsedRateId > 0

  return {
    requestKey: input.requestKey.trim().slice(0, 100),
    postingDate: input.entryDate,
    kind,
    amountMinor,
    sourceKind,
    ...(ref ? { sourceRef: ref } : {}),
    ...(reason
      ? { reason }
      : sourceKind === "carrier_invoice"
        ? { reason: ref || "Carrier invoice" }
        : {}),
    ...(customTypeName ? { customTypeName } : {}),
    ...(shouldAttachCustomsFx
      ? { movementCurrency: input.currency, customsRateId: parsedRateId }
      : {}),
    ...(input.shipmentId?.trim() ? { shipmentId: input.shipmentId.trim() } : {}),
    ...(input.driveDocumentId?.trim() ? { attachmentId: input.driveDocumentId.trim() } : {}),
    ...(paymentMethod ? { paymentMethod } : {}),
    ...(carrierInvoice ? { carrierInvoice } : {}),
  }
}

export function buildWebsiteCreateAccountPayload(params: {
  category: AccountingCategory
  name: string
  defaultCurrency: AccountingCurrency
  monthKey: string
  openingMajor?: number
  customerId?: string
  partyId?: string
  notes?: string
}): Record<string, unknown> {
  const role = categoryToWebsiteLedgerRole(params.category)
  const openingMinor = majorToMinor(params.openingMajor ?? 0)
  const common = {
    role,
    currency: params.defaultCurrency,
    month: params.monthKey,
    openingMinor,
    ...(params.notes?.trim() ? { reason: params.notes.trim().slice(0, 500) } : {}),
  }
  if (params.partyId?.trim()) {
    return { ...common, identity: "existing", partyId: params.partyId.trim() }
  }
  if (role === "customer" && params.customerId?.trim()) {
    return { ...common, identity: "customer", customerId: params.customerId.trim() }
  }
  return { ...common, identity: "supplier", name: params.name.trim().slice(0, 200) }
}

export function mapWebsiteCustomsRateToMobile(
  row: WebsiteCustomsRateRow | null | undefined,
): CustomsExchangeRate | null {
  if (!row || (row.currency !== "USD" && row.currency !== "EUR")) return null
  return {
    _id: String(row.id),
    currency: row.currency,
    rateToEgp: microsToRate(row.rate_micros),
    effectiveDate: row.effective_date,
    source: row.source_url,
    referenceNote: `Valid through ${row.valid_through}`,
  }
}

export function buildWebsitePeriodClosePayload(params: {
  monthKey: string
  revision: number
  recordedClosingBalance: number
  recordedDirection: AccountingRecordedDirection
  notes?: string
}): { month: string; revision: number; statementMinor: number; reason: string } {
  const absMinor = majorToMinor(Math.abs(params.recordedClosingBalance))
  const statementMinor =
    params.recordedDirection === "zero"
      ? 0
      : params.recordedDirection === "due_by_us"
        ? -absMinor
        : absMinor
  return {
    month: params.monthKey,
    revision: Math.max(0, Math.floor(params.revision)),
    statementMinor,
    reason: params.notes?.trim() || `Month close ${params.monthKey}`,
  }
}

export function buildWebsiteReportPdfUrl(
  baseUrl: string,
  accountId: string,
  params: {
    month: string
    scope?: "statement" | "month_close"
    search?: string
    observedMinor?: number
    download?: boolean
  },
): string {
  const cleanBase = baseUrl.replace(/\/+$/, "")
  const id = encodeURIComponent(accountId)
  if ((params.scope ?? "month_close") === "month_close") {
    const qs = new URLSearchParams({ month: params.month })
    if (typeof params.observedMinor === "number" && Number.isSafeInteger(params.observedMinor)) {
      qs.set("observed", String(params.observedMinor))
    }
    return `${cleanBase}/api/admin/ledger/accounts/${id}/periods/report?${qs.toString()}`
  }
  const bounds = getMonthDateBounds(params.month)
  const qs = new URLSearchParams({
    kind: "statement",
    format: "pdf",
    locale: "en",
    from: bounds.from,
    through: bounds.through,
    sort: "oldest",
  })
  if (params.search?.trim()) qs.set("search", params.search.trim())
  if (!params.download) qs.set("preview", "1")
  return `${cleanBase}/api/admin/ledger/accounts/${id}/export?${qs.toString()}`
}

export function buildWebsiteCarrierPdfUrl(
  baseUrl: string,
  accountId: string,
  entryId: string,
  download = false,
): string {
  const cleanBase = baseUrl.replace(/\/+$/, "")
  return `${cleanBase}/api/admin/ledger/accounts/${encodeURIComponent(accountId)}/carrier-invoices/${encodeURIComponent(entryId)}/pdf${download ? "?download=1" : ""}`
}

/**
 * Generates a deterministic per-draft requestKey that remains stable across network retries
 * for the same unsaved entry, preventing duplicate ledger postings on double-tap or timeout.
 */
export function buildStableDraftRequestKey(params: {
  accountId: string
  entryKind: AccountingEntryKind
  amountMinor: number
  postingDate: string
  draftNonce: string
}): string {
  const raw = `mob:${params.accountId.slice(0, 24)}:${params.entryKind}:${params.amountMinor}:${params.postingDate}:${params.draftNonce}`
  return raw.replace(/[^a-zA-Z0-9:_-]/g, "_").slice(0, 100)
}
