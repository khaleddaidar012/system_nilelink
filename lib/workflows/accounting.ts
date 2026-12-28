/**
 * MOB-042 — Team Accounting Workflow Engine (Cloudflare D1).
 *
 * Implements the full server-authoritative accounting contract across:
 * - Overview dashboard (single-currency KPIs + 4 categories, never summing across currencies)
 * - Accounts directory (suppliers, carriers, customs brokers, customers) + create account
 * - Account statement with separated multi-currency balances & filters
 * - Entry creation with category-specific rules:
 *   - Customs broker: ONLY entry type (+ custom type name when `custom`), amount, and date
 *     are mandatory; reference/shipment/drive/description are strictly optional (Task 122).
 *   - Carrier invoice: optional PDF attachment validated for `%PDF-` signature + download route.
 *   - Customs FX conversion: locks official effective-date rate (`effectiveDate <= entryDate`)
 *     on the entry; strictly rejects (`422 CUSTOMS_RATE_MISSING`) when no official rate exists
 *     for that date (Task 123).
 *   - Month lock guard: rejects (`409 MONTH_CLOSED`) writes into a closed month.
 *   - Idempotency-Key deduplication on entries so retries never double-post.
 * - Official customs exchange-rate table (`GET` + admin-only `POST` + conversion preview)
 * - 3-step month-close reconciliation allowing explicit `0` balance + immutable close snapshot
 * - Protected English A4 PDF report & JSON report covering the FULL month (ignoring filters)
 *   before and after closing without ever mutating month status (Tasks 121 & 124).
 */

import { z } from "zod"
import { canAccessAccounts } from "../auth/accounts-access"
import { isReadOnlyDesigner } from "../auth/staff-categories"
import { newAccountId } from "../db/repositories/accounts"
import {
  generateAccountingReportPdfBuffer,
  type AccountingCurrencyTotalsBlock,
  type AccountingMonthlyReportData,
  type AccountingReportCurrency,
  type AccountingReportEntryRow,
} from "../services/accounting-report-pdf"
import {
  WorkflowStore,
  body,
  now,
  reject,
  response,
  timestamped,
  type Actor,
  type Data,
  type WorkflowInput,
} from "./runtime"

export type AccountingCategory = "suppliers" | "carriers" | "brokers" | "customers"
export type AccountingCurrency = "EGP" | "USD" | "EUR"
export type AccountingDirection = "due_to_us" | "due_by_us"

const VALID_CATEGORIES = new Set<AccountingCategory>(["suppliers", "carriers", "brokers", "customers"])
const VALID_CURRENCIES = new Set<AccountingCurrency>(["EGP", "USD", "EUR"])

const CATEGORY_LABELS_EN: Record<AccountingCategory, string> = {
  suppliers: "Suppliers & Mutual Accounts",
  carriers: "Shipping Carriers",
  brokers: "Customs Brokers",
  customers: "Customers",
}

const ENTRY_KIND_LABELS_EN: Record<string, string> = {
  receivable: "Receivable",
  payable: "Payable",
  payment: "Payment",
  receipt: "Receipt",
  expense: "Expense",
  advance: "Advance",
  carrier_invoice: "Carrier Invoice",
  customer_invoice: "Customer Invoice",
  custom: "Custom Entry",
}

export interface AccountingActorPermissions {
  canViewAccounting: boolean
  canCreateAccount: boolean
  canAddEntry: boolean
  canCloseMonth: boolean
  canExportPdf: boolean
  canManageExchangeRates: boolean
  readOnly: boolean
  totalsScope: "global" | "scoped"
  allowedCategories: AccountingCategory[] | null
  allowedAccountIds: string[] | null
}

function getAccountingPermissions(actor: Actor): AccountingActorPermissions {
  const user = actor.user
  const allowed = canAccessAccounts({
    email: user.email,
    role: user.role,
    status: user.status,
    staffPermissions: user.staffPermissions as { canAccessAccounts?: boolean } | undefined,
  })
  if (!allowed) {
    reject(403, "Accounting access is restricted to authorized finance staff")
  }

  const readOnly = isReadOnlyDesigner(user)
  const sp = (user.staffPermissions ?? {}) as Record<string, unknown>

  if (user.role === "super_admin") {
    return {
      canViewAccounting: true,
      canCreateAccount: true,
      canAddEntry: true,
      canCloseMonth: true,
      canExportPdf: true,
      canManageExchangeRates: true,
      readOnly: false,
      totalsScope: "global",
      allowedCategories: null,
      allowedAccountIds: null,
    }
  }

  const rawCategories = Array.isArray(sp.accountingAllowedCategories)
    ? (sp.accountingAllowedCategories as unknown[])
        .filter((v): v is AccountingCategory => typeof v === "string" && VALID_CATEGORIES.has(v as AccountingCategory))
    : null
  const rawAccountIds = Array.isArray(sp.accountingAllowedAccountIds)
    ? (sp.accountingAllowedAccountIds as unknown[]).filter((v): v is string => typeof v === "string" && v.trim().length > 0)
    : null

  const isScoped = Boolean((rawCategories && rawCategories.length > 0) || (rawAccountIds && rawAccountIds.length > 0))

  return {
    canViewAccounting: true,
    canCreateAccount: !readOnly && sp.canCreateAccountingAccount === true,
    canAddEntry: !readOnly && sp.createInvoice !== false && sp.canAddAccountingEntry !== false,
    canCloseMonth: !readOnly && sp.canCloseAccountingMonth !== false && sp.editInvoice !== false,
    canExportPdf: !readOnly && sp.exportCustomerStatements === true,
    canManageExchangeRates: !readOnly && sp.canManageExchangeRates === true,
    readOnly,
    totalsScope: isScoped ? "scoped" : "global",
    allowedCategories: rawCategories && rawCategories.length > 0 ? rawCategories : null,
    allowedAccountIds: rawAccountIds && rawAccountIds.length > 0 ? rawAccountIds : null,
  }
}

