/**
 * MOB-042 — NileLink Team Accounting Pure TypeScript Core.
 *
 * Shared between mobile screens, web preview, and Node unit tests:
 * - Strictly separates currency balances (EGP / USD / EUR) — NEVER sums across currencies.
 * - Formats dates strictly as `DD/MM/YYYY` and suppresses `.00` ONLY on exact integers.
 * - Enforces Task 122 customs-broker rules: ONLY entry type (+ custom type name & broker
 *   class when `custom`), amount, and date are mandatory; reference/shipment/drive/notes optional.
 * - Enforces Task 123 customs exchange-rate rules: locates latest official rate with
 *   `effectiveDate <= entryDate`, previews exact EGP conversion, and strictly blocks approval
 *   (`CUSTOMS_RATE_MISSING`) when no documented official rate exists for that date.
 * - Enforces Task 124 3-step month-close reconciliation: signed balance computation,
 *   difference in currency units, explicit `0` balance confirmation, and full-month English
 *   report generation (ignoring statement filters!) before and after closing.
 */

export type AccountingCategory = "suppliers" | "carriers" | "brokers" | "customers"
export type AccountingCurrency = "EGP" | "USD" | "EUR"
export type AccountingDirection = "due_to_us" | "due_by_us"
export type AccountingRecordedDirection = "due_to_us" | "due_by_us" | "zero"

export type AccountingEntryKind =
  | "receivable"
  | "payable"
  | "payment"
  | "receipt"
  | "expense"
  | "advance"
  | "carrier_invoice"
  | "customer_invoice"
  | "custom"

export type AccountingRolePreset =
  | "super_admin"
  | "accounts_staff"
  | "limited_accounts"
  | "designer"
  | "docs_staff"