function isAccountVisibleToActor(account: Data, perms: AccountingActorPermissions): boolean {
  if (perms.allowedAccountIds && !perms.allowedAccountIds.includes(account._id)) return false
  if (perms.allowedCategories && !perms.allowedCategories.includes(account.category as AccountingCategory)) return false
  return true
}

function assertWriteOrigin(request: Request): void {
  const origin = request.headers.get("origin")
  const hasBearer = /^Bearer\s+\S+/i.test(request.headers.get("authorization") ?? "")
  const expectedOrigin = new URL(request.url).origin
  if (origin) {
    if (origin !== expectedOrigin) {
      reject(403, "Cross-origin write rejected")
    }
    return
  }
  // Native mobile clients authenticate via Bearer token and do not send a browser Origin header.
  if (!hasBearer) {
    reject(403, "Origin header is required for cookie-authenticated accounting writes")
  }
}

function parseMonthKey(raw: string | null | undefined): string {
  const value = (raw ?? "").trim() || new Date().toISOString().slice(0, 7)
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) {
    reject(400, "Month must use YYYY-MM format")
  }
  return value
}

function parseCurrency(raw: string | null | undefined, fallback: AccountingCurrency = "EGP"): AccountingCurrency {
  const value = (raw ?? "").trim().toUpperCase() || fallback
  if (!VALID_CURRENCIES.has(value as AccountingCurrency)) {
    reject(400, "Currency must be EGP, USD, or EUR")
  }
  return value as AccountingCurrency
}

function toMinor(value: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    reject(400, "Amount must be a finite number")
  }
  const units = Math.round(value * 100)
  if (!Number.isSafeInteger(units) || Math.abs(value - units / 100) > 1e-6) {
    reject(400, "Amount supports at most two decimal places")
  }
  return units
}

function fromMinor(units: number): number {
  return Math.round(units) / 100
}

function entrySignedMinor(entry: Data): number {
  const units = toMinor(Number(entry.amount ?? 0))
  return entry.direction === "due_by_us" ? -units : units
}

function resolveOpeningBalanceMinor(account: Data, currency: AccountingCurrency): number {
  const raw = account.openingBalances && typeof account.openingBalances === "object"
    ? Number((account.openingBalances as Record<string, unknown>)[currency] ?? 0)
    : 0
  return Number.isFinite(raw) ? Math.round(raw * 100) : 0
}

function computeAccountMonthCurrencyLedger(params: {
  account: Data
  allAccountEntries: Data[]
  monthKey: string
  currency: AccountingCurrency
  closeRecord: Data | null
}): {
  totals: AccountingCurrencyTotalsBlock
  fullMonthRows: Array<Data & { runningBalance: number }>
} {
  const { account, allAccountEntries, monthKey, currency, closeRecord } = params
  const currencyEntries = allAccountEntries
    .filter((entry) => entry.currency === currency)
    .sort((a, b) => {
      const dateCmp = String(a.entryDate).localeCompare(String(b.entryDate))
      if (dateCmp !== 0) return dateCmp
      return String(a.createdAt ?? "").localeCompare(String(b.createdAt ?? ""))
    })

  let openingMinor = resolveOpeningBalanceMinor(account, currency)
  const monthEntries: Data[] = []

  for (const entry of currencyEntries) {
    const entryMonth = String(entry.monthKey || String(entry.entryDate || "").slice(0, 7))
    if (entryMonth < monthKey) {
      openingMinor += entrySignedMinor(entry)
    } else if (entryMonth === monthKey) {
      monthEntries.push(entry)
    }
  }

  let runningMinor = openingMinor
  let dueToUsMinor = 0
  let dueByUsMinor = 0
  let paidMinor = 0
  let receivedMinor = 0

  const fullMonthRows: Array<Data & { runningBalance: number }> = []

  for (const entry of monthEntries) {
    const amtMinor = toMinor(Number(entry.amount ?? 0))
    if (entry.direction === "due_to_us") {
      dueToUsMinor += amtMinor
      runningMinor += amtMinor
    } else {
      dueByUsMinor += amtMinor
      runningMinor -= amtMinor
    }
    if (entry.entryKind === "payment") paidMinor += amtMinor
    if (entry.entryKind === "receipt") receivedMinor += amtMinor
    fullMonthRows.push({ ...entry, runningBalance: fromMinor(runningMinor) })
  }

  const reconciliation = closeRecord
    ? {
        recordedClosingBalance: Number(closeRecord.recordedClosingBalance ?? 0),
        recordedDirection: (closeRecord.recordedDirection ?? "zero") as "due_to_us" | "due_by_us" | "zero",
        difference: Number(closeRecord.difference ?? 0),
        matched: Math.abs(Number(closeRecord.difference ?? 0)) < 0.005,
        closedAt: typeof closeRecord.closedAt === "string" ? closeRecord.closedAt : null,
      }
    : null

  return {
    totals: {
      currency,
      openingBalance: fromMinor(openingMinor),
      totalDueToUs: fromMinor(dueToUsMinor),
      totalDueByUs: fromMinor(dueByUsMinor),
      totalPaid: fromMinor(paidMinor),
      totalReceived: fromMinor(receivedMinor),
      closingBalance: fromMinor(runningMinor),
      monthStatus: closeRecord ? "closed" : "open",
      reconciliation,
    },
    fullMonthRows,
  }
}

function findEffectiveRate(rates: Data[], currency: AccountingCurrency, entryDate: string): Data | null {
  const eligible = rates
    .filter((rate) => rate.currency === currency && String(rate.effectiveDate) <= entryDate)
    .sort((a, b) => {
      const dateCmp = String(b.effectiveDate).localeCompare(String(a.effectiveDate))
      if (dateCmp !== 0) return dateCmp
      return String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? ""))
    })
  return eligible[0] ?? null
}