export interface AccountingPermissions {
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

export interface AccountingCategorySummary {
  category: AccountingCategory
  labelEn: string
  accountCount: number
  netBalance: number
  currency: AccountingCurrency
  openMonths: number
  closedMonths: number
}

export interface AccountingOverviewPayload {
  monthKey: string
  currency: AccountingCurrency
  availableCurrencies: AccountingCurrency[]
  summary: {
    currency: AccountingCurrency
    netBalance: number
    totalDueToUs: number
    totalDueByUs: number
    monthlyCollections: number
    totalsScope: "global" | "scoped"
    visibleAccountCount: number
  }
  categories: AccountingCategorySummary[]
  permissions: AccountingPermissions
}

export interface AccountingAccountItem {
  _id: string
  category: AccountingCategory
  name: string
  nameEn: string | null
  code: string | null
  defaultCurrency: AccountingCurrency
  isArchived: boolean
  primaryBalance: number
  monthStatus: "open" | "closed"
  balancesByCurrency: Record<AccountingCurrency, number>
  statusesByCurrency: Record<AccountingCurrency, "open" | "closed">
}

export interface AccountingReconciliationRecord {
  recordedClosingBalance: number
  recordedDirection: AccountingRecordedDirection
  difference: number
  matched: boolean
  closedAt?: string | null
}

export interface AccountingCurrencyLedgerSummary {
  currency: AccountingCurrency
  openingBalance: number
  totalDueToUs: number
  totalDueByUs: number
  totalPaid: number
  totalReceived: number
  closingBalance: number
  monthStatus: "open" | "closed"
  reconciliation: AccountingReconciliationRecord | null
}

export interface AccountingCustomsConversion {
  originalAmount: number
  originalCurrency: AccountingCurrency
  targetCurrency: "EGP"
  rate: number
  convertedAmount: number
  effectiveDate: string
  source: string
  rateId?: string
}

export interface AccountingCarrierPdfMeta {
  fileName: string
  mimeType: string
  sizeBytes: number
  downloadUrl?: string
  base64Content?: string
}

export interface AccountingLedgerEntry {
  _id: string
  accountId: string
  category: AccountingCategory
  entryDate: string // YYYY-MM-DD
  monthKey: string // YYYY-MM
  entryKind: AccountingEntryKind
  customTypeName?: string | null
  brokerClass?: "expense" | "advance" | null
  direction: AccountingDirection
  amount: number
  currency: AccountingCurrency
  originalCurrency?: AccountingCurrency
  originalAmount?: number
  reference: string
  shipmentId?: string
  driveDocumentId?: string
  description: string
  runningBalance: number
  customsConversion?: AccountingCustomsConversion | null
  carrierPdf?: AccountingCarrierPdfMeta | null
}

export interface AccountingStatementPayload {
  monthKey: string
  currency: AccountingCurrency
  account: {
    _id: string
    category: AccountingCategory
    name: string
    nameEn: string | null
    code: string | null
    defaultCurrency: AccountingCurrency
    isArchived: boolean
  }
  summary: AccountingCurrencyLedgerSummary
  currencyBalances: Record<AccountingCurrency, AccountingCurrencyLedgerSummary>
  unfilteredEntriesCount: number
  entries: AccountingLedgerEntry[]
  permissions: AccountingPermissions
}

export interface CustomsExchangeRate {
  _id: string
  currency: "USD" | "EUR"
  rateToEgp: number
  effectiveDate: string // YYYY-MM-DD
  source: string
  referenceNote?: string
  createdAt?: string
}

export interface StatementFilterState {
  type: "all" | AccountingEntryKind
  direction: "all" | AccountingDirection
  query: string
}

export interface EntryDraftInput {
  category: AccountingCategory
  entryKind: AccountingEntryKind
  customTypeName: string
  brokerClass: "expense" | "advance" | null
  direction: AccountingDirection
  amountText: string
  currency: AccountingCurrency
  entryDate: string // YYYY-MM-DD
  reference: string
  shipmentId: string
  driveDocumentId: string
  description: string
  applyCustomsConversion: boolean
  carrierPdf: AccountingCarrierPdfMeta | null
}

export interface EntryValidationResult {
  valid: boolean
  errorCode:
    | "NONE"
    | "INVALID_AMOUNT"
    | "TOO_MANY_DECIMALS"
    | "INVALID_DATE"
    | "CUSTOM_TYPE_REQUIRED"
    | "BROKER_CLASS_REQUIRED"
    | "CUSTOMS_RATE_MISSING"
    | "MONTH_CLOSED"
  errorAr: string | null
  errorEn: string | null
  parsedAmount: number | null
  conversion: AccountingCustomsConversion | null
}

export interface MonthCloseReconciliationResult {
  valid: boolean
  computedClosingBalance: number
  signedEnteredBalance: number
  difference: number
  matched: boolean
  requiresZeroConfirmation: boolean
  errorAr: string | null
  errorEn: string | null
}

export interface EnglishReportModel {
  reportType: "account_statement" | "monthly_account_report"
  titleEn: string
  generatedDateDMY: string
  monthKey: string
  monthLabelEn: string
  accountDisplayName: string
  accountCode: string | null
  categoryLabelEn: string
  defaultCurrency: AccountingCurrency
  currency: AccountingCurrency
  monthStatus: "open" | "closed"
  summary: AccountingCurrencyLedgerSummary
  otherCurrencies: AccountingCurrencyLedgerSummary[]
  fullMonthEntriesCount: number
  entries: Array<{
    id: string
    dateDMY: string
    typeLabelEn: string
    description: string
    reference: string
    directionLabelEn: "Due to Us" | "Due by Us"
    direction: AccountingDirection
    amountFormatted: string
    runningBalanceFormatted: string
    customsNote: string | null
  }>
  estimatedPageCount: number
}

export const ACCOUNTING_CURRENCIES: AccountingCurrency[] = ["EGP", "USD", "EUR"]

export const ACCOUNTING_MONTH_OPTIONS = [
  { key: "2026-12", ar: "ديسمبر 2026", en: "December 2026" },
  { key: "2026-11", ar: "نوفمبر 2026", en: "November 2026" },
  { key: "2026-10", ar: "أكتوبر 2026", en: "October 2026" },
] as const

export const ACCOUNTING_CATEGORIES: Array<{
  key: AccountingCategory
  ar: string
  en: string
  arDesc: string
  enDesc: string
}> = [
  {
    key: "suppliers",
    ar: "الموردون والحسابات المتبادلة",
    en: "Suppliers & Mutual Accounts",
    arDesc: "حسابات الموردين والخدمات المتبادلة",
    enDesc: "Vendor & mutual ledger accounts",
  },
  {
    key: "carriers",
    ar: "شركات الشحن",
    en: "Shipping Carriers",
    arDesc: "فواتير الناقلين ومرفقات PDF",
    enDesc: "Carrier invoices & PDF attachments",
  },
  {
    key: "brokers",
    ar: "المخلصون الجمركيون",
    en: "Customs Brokers",
    arDesc: "المصروفات والعهد والأنواع المخصصة",
    enDesc: "Expenses, advances & custom types",
  },
  {
    key: "customers",
    ar: "العملاء",
    en: "Customers",
    arDesc: "كشوف حسابات العملاء والتحصيلات",
    enDesc: "Customer ledgers & collections",
  },
]

export function getCategoryLabel(category: AccountingCategory, locale: "ar" | "en"): string {
  const found = ACCOUNTING_CATEGORIES.find((c) => c.key === category)
  if (!found) return category
  return locale === "ar" ? found.ar : found.en
}

export function getMonthLabel(monthKey: string, locale: "ar" | "en"): string {
  const found = ACCOUNTING_MONTH_OPTIONS.find((m) => m.key === monthKey)
  if (found) return locale === "ar" ? found.ar : found.en
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey)
  if (!match) return monthKey
  const enMonths = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
  ]
  const arMonths = [
    "يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو",
    "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر",
  ]
  const idx = Number(match[2]) - 1
  return locale === "ar"
    ? `${arMonths[idx] ?? match[2]} ${match[1]}`
    : `${enMonths[idx] ?? match[2]} ${match[1]}`
}

/**
 * Formats numbers using Latin digits `0-9`, thousands separators, and suppresses
 * `.00` ONLY when the number is an exact integer (`25,000` vs `25,000.50` vs `0`).
 */
export function formatAccountingAmount(
  value: number,
  currency?: AccountingCurrency,
  options?: { signed?: boolean },
): string {
  const safe = Number.isFinite(value) ? value : 0
  const rounded = Math.round(safe * 100) / 100
  const normalized = Object.is(rounded, -0) ? 0 : rounded
  const abs = Math.abs(normalized)
  const isWhole = Math.abs(abs - Math.trunc(abs)) < 1e-9
  const digits = abs.toLocaleString("en-US", {
    minimumFractionDigits: isWhole ? 0 : 2,
    maximumFractionDigits: 2,
  })
  const sign =
    normalized < 0 ? "-" : options?.signed && normalized > 0 ? "+" : ""
  return currency ? `${sign}${digits} ${currency}` : `${sign}${digits}`
}