function describeEntryKindEn(entry: Data): string {
  if (entry.entryKind === "custom" && typeof entry.customTypeName === "string" && entry.customTypeName.trim()) {
    const cls = entry.brokerClass === "advance" ? "Advance" : entry.brokerClass === "expense" ? "Expense" : null
    return cls ? `${entry.customTypeName.trim()} (${cls})` : entry.customTypeName.trim()
  }
  return ENTRY_KIND_LABELS_EN[String(entry.entryKind)] ?? String(entry.entryKind ?? "Entry")
}

const createAccountSchema = z.object({
  category: z.enum(["suppliers", "carriers", "brokers", "customers"]),
  name: z.string().trim().min(2).max(160),
  nameEn: z.string().trim().max(160).optional(),
  code: z.string().trim().max(40).optional(),
  defaultCurrency: z.enum(["EGP", "USD", "EUR"]).default("EGP"),
  openingBalances: z
    .object({
      EGP: z.number().finite().optional(),
      USD: z.number().finite().optional(),
      EUR: z.number().finite().optional(),
    })
    .optional(),
  notes: z.string().trim().max(500).optional(),
})

const createEntrySchema = z.object({
  entryKind: z.enum([
    "receivable",
    "payable",
    "payment",
    "receipt",
    "expense",
    "advance",
    "carrier_invoice",
    "customer_invoice",
    "custom",
  ]),
  customTypeName: z.string().trim().max(120).optional().nullable(),
  brokerClass: z.enum(["expense", "advance"]).optional().nullable(),
  direction: z.enum(["due_to_us", "due_by_us"]).optional(),
  amount: z.number().finite().positive(),
  currency: z.enum(["EGP", "USD", "EUR"]).optional(),
  entryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must use YYYY-MM-DD format"),
  reference: z.string().trim().max(120).optional().nullable(),
  shipmentId: z.string().trim().max(120).optional().nullable(),
  driveDocumentId: z.string().trim().max(160).optional().nullable(),
  description: z.string().trim().max(500).optional().nullable(),
  applyCustomsConversion: z.boolean().optional(),
  carrierPdf: z
    .object({
      fileName: z.string().trim().min(1).max(200),
      mimeType: z.string().trim().default("application/pdf"),
      base64Content: z.string().min(8).max(14_000_000),
    })
    .optional()
    .nullable(),
})

const createExchangeRateSchema = z.object({
  currency: z.enum(["USD", "EUR"]),
  rateToEgp: z.number().finite().positive(),
  effectiveDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Effective date must use YYYY-MM-DD format"),
  source: z.string().trim().min(2).max(160),
  referenceNote: z.string().trim().max(300).optional(),
})

const closeMonthSchema = z.object({
  monthKey: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  currency: z.enum(["EGP", "USD", "EUR"]),
  recordedClosingBalance: z.number().finite().min(0),
  recordedDirection: z.enum(["due_to_us", "due_by_us", "zero"]),
  zeroConfirmed: z.boolean().optional(),
  notes: z.string().trim().max(500).optional(),
})

function decodeBase64Bytes(base64: string): Uint8Array {
  const cleaned = base64.replace(/^data:application\/pdf;base64,/i, "").replace(/\s+/g, "")
  if (typeof Buffer !== "undefined") {
    return new Uint8Array(Buffer.from(cleaned, "base64"))
  }
  const binary = atob(cleaned)
  const out = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i)
  return out
}

function defaultDirectionForEntry(category: AccountingCategory, entryKind: string, brokerClass?: string | null): AccountingDirection {
  if (entryKind === "receivable" || entryKind === "customer_invoice" || entryKind === "advance") {
    return "due_to_us"
  }
  if (entryKind === "payable" || entryKind === "carrier_invoice" || entryKind === "expense") {
    return "due_by_us"
  }
  if (entryKind === "custom") {
    if (category === "brokers" && brokerClass === "advance") return "due_to_us"
    return "due_by_us"
  }
  if (entryKind === "receipt") return "due_by_us"
  if (entryKind === "payment") return "due_to_us"
  return "due_to_us"
}

export async function handleTeamAccounting(
  store: WorkflowStore,
  actor: Actor,
  args: WorkflowInput,
): Promise<Response> {
  const perms = getAccountingPermissions(actor)
  const url = new URL(args.request.url)

  // 1. GET /api/admin/accounting/overview
  if (args.action === "accounting-overview") {
    const monthKey = parseMonthKey(url.searchParams.get("month"))
    const currency = parseCurrency(url.searchParams.get("currency"), "EGP")

    const [accountRows, entryRows, closeRows] = await Promise.all([
      store.list("accounting_accounts", "isArchived = 0", [], "name ASC"),
      store.list("accounting_entries", "currency = ?", [currency], "entryDate ASC, id ASC"),
      store.list("accounting_month_closes", "monthKey = ? AND currency = ?", [monthKey, currency]),
    ])

    const visibleAccounts = accountRows
      .map((row) => row.data)
      .filter((acc) => isAccountVisibleToActor(acc, perms))
    const visibleIds = new Set(visibleAccounts.map((acc) => acc._id))
    const closeByAccount = new Map(closeRows.map((row) => [String(row.data.accountId), row.data]))
    const entriesByAccount = new Map<string, Data[]>()
    for (const row of entryRows) {
      const aid = String(row.data.accountId)
      if (!visibleIds.has(aid)) continue
      const list = entriesByAccount.get(aid) ?? []
      list.push(row.data)
      entriesByAccount.set(aid, list)
    }

    let netBalanceMinor = 0
    let totalDueToUsMinor = 0
    let totalDueByUsMinor = 0
    let monthlyCollectionsMinor = 0

    const categoryTotals: Record<
      AccountingCategory,
      { count: number; netBalanceMinor: number; openMonths: number; closedMonths: number }
    > = {
      suppliers: { count: 0, netBalanceMinor: 0, openMonths: 0, closedMonths: 0 },
      carriers: { count: 0, netBalanceMinor: 0, openMonths: 0, closedMonths: 0 },
      brokers: { count: 0, netBalanceMinor: 0, openMonths: 0, closedMonths: 0 },
      customers: { count: 0, netBalanceMinor: 0, openMonths: 0, closedMonths: 0 },
    }

    for (const acc of visibleAccounts) {
      const cat = acc.category as AccountingCategory
      const ledger = computeAccountMonthCurrencyLedger({
        account: acc,
        allAccountEntries: entriesByAccount.get(acc._id) ?? [],
        monthKey,
        currency,
        closeRecord: closeByAccount.get(acc._id) ?? null,
      })
      const closingMinor = toMinor(ledger.totals.closingBalance)
      netBalanceMinor += closingMinor
      totalDueToUsMinor += toMinor(ledger.totals.totalDueToUs)
      totalDueByUsMinor += toMinor(ledger.totals.totalDueByUs)
      monthlyCollectionsMinor += toMinor(ledger.totals.totalReceived)
      categoryTotals[cat].count += 1
      categoryTotals[cat].netBalanceMinor += closingMinor
      if (ledger.totals.monthStatus === "closed") categoryTotals[cat].closedMonths += 1
      else categoryTotals[cat].openMonths += 1
    }

    const categories = (["suppliers", "carriers", "brokers", "customers"] as AccountingCategory[])
      .filter((cat) => !perms.allowedCategories || perms.allowedCategories.includes(cat))
      .map((cat) => ({
        category: cat,
        labelEn: CATEGORY_LABELS_EN[cat],
        accountCount: categoryTotals[cat].count,
        netBalance: fromMinor(categoryTotals[cat].netBalanceMinor),
        currency,
        openMonths: categoryTotals[cat].openMonths,
        closedMonths: categoryTotals[cat].closedMonths,
      }))

    return response({
      success: true,
      monthKey,
      currency,
      availableCurrencies: ["EGP", "USD", "EUR"],
      summary: {
        currency,
        netBalance: fromMinor(netBalanceMinor),
        totalDueToUs: fromMinor(totalDueToUsMinor),
        totalDueByUs: fromMinor(totalDueByUsMinor),
        monthlyCollections: fromMinor(monthlyCollectionsMinor),
        totalsScope: perms.totalsScope,
        visibleAccountCount: visibleAccounts.length,
      },
      categories,
      permissions: perms,
    })
  }

  // 2. GET /api/admin/accounting/accounts
  if (args.action === "accounting-accounts-list") {
    const categoryParam = url.searchParams.get("category")
    const category =
      categoryParam && VALID_CATEGORIES.has(categoryParam as AccountingCategory)
        ? (categoryParam as AccountingCategory)
        : null
    const monthKey = parseMonthKey(url.searchParams.get("month"))
    const includeArchived = url.searchParams.get("includeArchived") === "true"
    const searchQuery = (url.searchParams.get("q") ?? "").trim().toLowerCase()

    const predicate = includeArchived ? "1 = 1" : "isArchived = 0"
    const [accountRows, entryRows, closeRows] = await Promise.all([
      store.list("accounting_accounts", predicate, [], "name ASC"),
      store.list("accounting_entries", "1 = 1", [], "entryDate ASC, id ASC"),
      store.list("accounting_month_closes", "monthKey = ?", [monthKey]),
    ])

    const entriesByAccount = new Map<string, Data[]>()
    for (const row of entryRows) {
      const aid = String(row.data.accountId)
      const list = entriesByAccount.get(aid) ?? []
      list.push(row.data)
      entriesByAccount.set(aid, list)
    }

    const closeMap = new Map<string, Data>()
    for (const row of closeRows) {
      closeMap.set(`${row.data.accountId}:${row.data.currency}`, row.data)
    }

    const items = accountRows
      .map((row) => row.data)
      .filter((acc) => isAccountVisibleToActor(acc, perms))
      .filter((acc) => (!category ? true : acc.category === category))
      .filter((acc) => {
        if (!searchQuery) return true
        const hay = `${acc.name ?? ""} ${acc.nameEn ?? ""} ${acc.code ?? ""}`.toLowerCase()
        return hay.includes(searchQuery)
      })
      .map((acc) => {
        const defCur = (acc.defaultCurrency ?? "EGP") as AccountingCurrency
        const accEntries = entriesByAccount.get(acc._id) ?? []
        const balancesByCurrency: Record<AccountingCurrency, number> = { EGP: 0, USD: 0, EUR: 0 }
        const statusesByCurrency: Record<AccountingCurrency, "open" | "closed"> = { EGP: "open", USD: "open", EUR: "open" }
        for (const cur of ["EGP", "USD", "EUR"] as AccountingCurrency[]) {
          const ledger = computeAccountMonthCurrencyLedger({
            account: acc,
            allAccountEntries: accEntries,
            monthKey,
            currency: cur,
            closeRecord: closeMap.get(`${acc._id}:${cur}`) ?? null,
          })
          balancesByCurrency[cur] = ledger.totals.closingBalance
          statusesByCurrency[cur] = ledger.totals.monthStatus
        }
        return {
          _id: acc._id,
          category: acc.category,
          name: acc.name,
          nameEn: acc.nameEn ?? null,
          code: acc.code ?? null,
          defaultCurrency: defCur,
          isArchived: Boolean(acc.isArchived),
          primaryBalance: balancesByCurrency[defCur],
          monthStatus: statusesByCurrency[defCur],
          balancesByCurrency,
          statusesByCurrency,
        }
      })

    return response({
      success: true,
      monthKey,
      category,
      accounts: items,
      permissions: perms,
    })
  }

  // 3. POST /api/admin/accounting/accounts
  if (args.action === "accounting-account-create") {
    assertWriteOrigin(args.request)
    if (!perms.canCreateAccount) {
      reject(403, "Only authorized administrators may create accounting accounts")
    }
    const parsed = createAccountSchema.safeParse(await body(args))
    if (!parsed.success) {
      return response({ error: "Invalid account payload", details: parsed.error.format() }, 400)
    }
    const input = parsed.data
    const account = timestamped({
      category: input.category,
      name: input.name,
      nameEn: input.nameEn || input.name,
      code: input.code || `ACC-${Date.now().toString().slice(-6)}`,
      defaultCurrency: input.defaultCurrency,
      openingBalances: {
        EGP: input.openingBalances?.EGP ?? 0,
        USD: input.openingBalances?.USD ?? 0,
        EUR: input.openingBalances?.EUR ?? 0,
      },
      isArchived: false,
      notes: input.notes ?? "",
      createdBy: actor.user._id,
    })
    await store.commit({
      checks: [actor.snapshot],
      inserts: [{ table: "accounting_accounts", data: account }],
    })
    return response({ success: true, account }, 201)
  }

  // 4. GET /api/admin/accounting/accounts/[id] (Account statement with separated currencies)
  if (args.action === "accounting-account-statement") {
    if (!args.id) reject(400, "Account ID is required")
    const accountRow = await store.read("accounting_accounts", args.id)
    if (!accountRow) reject(404, "Accounting account not found")
    if (!isAccountVisibleToActor(accountRow.data, perms)) {
      reject(403, "You do not have access to this accounting account")
    }
    const account = accountRow.data
    const monthKey = parseMonthKey(url.searchParams.get("month"))
    const currency = parseCurrency(
      url.searchParams.get("currency"),
      (account.defaultCurrency as AccountingCurrency) || "EGP",
    )
    const filterType = (url.searchParams.get("type") ?? "all").trim()
    const filterDirection = (url.searchParams.get("direction") ?? "all").trim()
    const filterQuery = (url.searchParams.get("q") ?? "").trim().toLowerCase()

    const [entryRows, closeRows] = await Promise.all([
      store.list("accounting_entries", "accountId = ?", [account._id], "entryDate ASC, id ASC"),
      store.list("accounting_month_closes", "accountId = ? AND monthKey = ?", [account._id, monthKey]),
    ])
    const allAccountEntries = entryRows.map((row) => row.data)
    const closeByCur = new Map(closeRows.map((row) => [String(row.data.currency), row.data]))

    const currencyBalances: Record<AccountingCurrency, AccountingCurrencyTotalsBlock> = {
      EGP: computeAccountMonthCurrencyLedger({
        account,
        allAccountEntries,
        monthKey,
        currency: "EGP",
        closeRecord: closeByCur.get("EGP") ?? null,
      }).totals,
      USD: computeAccountMonthCurrencyLedger({
        account,
        allAccountEntries,
        monthKey,
        currency: "USD",
        closeRecord: closeByCur.get("USD") ?? null,
      }).totals,
      EUR: computeAccountMonthCurrencyLedger({
        account,
        allAccountEntries,
        monthKey,
        currency: "EUR",
        closeRecord: closeByCur.get("EUR") ?? null,
      }).totals,
    }

    const activeLedger = computeAccountMonthCurrencyLedger({
      account,
      allAccountEntries,
      monthKey,
      currency,
      closeRecord: closeByCur.get(currency) ?? null,
    })

    const filteredEntries = activeLedger.fullMonthRows.filter((entry) => {
      if (filterType !== "all") {
        if (filterType === "custom") {
          if (entry.entryKind !== "custom") return false
        } else if (entry.entryKind !== filterType && entry.brokerClass !== filterType) {
          return false
        }
      }
      if (filterDirection === "due_to_us" || filterDirection === "due_by_us") {
        if (entry.direction !== filterDirection) return false
      }
      if (filterQuery) {
        const hay = `${entry.customTypeName ?? ""} ${entry.reference ?? ""} ${entry.description ?? ""} ${entry.shipmentId ?? ""}`.toLowerCase()
        if (!hay.includes(filterQuery)) return false
      }
      return true
    })

    return response({
      success: true,
      monthKey,
      currency,
      account: {
        _id: account._id,
        category: account.category,
        name: account.name,
        nameEn: account.nameEn ?? account.name,
        code: account.code ?? null,
        defaultCurrency: account.defaultCurrency,
        isArchived: Boolean(account.isArchived),
      },
      summary: activeLedger.totals,
      currencyBalances,
      unfilteredEntriesCount: activeLedger.fullMonthRows.length,
      entries: filteredEntries.map((entry) => ({
        ...entry,
        carrierPdf: entry.carrierPdf
          ? {
              fileName: entry.carrierPdf.fileName,
              mimeType: entry.carrierPdf.mimeType,
              sizeBytes: entry.carrierPdf.sizeBytes,
              downloadUrl: `/api/admin/accounting/entries/${entry._id}/attachment`,
            }
          : null,
      })),
      permissions: perms,
    })
  }

  // 5. POST /api/admin/accounting/accounts/[id]/entries
  if (args.action === "accounting-entry-create") {
    assertWriteOrigin(args.request)
    if (!perms.canAddEntry) {
      reject(403, "You do not have permission to post accounting entries")
    }
    if (!args.id) reject(400, "Account ID is required")
    const accountRow = await store.read("accounting_accounts", args.id)
    if (!accountRow) reject(404, "Accounting account not found")
    if (!isAccountVisibleToActor(accountRow.data, perms)) {
      reject(403, "You do not have access to this accounting account")
    }
    const account = accountRow.data
    const idempotencyKey = args.request.headers.get("Idempotency-Key")?.trim() || null
    if (idempotencyKey) {
      const existing = await store.list(
        "accounting_entries",
        "accountId = ? AND idempotencyKey = ?",
        [account._id, idempotencyKey],
      )
      if (existing.length > 0) {
        return response({ success: true, entry: existing[0].data, replayed: true }, 200)
      }
    }

    const parsed = createEntrySchema.safeParse(await body(args))
    if (!parsed.success) {
      return response({ error: "Invalid entry payload", details: parsed.error.format() }, 400)
    }
    const input = parsed.data
    const category = account.category as AccountingCategory

    // Task 122: Broker custom entry type requires customTypeName + brokerClass (`expense` | `advance`);
    // reference, shipmentId, driveDocumentId, description remain strictly optional!
    if (input.entryKind === "custom") {
      if (!input.customTypeName || input.customTypeName.trim().length < 2) {
        return response({ error: "Custom entry type name is required when 'Other' is selected", code: "CUSTOM_TYPE_REQUIRED" }, 400)
      }
      if (category === "brokers" && !input.brokerClass) {
        return response({ error: "Customs broker custom type must specify Expense or Advance category", code: "BROKER_CLASS_REQUIRED" }, 400)
      }
    }

    const entryCurrency = (input.currency ?? account.defaultCurrency ?? "EGP") as AccountingCurrency
    const amountMinor = toMinor(input.amount)
    if (amountMinor <= 0) reject(400, "Entry amount must be greater than zero")

    const monthKey = input.entryDate.slice(0, 7)

    // Verify month is NOT closed for the target ledger currency!
    let ledgerCurrency: AccountingCurrency = entryCurrency
    let ledgerAmountMinor = amountMinor
    let customsConversion: Record<string, unknown> | null = null

    if (input.applyCustomsConversion && entryCurrency !== "EGP") {
      const rateRows = await store.list("accounting_exchange_rates", "currency = ?", [entryCurrency])
      const effective = findEffectiveRate(
        rateRows.map((row) => row.data),
        entryCurrency,
        input.entryDate,
      )
      if (!effective) {
        return response(
          {
            error: `No documented official customs exchange rate for ${entryCurrency} on or before ${input.entryDate}. Record an official rate before posting this conversion.`,
            code: "CUSTOMS_RATE_MISSING",
            currency: entryCurrency,
            entryDate: input.entryDate,
          },
          422,
        )
      }
      const rate = Number(effective.rateToEgp)
      const convertedAmount = Math.round(fromMinor(amountMinor) * rate * 100) / 100
      ledgerCurrency = "EGP"
      ledgerAmountMinor = toMinor(convertedAmount)
      customsConversion = {
        originalAmount: fromMinor(amountMinor),
        originalCurrency: entryCurrency,
        targetCurrency: "EGP",
        rate,
        convertedAmount,
        effectiveDate: effective.effectiveDate,
        source: effective.source,
        rateId: effective._id,
      }
    }

    const closed = await store.list(
      "accounting_month_closes",
      "accountId = ? AND monthKey = ? AND currency = ?",
      [account._id, monthKey, ledgerCurrency],
    )
    if (closed.length > 0) {
      return response(
        {
          error: `Month ${monthKey} (${ledgerCurrency}) is closed and locked against new entries.`,
          code: "MONTH_CLOSED",
          monthKey,
          currency: ledgerCurrency,
        },
        409,
      )
    }

    // Validate optional Carrier Invoice PDF attachment
    let carrierPdf: Record<string, unknown> | null = null
    if (input.carrierPdf) {
      const bytes = decodeBase64Bytes(input.carrierPdf.base64Content)
      if (bytes.byteLength < 5 || bytes.byteLength > 10 * 1024 * 1024) {
        return response({ error: "Carrier invoice PDF size must be between 5 bytes and 10 MB", code: "INVALID_ATTACHMENT" }, 400)
      }
      const sig = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3], bytes[4])
      if (sig !== "%PDF-") {
        return response({ error: "Carrier invoice attachment must be a valid PDF document", code: "INVALID_PDF_SIGNATURE" }, 400)
      }
      carrierPdf = {
        fileName: input.carrierPdf.fileName,
        mimeType: "application/pdf",
        sizeBytes: bytes.byteLength,
        base64Content: input.carrierPdf.base64Content.replace(/^data:application\/pdf;base64,/i, "").replace(/\s+/g, ""),
      }
    }

    const direction = input.direction ?? defaultDirectionForEntry(category, input.entryKind, input.brokerClass)
    const entry = timestamped({
      accountId: account._id,
      category,
      entryDate: input.entryDate,
      monthKey,
      entryKind: input.entryKind,
      customTypeName: input.entryKind === "custom" ? input.customTypeName?.trim() || null : null,
      brokerClass: category === "brokers" ? (input.brokerClass ?? (input.entryKind === "advance" ? "advance" : "expense")) : null,
      direction,
      amount: fromMinor(ledgerAmountMinor),
      currency: ledgerCurrency,
      originalCurrency: entryCurrency,
      originalAmount: fromMinor(amountMinor),
      reference: input.reference?.trim() || "",
      shipmentId: input.shipmentId?.trim() || "",
      driveDocumentId: input.driveDocumentId?.trim() || "",
      description: input.description?.trim() || "",
      customsConversion,
      carrierPdf,
      idempotencyKey,
      createdBy: actor.user._id,
    })

    await store.commit({
      checks: [actor.snapshot, accountRow],
      inserts: [{ table: "accounting_entries", data: entry }],
    })

    return response(
      {
        success: true,
        replayed: false,
        entry: {
          ...entry,
          carrierPdf: entry.carrierPdf
            ? {
                fileName: entry.carrierPdf.fileName,
                mimeType: entry.carrierPdf.mimeType,
                sizeBytes: entry.carrierPdf.sizeBytes,
                downloadUrl: `/api/admin/accounting/entries/${entry._id}/attachment`,
              }
            : null,
        },
      },
      201,
    )
  }

  // 6. GET /api/admin/accounting/entries/[entryId]/attachment (Protected Carrier Invoice PDF)
  if (args.action === "accounting-entry-attachment") {
    if (!args.id) reject(400, "Entry ID is required")
    const entryRow = await store.read("accounting_entries", args.id)
    if (!entryRow) reject(404, "Entry not found")
    const accountRow = await store.read("accounting_accounts", String(entryRow.data.accountId))
    if (!accountRow || !isAccountVisibleToActor(accountRow.data, perms)) {
      reject(403, "You do not have access to this attachment")
    }
    const pdfData = entryRow.data.carrierPdf
    if (!pdfData || typeof pdfData.base64Content !== "string") {
      reject(404, "No carrier PDF attached to this entry")
    }
    const bytes = decodeBase64Bytes(pdfData.base64Content)
    const safeName = String(pdfData.fileName || `carrier_invoice_${entryRow.id}.pdf`).replace(/[^a-zA-Z0-9_.-]/g, "_")
    const inline = url.searchParams.get("download") !== "1"
    return new Response(bytes as unknown as BodyInit, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${safeName}"`,
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
      },
    })
  }

  // 7. GET /api/admin/accounting/exchange-rates (list + optional conversion preview)
  if (args.action === "accounting-exchange-rates-list") {
    const rateRows = await store.list(
      "accounting_exchange_rates",
      "1 = 1",
      [],
      "effectiveDate DESC, createdAt DESC",
    )
    const rates = rateRows.map((row) => row.data)

    const previewCurrencyRaw = url.searchParams.get("previewCurrency")
    const previewDate = url.searchParams.get("previewDate")
    const previewAmountRaw = url.searchParams.get("previewAmount")
    let preview: Record<string, unknown> | null = null

    if (previewCurrencyRaw && previewDate) {
      const cur = parseCurrency(previewCurrencyRaw)
      const amt = Number(previewAmountRaw ?? 0)
      if (!Number.isFinite(amt) || amt < 0) reject(400, "Invalid preview amount")
      if (cur === "EGP") {
        preview = {
          available: true,
          originalAmount: amt,
          originalCurrency: "EGP",
          targetCurrency: "EGP",
          rate: 1,
          convertedAmount: Math.round(amt * 100) / 100,
          effectiveDate: previewDate,
          source: "Base Currency",
        }
      } else {
        const effective = findEffectiveRate(rates, cur, previewDate)
        if (!effective) {
          preview = {
            available: false,
            code: "CUSTOMS_RATE_MISSING",
            originalAmount: amt,
            originalCurrency: cur,
            targetCurrency: "EGP",
            entryDate: previewDate,
            message: `No documented official customs rate for ${cur} on or before ${previewDate}.`,
          }
        } else {
          const rate = Number(effective.rateToEgp)
          preview = {
            available: true,
            originalAmount: amt,
            originalCurrency: cur,
            targetCurrency: "EGP",
            rate,
            convertedAmount: Math.round(amt * rate * 100) / 100,
            effectiveDate: effective.effectiveDate,
            source: effective.source,
            rateId: effective._id,
          }
        }
      }
    }

    return response({
      success: true,
      rates,
      preview,
      permissions: perms,
    })
  }

  // 8. POST /api/admin/accounting/exchange-rates (Admin only)
  if (args.action === "accounting-exchange-rate-create") {
    assertWriteOrigin(args.request)
    if (!perms.canManageExchangeRates) {
      reject(403, "Only authorized administrators may manage official customs exchange rates")
    }
    const parsed = createExchangeRateSchema.safeParse(await body(args))
    if (!parsed.success) {
      return response({ error: "Invalid exchange rate payload", details: parsed.error.format() }, 400)
    }
    const input = parsed.data
    const record = timestamped({
      currency: input.currency,
      rateToEgp: Math.round(input.rateToEgp * 10000) / 10000,
      effectiveDate: input.effectiveDate,
      source: input.source,
      referenceNote: input.referenceNote ?? "",
      createdBy: actor.user._id,
    })
    await store.commit({
      checks: [actor.snapshot],
      inserts: [{ table: "accounting_exchange_rates", data: record }],
    })
    return response({ success: true, rate: record }, 201)
  }

  // 9. POST /api/admin/accounting/accounts/[id]/close-month (3-step reconciliation close)
  if (args.action === "accounting-month-close") {
    assertWriteOrigin(args.request)
    if (!perms.canCloseMonth) {
      reject(403, "You do not have permission to close accounting months")
    }
    if (!args.id) reject(400, "Account ID is required")
    const accountRow = await store.read("accounting_accounts", args.id)
    if (!accountRow) reject(404, "Accounting account not found")
    if (!isAccountVisibleToActor(accountRow.data, perms)) {
      reject(403, "You do not have access to this accounting account")
    }
    const parsed = closeMonthSchema.safeParse(await body(args))
    if (!parsed.success) {
      return response({ error: "Invalid month close payload", details: parsed.error.format() }, 400)
    }
    const input = parsed.data

    if (input.recordedClosingBalance === 0 && input.recordedDirection === "zero" && input.zeroConfirmed === false) {
      return response(
        { error: "Confirm zero closing balance after verifying account records.", code: "ZERO_CONFIRMATION_REQUIRED" },
        400,
      )
    }

    const existing = await store.list(
      "accounting_month_closes",
      "accountId = ? AND monthKey = ? AND currency = ?",
      [accountRow.id, input.monthKey, input.currency],
    )
    if (existing.length > 0) {
      return response(
        { error: `Month ${input.monthKey} (${input.currency}) is already closed.`, code: "MONTH_ALREADY_CLOSED", closeRecord: existing[0].data },
        409,
      )
    }

    const entryRows = await store.list(
      "accounting_entries",
      "accountId = ?",
      [accountRow.id],
      "entryDate ASC, id ASC",
    )
    const ledger = computeAccountMonthCurrencyLedger({
      account: accountRow.data,
      allAccountEntries: entryRows.map((row) => row.data),
      monthKey: input.monthKey,
      currency: input.currency,
      closeRecord: null,
    })

    const signedRecordedMinor =
      input.recordedDirection === "zero" || input.recordedClosingBalance === 0
        ? 0
        : input.recordedDirection === "due_by_us"
          ? -toMinor(input.recordedClosingBalance)
          : toMinor(input.recordedClosingBalance)
    const computedMinor = toMinor(ledger.totals.closingBalance)
    const differenceMinor = signedRecordedMinor - computedMinor

    const closeRecord = timestamped({
      _id: newAccountId(),
      accountId: accountRow.id,
      monthKey: input.monthKey,
      currency: input.currency,
      status: "closed",
      openingBalance: ledger.totals.openingBalance,
      totalDueToUs: ledger.totals.totalDueToUs,
      totalDueByUs: ledger.totals.totalDueByUs,
      totalPaid: ledger.totals.totalPaid,
      totalReceived: ledger.totals.totalReceived,
      computedClosingBalance: ledger.totals.closingBalance,
      recordedClosingBalance: fromMinor(signedRecordedMinor),
      recordedDirection: signedRecordedMinor === 0 ? "zero" : input.recordedDirection,
      difference: fromMinor(differenceMinor),
      matched: differenceMinor === 0,
      entriesCount: ledger.fullMonthRows.length,
      notes: input.notes ?? "",
      closedBy: actor.user._id,
      closedByName: `${actor.user.firstName ?? ""} ${actor.user.lastName ?? ""}`.trim(),
      closedAt: now(),
    })

    await store.commit({
      checks: [actor.snapshot, accountRow],
      inserts: [{ table: "accounting_month_closes", data: closeRecord }],
    })

    return response({ success: true, closeRecord }, 201)
  }

  // 10. GET /api/admin/accounting/accounts/[id]/report (Full-Month English JSON or A4 PDF — before or after close!)
  if (args.action === "accounting-account-report") {
    if (!perms.canExportPdf) {
      reject(403, "Exporting accounting reports requires export permission")
    }
    if (!args.id) reject(400, "Account ID is required")
    const accountRow = await store.read("accounting_accounts", args.id)
    if (!accountRow) reject(404, "Accounting account not found")
    if (!isAccountVisibleToActor(accountRow.data, perms)) {
      reject(403, "You do not have access to this accounting account")
    }
    const account = accountRow.data
    const monthKey = parseMonthKey(url.searchParams.get("month"))
    const currency = parseCurrency(
      url.searchParams.get("currency"),
      (account.defaultCurrency as AccountingCurrency) || "EGP",
    )
    const format = (url.searchParams.get("format") ?? "pdf").toLowerCase()
    const reportType =
      url.searchParams.get("scope") === "statement"
        ? "account_statement"
        : "monthly_account_report"

    const [entryRows, closeRows] = await Promise.all([
      store.list("accounting_entries", "accountId = ?", [account._id], "entryDate ASC, id ASC"),
      store.list("accounting_month_closes", "accountId = ? AND monthKey = ?", [account._id, monthKey]),
    ])
    const allAccountEntries = entryRows.map((row) => row.data)
    const closeByCur = new Map(closeRows.map((row) => [String(row.data.currency), row.data]))

    // CRITICAL (Task 124 / MOB-042): Report ALWAYS includes the FULL month's entries
    // for the selected currency, ignoring any client statement filters!
    const primaryLedger = computeAccountMonthCurrencyLedger({
      account,
      allAccountEntries,
      monthKey,
      currency,
      closeRecord: closeByCur.get(currency) ?? null,
    })

    const otherCurrencyTotals: AccountingCurrencyTotalsBlock[] = []
    for (const cur of ["EGP", "USD", "EUR"] as AccountingCurrency[]) {
      if (cur === currency) continue
      const hasActivity =
        resolveOpeningBalanceMinor(account, cur) !== 0 ||
        allAccountEntries.some((entry) => entry.currency === cur)
      if (!hasActivity) continue
      otherCurrencyTotals.push(
        computeAccountMonthCurrencyLedger({
          account,
          allAccountEntries,
          monthKey,
          currency: cur,
          closeRecord: closeByCur.get(cur) ?? null,
        }).totals,
      )
    }

    const reportEntries: AccountingReportEntryRow[] = primaryLedger.fullMonthRows.map((entry) => ({
      id: entry._id,
      entryDate: String(entry.entryDate),
      entryKindLabel: describeEntryKindEn(entry),
      description: String(entry.description || entry.customTypeName || describeEntryKindEn(entry)),
      reference: String(entry.reference || "-"),
      direction: (entry.direction === "due_by_us" ? "due_by_us" : "due_to_us") as AccountingDirection,
      amount: Number(entry.amount ?? 0),
      currency: currency as AccountingReportCurrency,
      runningBalance: Number(entry.runningBalance ?? 0),
      customsConversionNote: entry.customsConversion
        ? `Customs FX: ${entry.customsConversion.originalAmount} ${entry.customsConversion.originalCurrency} x ${entry.customsConversion.rate} EGP (Effective ${entry.customsConversion.effectiveDate}, ${entry.customsConversion.source})`
        : null,
    }))

    const reportModel: AccountingMonthlyReportData = {
      reportType,
      generatedAt: now(),
      monthKey,
      account: {
        id: account._id,
        name: String(account.name),
        nameEn: typeof account.nameEn === "string" ? account.nameEn : null,
        code: typeof account.code === "string" ? account.code : null,
        categoryLabelEn: CATEGORY_LABELS_EN[account.category as AccountingCategory] ?? "Account",
        defaultCurrency: (account.defaultCurrency ?? "EGP") as AccountingReportCurrency,
      },
      primaryCurrency: currency as AccountingReportCurrency,
      monthStatus: primaryLedger.totals.monthStatus,
      totals: primaryLedger.totals,
      otherCurrencyTotals,
      entries: reportEntries,
    }

    if (format === "json") {
      return response({ success: true, report: reportModel })
    }

    const pdfBytes = await generateAccountingReportPdfBuffer(reportModel)
    const safeName = `${reportType}_${account._id}_${monthKey}_${currency}`.replace(/[^a-zA-Z0-9_.-]/g, "_")
    const inline = url.searchParams.get("download") !== "1"
    return new Response(pdfBytes as unknown as BodyInit, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${safeName}.pdf"`,
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
      },
    })
  }

  return reject(404, "Unknown accounting operation")
}