/** Formats ISO or YYYY-MM-DD strictly as `DD/MM/YYYY` with Latin digits. */
export function formatAccountingDateDMY(value: string | null | undefined): string {
  if (!value) return "-"
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim())
  if (match) return `${match[3]}/${match[2]}/${match[1]}`
  const parsed = new Date(value)
  if (!Number.isFinite(parsed.getTime())) return value
  const d = String(parsed.getUTCDate()).padStart(2, "0")
  const m = String(parsed.getUTCMonth() + 1).padStart(2, "0")
  const y = String(parsed.getUTCFullYear())
  return `${d}/${m}/${y}`
}

export function getEntryKindLabel(
  entry: Pick<AccountingLedgerEntry, "entryKind" | "customTypeName" | "brokerClass">,
  locale: "ar" | "en",
): string {
  const ar = locale === "ar"
  if (entry.entryKind === "custom" && entry.customTypeName?.trim()) {
    const base = entry.customTypeName.trim()
    if (entry.brokerClass === "advance") {
      return ar ? `${base} (عهدة)` : `${base} (Advance)`
    }
    if (entry.brokerClass === "expense") {
      return ar ? `${base} (مصروف)` : `${base} (Expense)`
    }
    return base
  }
  const map: Record<AccountingEntryKind, [string, string]> = {
    receivable: ["حركة لنا", "Receivable"],
    payable: ["حركة علينا", "Payable"],
    payment: ["سند صرف / دفعة", "Payment"],
    receipt: ["سند قبض", "Receipt"],
    expense: ["مصروف تخليص", "Broker Expense"],
    advance: ["عهدة تخليص", "Broker Advance"],
    carrier_invoice: ["فاتورة ناقل", "Carrier Invoice"],
    customer_invoice: ["فاتورة عميل", "Customer Invoice"],
    custom: ["نوع آخر", "Custom Entry"],
  }
  const pair = map[entry.entryKind] ?? ["حركة", "Entry"]
  return ar ? pair[0] : pair[1]
}

export function parseDecimalAmount(raw: string): {
  ok: boolean
  value: number | null
  code: "EMPTY" | "INVALID" | "TOO_MANY_DECIMALS" | "NEGATIVE" | "OK"
} {
  const normalized = raw.trim().replace(/,/g, "")
  if (!normalized) return { ok: false, value: null, code: "EMPTY" }
  if (!/^-?\d+(\.\d+)?$/.test(normalized)) {
    return { ok: false, value: null, code: "INVALID" }
  }
  const parts = normalized.split(".")
  if (parts[1] && parts[1].length > 2) {
    return { ok: false, value: null, code: "TOO_MANY_DECIMALS" }
  }
  const parsed = Number(normalized)
  if (!Number.isFinite(parsed)) return { ok: false, value: null, code: "INVALID" }
  if (parsed < 0) return { ok: false, value: null, code: "NEGATIVE" }
  return { ok: true, value: Math.round(parsed * 100) / 100, code: "OK" }
}

/**
 * Resolves the latest documented official customs exchange rate whose `effectiveDate <= entryDate`.
 * Strictly returns `null` if no documented rate covers `entryDate` (NEVER uses market rate fallback).
 */
export function resolveEffectiveCustomsRate(
  rates: CustomsExchangeRate[],
  currency: AccountingCurrency,
  entryDate: string,
): CustomsExchangeRate | null {
  if (currency === "EGP") return null
  const eligible = rates
    .filter((r) => r.currency === currency && r.effectiveDate <= entryDate)
    .sort((a, b) => {
      const cmp = b.effectiveDate.localeCompare(a.effectiveDate)
      if (cmp !== 0) return cmp
      return (b.createdAt ?? "").localeCompare(a.createdAt ?? "")
    })
  return eligible[0] ?? null
}

export function computeCustomsConversionPreview(
  amount: number,
  currency: AccountingCurrency,
  entryDate: string,
  rates: CustomsExchangeRate[],
):
  | { ok: true; conversion: AccountingCustomsConversion }
  | { ok: false; errorCode: "CUSTOMS_RATE_MISSING"; messageAr: string; messageEn: string } {
  if (currency === "EGP") {
    return {
      ok: true,
      conversion: {
        originalAmount: amount,
        originalCurrency: "EGP",
        targetCurrency: "EGP",
        rate: 1,
        convertedAmount: amount,
        effectiveDate: entryDate,
        source: "Base Currency",
      },
    }
  }
  const rate = resolveEffectiveCustomsRate(rates, currency, entryDate)
  if (!rate) {
    return {
      ok: false,
      errorCode: "CUSTOMS_RATE_MISSING",
      messageAr: `لا يوجد سعر صرف جمركي موثق لعملة ${currency} سارٍ بتاريخ ${formatAccountingDateDMY(entryDate)}. يجب تسجيل سعر رسمي من مصلحة الجمارك أو نافذة قبل الاعتماد.`,
      messageEn: `No documented official customs exchange rate for ${currency} effective on or before ${formatAccountingDateDMY(entryDate)}. Record an official rate before posting.`,
    }
  }
  const converted = Math.round(amount * rate.rateToEgp * 100) / 100
  return {
    ok: true,
    conversion: {
      originalAmount: amount,
      originalCurrency: currency,
      targetCurrency: "EGP",
      rate: rate.rateToEgp,
      convertedAmount: converted,
      effectiveDate: rate.effectiveDate,
      source: rate.source,
      rateId: rate._id,
    },
  }
}

export function validateAccountingEntryDraft(
  draft: EntryDraftInput,
  rates: CustomsExchangeRate[],
  monthClosedForTargetCurrency: boolean,
): EntryValidationResult {
  if (monthClosedForTargetCurrency) {
    return {
      valid: false,
      errorCode: "MONTH_CLOSED",
      errorAr: "هذا الشهر مقفل ولا يمكن إضافة حركات جديدة عليه.",
      errorEn: "This month is closed and locked against new entries.",
      parsedAmount: null,
      conversion: null,
    }
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.entryDate.trim())) {
    return {
      valid: false,
      errorCode: "INVALID_DATE",
      errorAr: "أدخل تاريخ حركة صحيحًا بصيغة YYYY-MM-DD.",
      errorEn: "Enter a valid entry date (YYYY-MM-DD).",
      parsedAmount: null,
      conversion: null,
    }
  }
  const parsedAmt = parseDecimalAmount(draft.amountText)
  if (!parsedAmt.ok || parsedAmt.value === null || parsedAmt.value <= 0) {
    if (parsedAmt.code === "TOO_MANY_DECIMALS") {
      return {
        valid: false,
        errorCode: "TOO_MANY_DECIMALS",
        errorAr: "يُسمح بمنزلتين عشريتين كحد أقصى في المبلغ.",
        errorEn: "Amount supports at most 2 decimal places.",
        parsedAmount: null,
        conversion: null,
      }
    }
    return {
      valid: false,
      errorCode: "INVALID_AMOUNT",
      errorAr: "أدخل مبلغًا صحيحًا أكبر من صفر.",
      errorEn: "Enter a valid amount greater than zero.",
      parsedAmount: null,
      conversion: null,
    }
  }

  // Task 122: Custom type name & broker class (`expense` / `advance`) required when `custom`;
  // Reference, Shipment ID, Drive Doc ID, and Description remain STRICTLY OPTIONAL.
  if (draft.entryKind === "custom") {
    if (draft.customTypeName.trim().length < 2) {
      return {
        valid: false,
        errorCode: "CUSTOM_TYPE_REQUIRED",
        errorAr: "اكتب اسم النوع المخصص عند اختيار «نوع آخر».",
        errorEn: "Enter a custom type name when selecting 'Other'.",
        parsedAmount: parsedAmt.value,
        conversion: null,
      }
    }
    if (draft.category === "brokers" && !draft.brokerClass) {
      return {
        valid: false,
        errorCode: "BROKER_CLASS_REQUIRED",
        errorAr: "اختر تصنيف النوع المخصص للمخلص: مصروف أو عهدة.",
        errorEn: "Choose whether this custom broker entry is an Expense or Advance.",
        parsedAmount: parsedAmt.value,
        conversion: null,
      }
    }
  }

  // Task 123: Customs FX conversion gate
  if (draft.applyCustomsConversion && draft.currency !== "EGP") {
    const preview = computeCustomsConversionPreview(
      parsedAmt.value,
      draft.currency,
      draft.entryDate,
      rates,
    )
    if (!preview.ok) {
      return {
        valid: false,
        errorCode: "CUSTOMS_RATE_MISSING",
        errorAr: preview.messageAr,
        errorEn: preview.messageEn,
        parsedAmount: parsedAmt.value,
        conversion: null,
      }
    }
    return {
      valid: true,
      errorCode: "NONE",
      errorAr: null,
      errorEn: null,
      parsedAmount: parsedAmt.value,
      conversion: preview.conversion,
    }
  }

  return {
    valid: true,
    errorCode: "NONE",
    errorAr: null,
    errorEn: null,
    parsedAmount: parsedAmt.value,
    conversion: null,
  }
}

/**
 * Task 124 — Computes month-close reconciliation signed balance, exact difference,
 * and allows explicit zero closing balance (`0`) after user verification!
 */
export function computeMonthCloseReconciliation(params: {
  computedClosingBalance: number
  enteredAmountText: string
  enteredDirection: AccountingRecordedDirection
  zeroConfirmed: boolean
}): MonthCloseReconciliationResult {
  const { computedClosingBalance, enteredAmountText, enteredDirection, zeroConfirmed } = params
  const computedMinor = Math.round(computedClosingBalance * 100)

  if (enteredDirection === "zero") {
    const diffMinor = 0 - computedMinor
    return {
      valid: zeroConfirmed,
      computedClosingBalance,
      signedEnteredBalance: 0,
      difference: diffMinor / 100,
      matched: diffMinor === 0,
      requiresZeroConfirmation: !zeroConfirmed,
      errorAr: zeroConfirmed
        ? null
        : "أكّد أن الرصيد الختامي الفعلي يساوي صفر بعد مراجعة كشف الحساب أو المستندات.",
      errorEn: zeroConfirmed
        ? null
        : "Confirm that the verified actual closing balance is zero before proceeding.",
    }
  }

  const parsed = parseDecimalAmount(enteredAmountText)
  if (!parsed.ok || parsed.value === null) {
    return {
      valid: false,
      computedClosingBalance,
      signedEnteredBalance: 0,
      difference: -computedClosingBalance,
      matched: false,
      requiresZeroConfirmation: false,
      errorAr: "أدخل الرصيد الختامي حسب كشف الحساب أو المستندات.",
      errorEn: "Enter the closing balance from statement or records.",
    }
  }

  const absMinor = Math.round(parsed.value * 100)
  if (absMinor === 0 && !zeroConfirmed) {
    return {
      valid: false,
      computedClosingBalance,
      signedEnteredBalance: 0,
      difference: (0 - computedMinor) / 100,
      matched: computedMinor === 0,
      requiresZeroConfirmation: true,
      errorAr: "القيمة الصفرية صحيحة بعد التحقق — فعّل تأكيد الرصيد الصفري للمتابعة.",
      errorEn: "Zero is valid after verification — check the zero-balance confirmation to proceed.",
    }
  }

  const signedMinor =
    absMinor === 0
      ? 0
      : enteredDirection === "due_by_us"
        ? -absMinor
        : absMinor
  const diffMinor = signedMinor - computedMinor
  return {
    valid: true,
    computedClosingBalance,
    signedEnteredBalance: signedMinor / 100,
    difference: diffMinor / 100,
    matched: diffMinor === 0,
    requiresZeroConfirmation: false,
    errorAr: null,
    errorEn: null,
  }
}

/**
 * Builds the English-only LTR report payload for in-app preview, printing, and PDF export.
 * ALWAYS uses the full month's unfiltered entries (Task 124 / MOB-042).
 */
export function buildEnglishMonthlyReportModel(params: {
  reportType: "account_statement" | "monthly_account_report"
  monthKey: string
  currency: AccountingCurrency
  account: AccountingStatementPayload["account"]
  summary: AccountingCurrencyLedgerSummary
  allCurrencyBalances: Record<AccountingCurrency, AccountingCurrencyLedgerSummary>
  fullMonthEntries: AccountingLedgerEntry[]
  generatedAtIso?: string
}): EnglishReportModel {
  const {
    reportType,
    monthKey,
    currency,
    account,
    summary,
    allCurrencyBalances,
    fullMonthEntries,
    generatedAtIso,
  } = params
  const otherCurrencies = ACCOUNTING_CURRENCIES.filter((c) => c !== currency)
    .map((c) => allCurrencyBalances[c])
    .filter(
      (b) =>
        b &&
        (b.openingBalance !== 0 ||
          b.totalDueToUs !== 0 ||
          b.totalDueByUs !== 0 ||
          b.closingBalance !== 0),
    )

  const rows = fullMonthEntries.map((entry) => ({
    id: entry._id,
    dateDMY: formatAccountingDateDMY(entry.entryDate),
    typeLabelEn: getEntryKindLabel(entry, "en"),
    description: entry.description || entry.customTypeName || getEntryKindLabel(entry, "en"),
    reference: entry.reference || "-",
    directionLabelEn: (entry.direction === "due_to_us" ? "Due to Us" : "Due by Us") as
      | "Due to Us"
      | "Due by Us",
    direction: entry.direction,
    amountFormatted: formatAccountingAmount(entry.amount, currency),
    runningBalanceFormatted: formatAccountingAmount(entry.runningBalance, currency),
    customsNote: entry.customsConversion
      ? `Customs FX: ${formatAccountingAmount(entry.customsConversion.originalAmount, entry.customsConversion.originalCurrency)} x ${entry.customsConversion.rate} EGP (Effective ${formatAccountingDateDMY(entry.customsConversion.effectiveDate)} · ${entry.customsConversion.source})`
      : null,
  }))

  // A4 layout fits ~24 rows on page 1 and ~36 rows per subsequent page with repeated headers
  const estimatedPageCount =
    rows.length <= 24 ? 1 : 1 + Math.ceil((rows.length - 24) / 36)

  return {
    reportType,
    titleEn:
      reportType === "monthly_account_report"
        ? "MONTHLY ACCOUNT REPORT"
        : "ACCOUNT STATEMENT",
    generatedDateDMY: formatAccountingDateDMY(generatedAtIso ?? new Date().toISOString()),
    monthKey,
    monthLabelEn: getMonthLabel(monthKey, "en"),
    accountDisplayName: account.nameEn || account.name,
    accountCode: account.code,
    categoryLabelEn: getCategoryLabel(account.category, "en"),
    defaultCurrency: account.defaultCurrency,
    currency,
    monthStatus: summary.monthStatus,
    summary,
    otherCurrencies,
    fullMonthEntriesCount: rows.length,
    entries: rows,
    estimatedPageCount,
  }
}

export function filterStatementEntries(
  entries: AccountingLedgerEntry[],
  filters: StatementFilterState,
): AccountingLedgerEntry[] {
  const q = filters.query.trim().toLowerCase()
  return entries.filter((entry) => {
    if (filters.type !== "all") {
      if (filters.type === "custom") {
        if (entry.entryKind !== "custom") return false
      } else if (entry.entryKind !== filters.type && entry.brokerClass !== filters.type) {
        return false
      }
    }
    if (filters.direction !== "all" && entry.direction !== filters.direction) {
      return false
    }
    if (q) {
      const hay = `${entry.customTypeName ?? ""} ${entry.reference ?? ""} ${entry.description ?? ""} ${entry.shipmentId ?? ""}`.toLowerCase()
      if (!hay.includes(q)) return false
    }
    return true
  })
}

export function buildAccountingIdempotencyKey(
  accountId: string,
  entryKind: string,
  amount: number,
  entryDate: string,
  nonce: string,
): string {
  return `mob042_${accountId.slice(-8)}_${entryKind}_${Math.round(amount * 100)}_${entryDate.replace(/-/g, "")}_${nonce}`.slice(
    0,
    96,
  )
}

/* -------------------------------------------------------------------------- */
/*  Isolated Web Preview State Engine (Zero Production D1 Writes)             */
/* -------------------------------------------------------------------------- */

export interface IsolatedAccountingDataset {
  accounts: Array<{
    _id: string
    category: AccountingCategory
    name: string
    nameEn: string
    code: string
    defaultCurrency: AccountingCurrency
    isArchived: boolean
    openingBalances: Record<AccountingCurrency, number>
  }>
  entries: AccountingLedgerEntry[]
  rates: CustomsExchangeRate[]
  closes: Record<string, AccountingReconciliationRecord> // `${accountId}:${monthKey}:${currency}`
}

export function getPermissionsForRolePreset(preset: AccountingRolePreset): AccountingPermissions {
  if (preset === "docs_staff") {
    return {
      canViewAccounting: false,
      canCreateAccount: false,
      canAddEntry: false,
      canCloseMonth: false,
      canExportPdf: false,
      canManageExchangeRates: false,
      readOnly: true,
      totalsScope: "scoped",
      allowedCategories: [],
      allowedAccountIds: [],
    }
  }
  if (preset === "designer") {
    return {
      canViewAccounting: true,
      canCreateAccount: false,
      canAddEntry: false,
      canCloseMonth: false,
      canExportPdf: false,
      canManageExchangeRates: false,
      readOnly: true,
      totalsScope: "global",
      allowedCategories: null,
      allowedAccountIds: null,
    }
  }
  if (preset === "limited_accounts") {
    return {
      canViewAccounting: true,
      canCreateAccount: false,
      canAddEntry: true,
      canCloseMonth: false,
      canExportPdf: true,
      canManageExchangeRates: false,
      readOnly: false,
      totalsScope: "scoped",
      allowedCategories: ["brokers", "carriers"],
      allowedAccountIds: ["acc-broker-01", "acc-carrier-01"],
    }
  }
  if (preset === "accounts_staff") {
    return {
      canViewAccounting: true,
      canCreateAccount: false,
      canAddEntry: true,
      canCloseMonth: true,
      canExportPdf: true,
      canManageExchangeRates: false,
      readOnly: false,
      totalsScope: "global",
      allowedCategories: null,
      allowedAccountIds: null,
    }
  }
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

export function createIsolatedAccountingDataset(): IsolatedAccountingDataset {
  const accounts: IsolatedAccountingDataset["accounts"] = [
    {
      _id: "acc-supplier-01",
      category: "suppliers",
      name: "شركة الأفق للخدمات اللوجستية",
      nameEn: "Horizon Logistics Services",
      code: "SUP-101",
      defaultCurrency: "EGP",
      isArchived: false,
      openingBalances: { EGP: 1250, USD: 150, EUR: 0 },
    },
    {
      _id: "acc-supplier-02",
      category: "suppliers",
      name: "مؤسسة النيل للتغليف (مؤرشف)",
      nameEn: "Nile Packaging Corp (Archived)",
      code: "SUP-089",
      defaultCurrency: "EGP",
      isArchived: true,
      openingBalances: { EGP: 0, USD: 0, EUR: 0 },
    },
    {
      _id: "acc-carrier-01",
      category: "carriers",
      name: "شركة المسار للشحن البحري",
      nameEn: "Route Marine Shipping",
      code: "CAR-204",
      defaultCurrency: "USD",
      isArchived: false,
      openingBalances: { EGP: 4500, USD: 1200, EUR: 300 },
    },
    {
      _id: "acc-broker-01",
      category: "brokers",
      name: "مكتب الميناء للتخليص الجمركي",
      nameEn: "Port Customs Clearance Office",
      code: "BRK-309",
      defaultCurrency: "EGP",
      isArchived: false,
      openingBalances: { EGP: 3000, USD: 0, EUR: 0 },
    },
    {
      _id: "acc-customer-01",
      category: "customers",
      name: "شركة الدلتا للتصدير والتجارة",
      nameEn: "Delta Exports & Trading Co.",
      code: "CUS-412",
      defaultCurrency: "EGP",
      isArchived: false,
      openingBalances: { EGP: 8500, USD: 2100, EUR: 500 },
    },
  ]

  const rates: CustomsExchangeRate[] = [
    {
      _id: "fx-usd-2026-12",
      currency: "USD",
      rateToEgp: 50,
      effectiveDate: "2026-12-01",
      source: "Nafeza / Egyptian Customs",
      referenceNote: "Official circular #2026-12",
      createdAt: "2026-12-01T08:00:00Z",
    },
    {
      _id: "fx-eur-2026-12",
      currency: "EUR",
      rateToEgp: 54.25,
      effectiveDate: "2026-12-01",
      source: "Nafeza / Egyptian Customs",
      referenceNote: "Official circular #2026-12",
      createdAt: "2026-12-01T08:00:00Z",
    },
    {
      _id: "fx-usd-2026-11",
      currency: "USD",
      rateToEgp: 49.5,
      effectiveDate: "2026-11-01",
      source: "Egyptian Customs Authority",
      referenceNote: "Official circular #2026-11",
      createdAt: "2026-11-01T08:00:00Z",
    },
  ]

  const entries: AccountingLedgerEntry[] = [
    {
      _id: "ent-sup-1",
      accountId: "acc-supplier-01",
      category: "suppliers",
      entryDate: "2026-12-05",
      monthKey: "2026-12",
      entryKind: "receivable",
      direction: "due_to_us",
      amount: 25000,
      currency: "EGP",
      reference: "NL-26-01",
      description: "Port handling shared settlement",
      runningBalance: 0,
    },
    {
      _id: "ent-sup-2",
      accountId: "acc-supplier-01",
      category: "suppliers",
      entryDate: "2026-12-12",
      monthKey: "2026-12",
      entryKind: "payable",
      direction: "due_by_us",
      amount: 9000,
      currency: "EGP",
      reference: "NL-26-02",
      description: "Container drayage invoice",
      runningBalance: 0,
    },
    {
      _id: "ent-sup-3",
      accountId: "acc-supplier-01",
      category: "suppliers",
      entryDate: "2026-12-19",
      monthKey: "2026-12",
      entryKind: "receipt",
      direction: "due_by_us",
      amount: 6000,
      currency: "EGP",
      reference: "RC-26-19",
      description: "Bank transfer collection",
      runningBalance: 0,
    },
    {
      _id: "ent-sup-usd-1",
      accountId: "acc-supplier-01",
      category: "suppliers",
      entryDate: "2026-12-14",
      monthKey: "2026-12",
      entryKind: "receivable",
      direction: "due_to_us",
      amount: 2500,
      currency: "USD",
      reference: "NL-USD-01",
      description: "Ocean freight rebate settlement",
      runningBalance: 0,
    },
    {
      _id: "ent-car-1",
      accountId: "acc-carrier-01",
      category: "carriers",
      entryDate: "2026-12-08",
      monthKey: "2026-12",
      entryKind: "carrier_invoice",
      direction: "due_by_us",
      amount: 1850.5,
      currency: "USD",
      reference: "BL-DM-9081",
      shipmentId: "SHP-2026-412",
      description: "Damietta to Valencia 40HC Ocean Freight",
      runningBalance: 0,
      carrierPdf: {
        fileName: "RouteShipping_BL-DM-9081.pdf",
        mimeType: "application/pdf",
        sizeBytes: 184320,
      },
    },
    {
      _id: "ent-car-2",
      accountId: "acc-carrier-01",
      category: "carriers",
      entryDate: "2026-12-15",
      monthKey: "2026-12",
      entryKind: "payment",
      direction: "due_to_us",
      amount: 1000,
      currency: "USD",
      reference: "WIRE-4410",
      description: "Partial settlement wire transfer",
      runningBalance: 0,
    },
    {
      _id: "ent-brk-1",
      accountId: "acc-broker-01",
      category: "brokers",
      entryDate: "2026-12-06",
      monthKey: "2026-12",
      entryKind: "advance",
      brokerClass: "advance",
      direction: "due_to_us",
      amount: 15000,
      currency: "EGP",
      reference: "ADV-309",
      description: "Customs clearance advance for Form 46",
      runningBalance: 0,
    },
    {
      _id: "ent-brk-2",
      accountId: "acc-broker-01",
      category: "brokers",
      entryDate: "2026-12-11",
      monthKey: "2026-12",
      entryKind: "custom",
      customTypeName: "رسوم فحص سلامة الغذاء",
      brokerClass: "expense",
      direction: "due_by_us",
      amount: 4250.5,
      currency: "EGP",
      reference: "",
      description: "",
      runningBalance: 0,
    },
    {
      _id: "ent-brk-3",
      accountId: "acc-broker-01",
      category: "brokers",
      entryDate: "2026-12-17",
      monthKey: "2026-12",
      entryKind: "expense",
      brokerClass: "expense",
      direction: "due_by_us",
      amount: 10000,
      currency: "EGP",
      originalCurrency: "USD",
      originalAmount: 200,
      reference: "FX-CONV-17",
      description: "Port inspection duty converted at official customs FX",
      runningBalance: 0,
      customsConversion: {
        originalAmount: 200,
        originalCurrency: "USD",
        targetCurrency: "EGP",
        rate: 50,
        convertedAmount: 10000,
        effectiveDate: "2026-12-01",
        source: "Nafeza / Egyptian Customs",
        rateId: "fx-usd-2026-12",
      },
    },
    {
      _id: "ent-cus-1",
      accountId: "acc-customer-01",
      category: "customers",
      entryDate: "2026-12-04",
      monthKey: "2026-12",
      entryKind: "customer_invoice",
      direction: "due_to_us",
      amount: 42000,
      currency: "EGP",
      reference: "INV-2026-108",
      description: "Export customs & inland trucking",
      runningBalance: 0,
    },
    {
      _id: "ent-cus-2",
      accountId: "acc-customer-01",
      category: "customers",
      entryDate: "2026-12-18",
      monthKey: "2026-12",
      entryKind: "receipt",
      direction: "due_by_us",
      amount: 20000,
      currency: "EGP",
      reference: "REC-8821",
      description: "Customer transfer receipt",
      runningBalance: 0,
    },
  ]

  const closes: Record<string, AccountingReconciliationRecord> = {
    "acc-supplier-01:2026-11:EGP": {
      recordedClosingBalance: 1250,
      recordedDirection: "due_to_us",
      difference: 0,
      matched: true,
      closedAt: "2026-12-01T10:15:00Z",
    },
  }

  return { accounts, entries, rates, closes }
}

export function computeIsolatedStatement(
  dataset: IsolatedAccountingDataset,
  accountId: string,
  monthKey: string,
  currency: AccountingCurrency,
  permissions: AccountingPermissions,
): AccountingStatementPayload | null {
  const acc = dataset.accounts.find((a) => a._id === accountId)
  if (!acc) return null

  const computeForCurrency = (cur: AccountingCurrency): {
    summary: AccountingCurrencyLedgerSummary
    rows: AccountingLedgerEntry[]
  } => {
    const allCur = dataset.entries
      .filter((e) => e.accountId === acc._id && e.currency === cur)
      .sort((a, b) => a.entryDate.localeCompare(b.entryDate))
    let openingMinor = Math.round((acc.openingBalances[cur] ?? 0) * 100)
    const inMonth: AccountingLedgerEntry[] = []
    for (const e of allCur) {
      const m = e.monthKey || e.entryDate.slice(0, 7)
      const signed = Math.round(e.amount * 100) * (e.direction === "due_by_us" ? -1 : 1)
      if (m < monthKey) openingMinor += signed
      else if (m === monthKey) inMonth.push(e)
    }
    let runningMinor = openingMinor
    let dueToUs = 0
    let dueByUs = 0
    let paid = 0
    let received = 0
    const rows: AccountingLedgerEntry[] = inMonth.map((e) => {
      const amt = Math.round(e.amount * 100)
      if (e.direction === "due_to_us") {
        dueToUs += amt
        runningMinor += amt
      } else {
        dueByUs += amt
        runningMinor -= amt
      }
      if (e.entryKind === "payment") paid += amt
      if (e.entryKind === "receipt") received += amt
      return { ...e, runningBalance: runningMinor / 100 }
    })
    const closeRec = dataset.closes[`${acc._id}:${monthKey}:${cur}`] ?? null
    return {
      summary: {
        currency: cur,
        openingBalance: openingMinor / 100,
        totalDueToUs: dueToUs / 100,
        totalDueByUs: dueByUs / 100,
        totalPaid: paid / 100,
        totalReceived: received / 100,
        closingBalance: runningMinor / 100,
        monthStatus: closeRec ? "closed" : "open",
        reconciliation: closeRec,
      },
      rows,
    }
  }

  const egp = computeForCurrency("EGP")
  const usd = computeForCurrency("USD")
  const eur = computeForCurrency("EUR")
  const active = currency === "USD" ? usd : currency === "EUR" ? eur : egp

  return {
    monthKey,
    currency,
    account: {
      _id: acc._id,
      category: acc.category,
      name: acc.name,
      nameEn: acc.nameEn,
      code: acc.code,
      defaultCurrency: acc.defaultCurrency,
      isArchived: acc.isArchived,
    },
    summary: active.summary,
    currencyBalances: {
      EGP: egp.summary,
      USD: usd.summary,
      EUR: eur.summary,
    },
    unfilteredEntriesCount: active.rows.length,
    entries: active.rows,
    permissions,
  }
}

export function computeIsolatedOverview(
  dataset: IsolatedAccountingDataset,
  monthKey: string,
  currency: AccountingCurrency,
  permissions: AccountingPermissions,
): AccountingOverviewPayload {
  const visibleAccounts = dataset.accounts.filter((a) => {
    if (a.isArchived) return false
    if (permissions.allowedAccountIds && !permissions.allowedAccountIds.includes(a._id)) return false
    if (permissions.allowedCategories && !permissions.allowedCategories.includes(a.category)) return false
    return true
  })

  let net = 0
  let dueToUs = 0
  let dueByUs = 0
  let collections = 0

  const byCat: Record<AccountingCategory, { count: number; net: number; open: number; closed: number }> = {
    suppliers: { count: 0, net: 0, open: 0, closed: 0 },
    carriers: { count: 0, net: 0, open: 0, closed: 0 },
    brokers: { count: 0, net: 0, open: 0, closed: 0 },
    customers: { count: 0, net: 0, open: 0, closed: 0 },
  }

  for (const acc of visibleAccounts) {
    const stmt = computeIsolatedStatement(dataset, acc._id, monthKey, currency, permissions)
    if (!stmt) continue
    const s = stmt.summary
    net += Math.round(s.closingBalance * 100)
    dueToUs += Math.round(s.totalDueToUs * 100)
    dueByUs += Math.round(s.totalDueByUs * 100)
    collections += Math.round(s.totalReceived * 100)
    byCat[acc.category].count += 1
    byCat[acc.category].net += Math.round(s.closingBalance * 100)
    if (s.monthStatus === "closed") byCat[acc.category].closed += 1
    else byCat[acc.category].open += 1
  }

  const categories = ACCOUNTING_CATEGORIES.filter(
    (c) => !permissions.allowedCategories || permissions.allowedCategories.includes(c.key),
  ).map((c) => ({
    category: c.key,
    labelEn: c.en,
    accountCount: byCat[c.key].count,
    netBalance: byCat[c.key].net / 100,
    currency,
    openMonths: byCat[c.key].open,
    closedMonths: byCat[c.key].closed,
  }))

  return {
    monthKey,
    currency,
    availableCurrencies: ACCOUNTING_CURRENCIES,
    summary: {
      currency,
      netBalance: net / 100,
      totalDueToUs: dueToUs / 100,
      totalDueByUs: dueByUs / 100,
      monthlyCollections: collections / 100,
      totalsScope: permissions.totalsScope,
      visibleAccountCount: visibleAccounts.length,
    },
    categories,
    permissions,
  }
}
