/**
 * MOB-042 — NileLink Team Accounting Workspace (4 Modules · AR RTL / EN LTR · Light / Dark).
 *
 * Covers every MOB-042 & Tasks 121–124 requirement at 390px mobile reference width:
 * 1. Accounting Dashboard (`overview`): Month & single-currency selector (zero cross-currency
 *    summing), Net Balance hero, Due to Us, Due by Us, Monthly Collections, and 4 categories
 *    (Suppliers & mutual accounts, Shipping carriers, Customs brokers, Customers).
 * 2. Accounts Directory (`directory`): Search, period selector, archived toggle, dealing
 *    currency badges, and admin-only Create Account sheet.
 * 3. Account Statement & Add Entry (`statement` + `add_entry`): Separated currency switcher
 *    (EGP/USD/EUR), Opening/Closing, vertical transaction list with DD/MM/YYYY & suppressed
 *    `.00`, Filter & Detail BottomSheets (filter preserved across PDF preview!), category-tailored
 *    Add Entry (Broker optional fields + custom type; Carrier PDF attachment; Customs FX gate).
 * 4. Currency & Customs FX (`rates`), 3-Step Month Close (`close_month`), & English A4 Document
 *    Preview (`preview_pdf`) with official NILELINK LOGISTICS branding, print/download actions,
 *    full-month unfiltered report scope, and multi-page support (120+ entries).
 */

import React, { useCallback, useEffect, useMemo, useState } from "react"
import {
  Linking,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native"
import {
  ErrorStateView,
  LoadingSkeletonState,
} from "../components/states/SharedStates"
import { BottomSheet, StateBanner, StatusBadge } from "../components/ui"
import { AppIcon, type AppIconName } from "../components/ui/AppIcon"
import { AppText } from "../components/ui/AppText"
import { isRtlLocale, type AppLocale } from "../i18n/translations"
import { isStaffRole, type SessionBootstrapSnapshot } from "../navigation/routingCore"
import type { NileLinkMobileApiClient } from "../services/apiClient"
import { NileLinkApiError } from "../services/apiContract"
import {
  ACCOUNTING_CATEGORIES,
  ACCOUNTING_CURRENCIES,
  ACCOUNTING_MONTH_OPTIONS,
  buildEnglishMonthlyReportModel,
  computeCustomsConversionPreview,
  computeIsolatedOverview,
  computeIsolatedStatement,
  computeMonthCloseReconciliation,
  createIsolatedAccountingDataset,
  filterStatementEntries,
  formatAccountingAmount,
  formatAccountingDateDMY,
  getCategoryLabel,
  getEntryKindLabel,
  getMonthLabel,
  getPermissionsForRolePreset,
  validateAccountingEntryDraft,
  type AccountingAccountItem,
  type AccountingCarrierPdfMeta,
  type AccountingCategory,
  type AccountingCurrency,
  type AccountingDirection,
  type AccountingEntryKind,
  type AccountingLedgerEntry,
  type AccountingOverviewPayload,
  type AccountingPermissions,
  type AccountingRecordedDirection,
  type AccountingRolePreset,
  type AccountingStatementPayload,
  type CustomsExchangeRate,
  type EntryDraftInput,
  type IsolatedAccountingDataset,
  type StatementFilterState,
} from "../staff/teamAccountingCore"
import {
  buildStableDraftRequestKey,
  majorToMinor,
  type UnifiedAccountingStatementPayload,
} from "../staff/ledgerAdapterCore"
import {
  getPalette,
  LAYOUT,
  RADIUS,
  type ResolvedTheme,
  type ThemeMode,
} from "../theme/tokens"

export type AccountingSubView =
  | "overview"
  | "directory"
  | "statement"
  | "add_entry"
  | "rates"
  | "close_month"
  | "preview_pdf"

export interface TeamAccountingScreenProps {
  apiClient: NileLinkMobileApiClient
  session: SessionBootstrapSnapshot
  initialView?: AccountingSubView
  initialCategory?: AccountingCategory
  initialAccountId?: string
  initialMultiPagePreview?: boolean
  previewRolePreset?: AccountingRolePreset
  onChangePreviewRolePreset?: (preset: AccountingRolePreset) => void
  locale: AppLocale
  themeMode: ThemeMode
  resolvedTheme: ResolvedTheme
  onChangeLocale: (locale: AppLocale) => void
  onChangeThemeMode: (mode: ThemeMode) => void
  onBackToTeam: () => void
  onSessionExpired?: () => void
  onUnauthorizedAccess?: () => void
}

function iconForCategory(category: AccountingCategory): AppIconName {
  switch (category) {
    case "suppliers":
      return "company"
    case "carriers":
      return "ship"
    case "brokers":
      return "shield-check"
    case "customers":
      return "users"
  }
}

function defaultEntryKindForCategory(category: AccountingCategory): AccountingEntryKind {
  if (category === "brokers") return "expense"
  if (category === "carriers") return "carrier_invoice"
  if (category === "customers") return "customer_invoice"
  return "receivable"
}

function defaultDirectionForKind(
  category: AccountingCategory,
  kind: AccountingEntryKind,
  brokerClass: "expense" | "advance" | null,
): AccountingDirection {
  if (kind === "receivable" || kind === "customer_invoice" || kind === "advance" || kind === "payment") {
    return "due_to_us"
  }
  if (kind === "custom" && category === "brokers" && brokerClass === "advance") {
    return "due_to_us"
  }
  return "due_by_us"
}

const SAMPLE_CARRIER_PDF_BASE64 =
  "JVBERi0xLjQKMSAwIG9iago8PCAvVHlwZSAvQ2F0YWxvZyA+PgplbmRvYmoKdHJhaWxlcgo8PCAvUm9vdCAxIDAgUiA+PgolJUVPRg=="

export function TeamAccountingScreen({
  apiClient,
  session,
  initialView = "overview",
  initialCategory = "suppliers",
  initialAccountId,
  initialMultiPagePreview = false,
  previewRolePreset = "super_admin",
  onChangePreviewRolePreset,
  locale,
  resolvedTheme,
  onChangeLocale,
  onChangeThemeMode,
  onBackToTeam,
  onSessionExpired,
  onUnauthorizedAccess,
}: TeamAccountingScreenProps) {
  const palette = getPalette(resolvedTheme)
  const heroBg = resolvedTheme === "dark" ? "#1e1c1a" : "#161616"
  const heroText = "#f2eee6"
  const heroMuted = "#b8b0a4"
  const rtl = isRtlLocale(locale)
  const ar = locale === "ar"
  const rowDirection = rtl ? "row-reverse" : "row"
  const textAlign = rtl ? "right" : "left"
  const isWebPreview = Platform.OS === "web"

  // Navigation & persistent context state
  const [view, setView] = useState<AccountingSubView>(initialView)
  const [previewReturnView, setPreviewReturnView] = useState<AccountingSubView>("statement")
  const [selectedMonth, setSelectedMonth] = useState<string>("2026-12")
  const [overviewCurrency, setOverviewCurrency] = useState<AccountingCurrency>("EGP")
  const [selectedCategory, setSelectedCategory] = useState<AccountingCategory>(initialCategory)
  const [selectedAccountId, setSelectedAccountId] = useState<string>(
    initialAccountId ||
      (initialCategory === "carriers"
        ? "acc-carrier-01"
        : initialCategory === "brokers"
          ? "acc-broker-01"
          : initialCategory === "customers"
            ? "acc-customer-01"
            : "acc-supplier-01"),
  )
  const [statementCurrency, setStatementCurrency] = useState<AccountingCurrency>(
    initialCategory === "carriers" ? "USD" : "EGP",
  )

  // Preserved filters across opening & closing PDF preview (MOB-042 AC #4!)
  const [directoryQuery, setDirectoryQuery] = useState<string>("")
  const [includeArchived, setIncludeArchived] = useState<boolean>(false)
  const [statementFilters, setStatementFilters] = useState<StatementFilterState>({
    type: "all",
    direction: "all",
    query: "",
  })

  // Isolated web preview dataset (never touches production D1!)
  const [previewDataset, setPreviewDataset] = useState<IsolatedAccountingDataset>(() =>
    createIsolatedAccountingDataset(),
  )
  const [multiPageDemo, setMultiPageDemo] = useState<boolean>(initialMultiPagePreview)

  // Live API state (native iOS/Android)
  const [liveOverview, setLiveOverview] = useState<AccountingOverviewPayload | null>(null)
  const [liveAccounts, setLiveAccounts] = useState<AccountingAccountItem[]>([])
  const [liveStatement, setLiveStatement] = useState<AccountingStatementPayload | null>(null)
  const [liveRates, setLiveRates] = useState<CustomsExchangeRate[]>([])
  const [loading, setLoading] = useState<boolean>(!isWebPreview)
  const [refreshing, setRefreshing] = useState<boolean>(false)
  const [errorState, setErrorState] = useState<"none" | "forbidden" | "network">("none")
  const [banner, setBanner] = useState<{ tone: "positive" | "warning" | "danger" | "info"; text: string } | null>(null)

  // BottomSheet states
  const [filterSheetVisible, setFilterSheetVisible] = useState<boolean>(false)
  const [detailEntry, setDetailEntry] = useState<AccountingLedgerEntry | null>(null)
  const [createAccountVisible, setCreateAccountVisible] = useState<boolean>(false)
  const [carrierPreviewMeta, setCarrierPreviewMeta] = useState<AccountingCarrierPdfMeta | null>(null)

  // Create Account Form (Admin only)
  const [newAccName, setNewAccName] = useState<string>("")
  const [newAccNameEn, setNewAccNameEn] = useState<string>("")
  const [newAccCurrency, setNewAccCurrency] = useState<AccountingCurrency>("EGP")
  const [newAccOpeningText, setNewAccOpeningText] = useState<string>("0")
  const [newAccBusy, setNewAccBusy] = useState<boolean>(false)
  const [newAccError, setNewAccError] = useState<string | null>(null)

  // Add Entry Form (preserved on failure per MOB-042!)
  const [entryDraft, setEntryDraft] = useState<EntryDraftInput>(() => ({
    category: initialCategory,
    entryKind: defaultEntryKindForCategory(initialCategory),
    customTypeName: "",
    brokerClass: initialCategory === "brokers" ? "expense" : null,
    direction: defaultDirectionForKind(
      initialCategory,
      defaultEntryKindForCategory(initialCategory),
      initialCategory === "brokers" ? "expense" : null,
    ),
    amountText: "",
    currency: initialCategory === "carriers" ? "USD" : "EGP",
    entryDate: "2026-12-20",
    reference: "",
    shipmentId: "",
    driveDocumentId: "",
    description: "",
    applyCustomsConversion: false,
    carrierPdf: null,
  }))
  const [entrySubmitting, setEntrySubmitting] = useState<boolean>(false)
  const [entrySubmitError, setEntrySubmitError] = useState<string | null>(null)
  const [entryDraftNonce, setEntryDraftNonce] = useState<string>(() =>
    Math.random().toString(36).slice(2, 10),
  )

  // Add Exchange Rate Form (Admin only)
  const [rateCurrency, setRateCurrency] = useState<"USD" | "EUR">("USD")
  const [rateValueText, setRateValueText] = useState<string>("")
  const [rateEffectiveDate, setRateEffectiveDate] = useState<string>("2026-12-20")
  const [rateSource, setRateSource] = useState<string>("Nafeza / Egyptian Customs")
  const [rateBusy, setRateBusy] = useState<boolean>(false)
  const [rateError, setRateError] = useState<string | null>(null)

  // 3-Step Month Close State
  const [closeStep, setCloseStep] = useState<1 | 2 | 3>(1)
  const [closeRecordedText, setCloseRecordedText] = useState<string>("")
  const [closeDirection, setCloseDirection] = useState<AccountingRecordedDirection>("due_to_us")
  const [closeZeroConfirmed, setCloseZeroConfirmed] = useState<boolean>(false)
  const [closeNotes, setCloseNotes] = useState<string>("")
  const [closeBusy, setCloseBusy] = useState<boolean>(false)
  const [closeError, setCloseError] = useState<string | null>(null)

  // Sync initial view props when web preview query changes
  useEffect(() => {
    setView(initialView)
    setSelectedCategory(initialCategory)
    setMultiPageDemo(initialMultiPagePreview)
    if (initialAccountId) {
      setSelectedAccountId(initialAccountId)
    } else {
      setSelectedAccountId(
        initialCategory === "carriers"
          ? "acc-carrier-01"
          : initialCategory === "brokers"
            ? "acc-broker-01"
            : initialCategory === "customers"
              ? "acc-customer-01"
              : "acc-supplier-01",
      )
    }
    setStatementCurrency(initialCategory === "carriers" ? "USD" : "EGP")
  }, [initialAccountId, initialCategory, initialMultiPagePreview, initialView])

  const previewPermissions = useMemo(
    () => getPermissionsForRolePreset(previewRolePreset),
    [previewRolePreset],
  )

  // Effective derived data (isolated web preview OR live D1 backend)
  const overviewData: AccountingOverviewPayload | null = useMemo(() => {
    if (isWebPreview) {
      if (!previewPermissions.canViewAccounting) return null
      return computeIsolatedOverview(previewDataset, selectedMonth, overviewCurrency, previewPermissions)
    }
    return liveOverview
  }, [isWebPreview, liveOverview, overviewCurrency, previewDataset, previewPermissions, selectedMonth])

  const directoryAccounts: AccountingAccountItem[] = useMemo(() => {
    if (isWebPreview) {
      if (!previewPermissions.canViewAccounting) return []
      const q = directoryQuery.trim().toLowerCase()
      return previewDataset.accounts
        .filter((a) => a.category === selectedCategory)
        .filter((a) => (includeArchived ? true : !a.isArchived))
        .filter((a) => !previewPermissions.allowedAccountIds || previewPermissions.allowedAccountIds.includes(a._id))
        .filter((a) => !previewPermissions.allowedCategories || previewPermissions.allowedCategories.includes(a.category))
        .filter((a) => !q || `${a.name} ${a.nameEn} ${a.code}`.toLowerCase().includes(q))
        .map((a) => {
          const egp = computeIsolatedStatement(previewDataset, a._id, selectedMonth, "EGP", previewPermissions)
          const usd = computeIsolatedStatement(previewDataset, a._id, selectedMonth, "USD", previewPermissions)
          const eur = computeIsolatedStatement(previewDataset, a._id, selectedMonth, "EUR", previewPermissions)
          const balancesByCurrency: Record<AccountingCurrency, number> = {
            EGP: egp?.summary.closingBalance ?? 0,
            USD: usd?.summary.closingBalance ?? 0,
            EUR: eur?.summary.closingBalance ?? 0,
          }
          const statusesByCurrency: Record<AccountingCurrency, "open" | "closed"> = {
            EGP: egp?.summary.monthStatus ?? "open",
            USD: usd?.summary.monthStatus ?? "open",
            EUR: eur?.summary.monthStatus ?? "open",
          }
          return {
            _id: a._id,
            category: a.category,
            name: a.name,
            nameEn: a.nameEn,
            code: a.code,
            defaultCurrency: a.defaultCurrency,
            isArchived: a.isArchived,
            primaryBalance: balancesByCurrency[a.defaultCurrency],
            monthStatus: statusesByCurrency[a.defaultCurrency],
            balancesByCurrency,
            statusesByCurrency,
          }
        })
    }
    return liveAccounts
  }, [
    directoryQuery,
    includeArchived,
    isWebPreview,
    liveAccounts,
    previewDataset,
    previewPermissions,
    selectedCategory,
    selectedMonth,
  ])

  const statementData: AccountingStatementPayload | null = useMemo(() => {
    if (isWebPreview) {
      if (!previewPermissions.canViewAccounting) return null
      const allowed =
        (!previewPermissions.allowedAccountIds || previewPermissions.allowedAccountIds.includes(selectedAccountId)) &&
        (!previewPermissions.allowedCategories ||
          previewPermissions.allowedCategories.includes(
            previewDataset.accounts.find((a) => a._id === selectedAccountId)?.category ?? selectedCategory,
          ))
      if (!allowed) return null
      const base = computeIsolatedStatement(
        previewDataset,
        selectedAccountId,
        selectedMonth,
        statementCurrency,
        previewPermissions,
      )
      if (!base) return null
      return {
        ...base,
        entries: filterStatementEntries(base.entries, statementFilters),
      }
    }
    return liveStatement
  }, [
    isWebPreview,
    liveStatement,
    previewDataset,
    previewPermissions,
    selectedAccountId,
    selectedCategory,
    selectedMonth,
    statementCurrency,
    statementFilters,
  ])

  const fullMonthStatementEntries: AccountingLedgerEntry[] = useMemo(() => {
    if (isWebPreview) {
      const base = computeIsolatedStatement(
        previewDataset,
        selectedAccountId,
        selectedMonth,
        statementCurrency,
        previewPermissions,
      )
      const baseEntries = base?.entries ?? []
      if (!multiPageDemo) return baseEntries
      // 120-row multi-page pagination stress preview (Task 124 AC #2!)
      const synthetic: AccountingLedgerEntry[] = []
      let run = base?.summary.openingBalance ?? 1250
      for (let i = 1; i <= 120; i++) {
        const day = String(((i - 1) % 28) + 1).padStart(2, "0")
        const isIn = i % 3 !== 0
        const amt = isIn ? 1500 + (i % 5) * 100 : 600 + (i % 4) * 50.5
        run = Math.round((run + (isIn ? amt : -amt)) * 100) / 100
        synthetic.push({
          _id: `mp-${i}`,
          accountId: selectedAccountId,
          category: base?.account.category ?? selectedCategory,
          entryDate: `${selectedMonth}-${day}`,
          monthKey: selectedMonth,
          entryKind: isIn ? "receivable" : "payable",
          direction: isIn ? "due_to_us" : "due_by_us",
          amount: amt,
          currency: statementCurrency,
          reference: `NL-${selectedMonth.slice(2).replace("-", "")}-${String(i).padStart(3, "0")}`,
          description: isIn
            ? `Container handling batch #${i}`
            : `Terminal port settlement #${i}`,
          runningBalance: run,
        })
      }
      return synthetic
    }
    return liveStatement?.entries ?? []
  }, [
    isWebPreview,
    liveStatement?.entries,
    multiPageDemo,
    previewDataset,
    previewPermissions,
    selectedAccountId,
    selectedCategory,
    selectedMonth,
    statementCurrency,
  ])

  const ratesList: CustomsExchangeRate[] = isWebPreview ? previewDataset.rates : liveRates

  const activePermissions: AccountingPermissions = useMemo(() => {
    if (isWebPreview) return previewPermissions
    return (
      statementData?.permissions ??
      overviewData?.permissions ?? {
        canViewAccounting: isStaffRole(session.role),
        canCreateAccount: session.role === "super_admin",
        canAddEntry: false,
        canCloseMonth: false,
        canExportPdf: false,
        canManageExchangeRates: false,
        readOnly: true,
        totalsScope: "scoped",
        allowedCategories: null,
        allowedAccountIds: null,
      }
    )
  }, [isWebPreview, overviewData?.permissions, previewPermissions, session.role, statementData?.permissions])

  const isForbidden = useMemo(() => {
    if (isWebPreview) return !previewPermissions.canViewAccounting
    return errorState === "forbidden" || !isStaffRole(session.role)
  }, [errorState, isWebPreview, previewPermissions.canViewAccounting, session.role])

  // Native D1 API sync
  const loadLiveAccounting = useCallback(
    async (opts: { isRefresh?: boolean } = {}) => {
      if (isWebPreview) return
      if (!isStaffRole(session.role)) {
        setErrorState("forbidden")
        setLoading(false)
        return
      }
      if (opts.isRefresh) setRefreshing(true)
      else setLoading(true)
      setErrorState("none")
      try {
        if (view === "overview") {
          const res = await apiClient.getAdminAccountingOverview({
            month: selectedMonth,
            currency: overviewCurrency,
          })
          setLiveOverview(res as unknown as AccountingOverviewPayload)
        } else if (view === "directory") {
          const res = await apiClient.listAdminAccountingAccounts({
            category: selectedCategory,
            month: selectedMonth,
            q: directoryQuery || undefined,
            includeArchived,
          })
          setLiveAccounts(
            Array.isArray(res.accounts) ? (res.accounts as AccountingAccountItem[]) : [],
          )
        } else if (view === "statement" || view === "add_entry" || view === "close_month" || view === "preview_pdf") {
          const [stmtRes, ratesRes] = await Promise.all([
            apiClient.getAdminAccountingStatement(selectedAccountId, {
              month: selectedMonth,
              currency: statementCurrency,
              type: view === "statement" ? statementFilters.type : "all",
              direction: view === "statement" ? statementFilters.direction : "all",
              q: view === "statement" ? statementFilters.query : undefined,
            }),
            apiClient.getAdminAccountingExchangeRates(),
          ])
          setLiveStatement(stmtRes as unknown as AccountingStatementPayload)
          setLiveRates(Array.isArray(ratesRes.rates) ? (ratesRes.rates as CustomsExchangeRate[]) : [])
        } else if (view === "rates") {
          const ratesRes = await apiClient.getAdminAccountingExchangeRates()
          setLiveRates(Array.isArray(ratesRes.rates) ? (ratesRes.rates as CustomsExchangeRate[]) : [])
        }
      } catch (err) {
        if (err instanceof NileLinkApiError) {
          if (err.httpStatus === 401 || err.code === "session_expired") {
            onSessionExpired?.()
            return
          }
          if (err.httpStatus === 403 || err.code === "forbidden") {
            setErrorState("forbidden")
            onUnauthorizedAccess?.()
            return
          }
        }
        setErrorState("network")
      } finally {
        setLoading(false)
        setRefreshing(false)
      }
    },
    [
      apiClient,
      directoryQuery,
      includeArchived,
      isWebPreview,
      onSessionExpired,
      onUnauthorizedAccess,
      overviewCurrency,
      selectedAccountId,
      selectedCategory,
      selectedMonth,
      session.role,
      statementCurrency,
      statementFilters.direction,
      statementFilters.query,
      statementFilters.type,
      view,
    ],
  )

  // MOB-060: Clear live ledger state whenever active session/role switches so Account B never sees Account A's data.
  useEffect(() => {
    if (!isWebPreview) {
      setLiveOverview(null)
      setLiveAccounts([])
      setLiveStatement(null)
      setLiveRates([])
      setBanner(null)
    }
  }, [isWebPreview, session.role, session.status, session.userName])

  useEffect(() => {
    if (!isWebPreview) {
      void loadLiveAccounting()
    }
  }, [isWebPreview, loadLiveAccounting])

  // Helpers to open sub-screens
  const openCategoryDirectory = (cat: AccountingCategory) => {
    setSelectedCategory(cat)
    setDirectoryQuery("")
    setBanner(null)
    setView("directory")
  }

  const openAccountStatement = (acc: AccountingAccountItem) => {
    setSelectedAccountId(acc._id)
    setSelectedCategory(acc.category)
    setStatementCurrency(acc.defaultCurrency)
    setStatementFilters({ type: "all", direction: "all", query: "" })
    setBanner(null)
    setView("statement")
  }

  const openAddEntryScreen = () => {
    const cat = statementData?.account.category ?? selectedCategory
    const defKind = defaultEntryKindForCategory(cat)
    const brokerClass = cat === "brokers" ? "expense" : null
    setEntryDraft({
      category: cat,
      entryKind: defKind,
      customTypeName: "",
      brokerClass,
      direction: defaultDirectionForKind(cat, defKind, brokerClass),
      amountText: "",
      currency: statementData?.account.defaultCurrency ?? statementCurrency,
      entryDate: `${selectedMonth}-20`,
      reference: "",
      shipmentId: "",
      driveDocumentId: "",
      description: "",
      applyCustomsConversion: false,
      carrierPdf: null,
    })
    setEntryDraftNonce(Math.random().toString(36).slice(2, 10))
    setEntrySubmitError(null)
    setView("add_entry")
  }

  const openMonthCloseFlow = () => {
    const closing = statementData?.summary.closingBalance ?? 0
    setCloseStep(1)
    setCloseRecordedText(closing === 0 ? "0" : String(Math.abs(closing)))
    setCloseDirection(closing === 0 ? "zero" : closing > 0 ? "due_to_us" : "due_by_us")
    setCloseZeroConfirmed(false)
    setCloseNotes("")
    setCloseError(null)
    setView("close_month")
  }

  const openReportPreview = (fromView: AccountingSubView) => {
    setCarrierPreviewMeta(null)
    setPreviewReturnView(fromView)
    setView("preview_pdf")
  }

  // Live Entry validation + FX preview
  const targetLedgerCurrencyForDraft: AccountingCurrency =
    entryDraft.applyCustomsConversion && entryDraft.currency !== "EGP"
      ? "EGP"
      : entryDraft.currency
  const monthClosedForDraftTarget =
    statementData?.currencyBalances[targetLedgerCurrencyForDraft]?.monthStatus === "closed"

  const entryValidation = useMemo(
    () => validateAccountingEntryDraft(entryDraft, ratesList, Boolean(monthClosedForDraftTarget)),
    [entryDraft, monthClosedForDraftTarget, ratesList],
  )

  const customsPreviewState = useMemo(() => {
    if (!entryDraft.applyCustomsConversion || entryDraft.currency === "EGP") return null
    const amt = Number(entryDraft.amountText.replace(/,/g, "").trim())
    const validAmt = Number.isFinite(amt) && amt > 0 ? amt : 1
    return computeCustomsConversionPreview(validAmt, entryDraft.currency, entryDraft.entryDate, ratesList)
  }, [entryDraft.amountText, entryDraft.applyCustomsConversion, entryDraft.currency, entryDraft.entryDate, ratesList])

  // Month Close reconciliation calculation
  const closeReconciliation = useMemo(
    () =>
      computeMonthCloseReconciliation({
        computedClosingBalance: statementData?.summary.closingBalance ?? 0,
        enteredAmountText: closeRecordedText,
        enteredDirection: closeDirection,
        zeroConfirmed: closeZeroConfirmed,
      }),
    [closeDirection, closeRecordedText, closeZeroConfirmed, statementData?.summary.closingBalance],
  )

  // English Report Model (ALWAYS full month, NEVER filtered by statement filters!)
  const englishReportModel = useMemo(() => {
    if (!statementData) return null
    const summaryForReport =
      closeStep >= 2 && view === "preview_pdf" && previewReturnView === "close_month" && !statementData.summary.reconciliation
        ? {
            ...statementData.summary,
            reconciliation: {
              recordedClosingBalance: closeReconciliation.signedEnteredBalance,
              recordedDirection: closeDirection,
              difference: closeReconciliation.difference,
              matched: closeReconciliation.matched,
              closedAt: null,
            },
          }
        : statementData.summary
    return buildEnglishMonthlyReportModel({
      reportType: previewReturnView === "close_month" ? "monthly_account_report" : "account_statement",
      monthKey: selectedMonth,
      currency: statementCurrency,
      account: statementData.account,
      summary: summaryForReport,
      allCurrencyBalances: statementData.currencyBalances,
      fullMonthEntries: fullMonthStatementEntries,
    })
  }, [
    closeDirection,
    closeReconciliation.difference,
    closeReconciliation.matched,
    closeReconciliation.signedEnteredBalance,
    closeStep,
    fullMonthStatementEntries,
    previewReturnView,
    selectedMonth,
    statementCurrency,
    statementData,
    view,
  ])

  // Submit Handlers
  const handleCreateAccount = async () => {
    setNewAccError(null)
    if (!activePermissions.canCreateAccount) {
      setNewAccError(ar ? "إنشاء الحسابات متاح للمسؤول فقط." : "Only administrators can create accounts.")
      return
    }
    if (newAccName.trim().length < 2) {
      setNewAccError(ar ? "أدخل اسم الحساب (حرفان على الأقل)." : "Enter an account name (at least 2 characters).")
      return
    }
    const opening = Number(newAccOpeningText.replace(/,/g, "").trim() || "0")
    if (!Number.isFinite(opening)) {
      setNewAccError(ar ? "الرصيد الافتتاحي غير صالح." : "Invalid opening balance.")
      return
    }
    setNewAccBusy(true)
    try {
      if (isWebPreview) {
        const createdId = `acc-${selectedCategory}-${Date.now().toString().slice(-4)}`
        setPreviewDataset((prev) => ({
          ...prev,
          accounts: [
            ...prev.accounts,
            {
              _id: createdId,
              category: selectedCategory,
              name: newAccName.trim(),
              nameEn: newAccNameEn.trim() || newAccName.trim(),
              code: `NEW-${Date.now().toString().slice(-3)}`,
              defaultCurrency: newAccCurrency,
              isArchived: false,
              openingBalances: {
                EGP: newAccCurrency === "EGP" ? opening : 0,
                USD: newAccCurrency === "USD" ? opening : 0,
                EUR: newAccCurrency === "EUR" ? opening : 0,
              },
            },
          ],
        }))
      } else {
        await apiClient.createAdminAccountingAccount({
          category: selectedCategory,
          name: newAccName.trim(),
          nameEn: newAccNameEn.trim() || newAccName.trim(),
          defaultCurrency: newAccCurrency,
          monthKey: selectedMonth,
          openingBalances: { [newAccCurrency]: opening },
        })
        await loadLiveAccounting({ isRefresh: true })
      }
      setCreateAccountVisible(false)
      setNewAccName("")
      setNewAccNameEn("")
      setNewAccOpeningText("0")
      setBanner({
        tone: "positive",
        text: ar
          ? `تم إنشاء الحساب بعملة التعامل ${newAccCurrency}.`
          : `Account created with dealing currency ${newAccCurrency}.`,
      })
    } catch (err) {
      setNewAccError(
        err instanceof NileLinkApiError
          ? err.serverMessage || err.message
          : ar
            ? "تعذر إنشاء الحساب حاليًا."
            : "Failed to create account.",
      )
    } finally {
      setNewAccBusy(false)
    }
  }

  const handleSubmitEntry = async () => {
    if (entrySubmitting) return
    setEntrySubmitError(null)
    if (!activePermissions.canAddEntry) {
      setEntrySubmitError(ar ? "حسابك للعرض فقط ولا يملك صلاحية الإضافة." : "Your account is read-only and cannot post entries.")
      return
    }
    if (!entryValidation.valid || entryValidation.parsedAmount === null) {
      setEntrySubmitError(ar ? entryValidation.errorAr : entryValidation.errorEn)
      return
    }
    setEntrySubmitting(true)
    // MOB-060: Stable per-draft requestKey survives retries on network drop without duplicating postings!
    const requestKey = buildStableDraftRequestKey({
      accountId: selectedAccountId,
      entryKind: entryDraft.entryKind,
      amountMinor: majorToMinor(entryValidation.parsedAmount),
      postingDate: entryDraft.entryDate,
      draftNonce: entryDraftNonce,
    })
    try {
      if (isWebPreview) {
        const finalCurrency: AccountingCurrency = entryValidation.conversion ? "EGP" : entryDraft.currency
        const finalAmount = entryValidation.conversion
          ? entryValidation.conversion.convertedAmount
          : entryValidation.parsedAmount
        const newEntry: AccountingLedgerEntry = {
          _id: `ent-prev-${Date.now()}`,
          accountId: selectedAccountId,
          category: entryDraft.category,
          entryDate: entryDraft.entryDate,
          monthKey: entryDraft.entryDate.slice(0, 7),
          entryKind: entryDraft.entryKind,
          customTypeName: entryDraft.entryKind === "custom" ? entryDraft.customTypeName.trim() : null,
          brokerClass: entryDraft.category === "brokers" ? entryDraft.brokerClass : null,
          direction: entryDraft.direction,
          amount: finalAmount,
          currency: finalCurrency,
          originalCurrency: entryDraft.currency,
          originalAmount: entryValidation.parsedAmount,
          reference: entryDraft.reference.trim(),
          shipmentId: entryDraft.shipmentId.trim(),
          driveDocumentId: entryDraft.driveDocumentId.trim(),
          description: entryDraft.description.trim(),
          runningBalance: 0,
          customsConversion: entryValidation.conversion,
          carrierPdf: entryDraft.carrierPdf,
        }
        setPreviewDataset((prev) => ({
          ...prev,
          entries: [...prev.entries, newEntry],
        }))
        setStatementCurrency(finalCurrency)
        setSelectedMonth(newEntry.monthKey)
      } else {
        await apiClient.createAdminAccountingEntry(
          selectedAccountId,
          {
            requestKey,
            category: entryDraft.category,
            accountCurrency: statementData?.account.defaultCurrency ?? statementCurrency,
            entryKind: entryDraft.entryKind,
            customTypeName: entryDraft.entryKind === "custom" ? entryDraft.customTypeName.trim() : undefined,
            brokerClass: entryDraft.category === "brokers" ? entryDraft.brokerClass : undefined,
            direction: entryDraft.direction,
            amount: entryValidation.parsedAmount,
            currency: entryDraft.currency,
            entryDate: entryDraft.entryDate,
            reference: entryDraft.reference.trim() || undefined,
            shipmentId: entryDraft.shipmentId.trim() || undefined,
            driveDocumentId: entryDraft.driveDocumentId.trim() || undefined,
            description: entryDraft.description.trim() || undefined,
            applyCustomsConversion: entryDraft.applyCustomsConversion,
            customsRateId: entryValidation.conversion?.rateId ?? undefined,
            carrierPdf: entryDraft.carrierPdf
              ? {
                  fileName: entryDraft.carrierPdf.fileName,
                  mimeType: "application/pdf",
                  base64Content: entryDraft.carrierPdf.base64Content || SAMPLE_CARRIER_PDF_BASE64,
                }
              : undefined,
          },
          requestKey,
        )
        setStatementCurrency(targetLedgerCurrencyForDraft)
      }
      setEntryDraftNonce(Math.random().toString(36).slice(2, 10))
      setBanner({
        tone: "positive",
        text: entryValidation.conversion
          ? ar
            ? `تم اعتماد الحركة وتحويل ${formatAccountingAmount(entryValidation.conversion.originalAmount, entryValidation.conversion.originalCurrency)} إلى ${formatAccountingAmount(entryValidation.conversion.convertedAmount, "EGP")} بسعر الصرف الجمركي.`
            : `Posted and converted ${formatAccountingAmount(entryValidation.conversion.originalAmount, entryValidation.conversion.originalCurrency)} to ${formatAccountingAmount(entryValidation.conversion.convertedAmount, "EGP")} at official customs FX.`
          : ar
            ? "تم تسجيل الحركة وتحديث كشف الحساب بنجاح."
            : "Transaction posted and statement updated.",
      })
      setView("statement")
    } catch (err) {
      // Preserve complete form state on failure (MOB-042 requirement!)
      if (err instanceof NileLinkApiError) {
        if (err.httpStatus === 401 || err.code === "session_expired") {
          onSessionExpired?.()
          return
        }
        setEntrySubmitError(err.serverMessage || err.message)
      } else {
        setEntrySubmitError(ar ? "تعذر حفظ الحركة. تم الاحتفاظ ببيانات النموذج للمحاولة مجددًا." : "Could not save entry. Form data preserved.")
      }
    } finally {
      setEntrySubmitting(false)
    }
  }

  const handleAddExchangeRate = async () => {
    setRateError(null)
    if (!activePermissions.canManageExchangeRates) {
      setRateError(ar ? "تعديل أسعار الصرف الجمركي متاح للمسؤول فقط." : "Only administrators may record customs FX rates.")
      return
    }
    const parsedRate = Number(rateValueText.replace(/,/g, "").trim())
    if (!Number.isFinite(parsedRate) || parsedRate <= 0) {
      setRateError(ar ? "أدخل سعر صرف جمركي صحيح أكبر من صفر." : "Enter a valid positive exchange rate.")
      return
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(rateEffectiveDate.trim())) {
      setRateError(ar ? "أدخل تاريخ سريان بصيغة YYYY-MM-DD." : "Enter effective date as YYYY-MM-DD.")
      return
    }
    if (rateSource.trim().length < 2) {
      setRateError(ar ? "اذكر المصدر الرسمي للسعر (مثل نافذة أو مصلحة الجمارك)." : "Specify the official source (e.g. Nafeza / Egyptian Customs).")
      return
    }
    setRateBusy(true)
    try {
      if (isWebPreview) {
        const next: CustomsExchangeRate = {
          _id: `fx-${rateCurrency}-${Date.now()}`,
          currency: rateCurrency,
          rateToEgp: Math.round(parsedRate * 10000) / 10000,
          effectiveDate: rateEffectiveDate.trim(),
          source: rateSource.trim(),
          createdAt: new Date().toISOString(),
        }
        setPreviewDataset((prev) => ({
          ...prev,
          rates: [next, ...prev.rates],
        }))
      } else {
        await apiClient.createAdminAccountingExchangeRate({
          currency: rateCurrency,
          rateToEgp: parsedRate,
          effectiveDate: rateEffectiveDate.trim(),
          source: rateSource.trim(),
        })
        await loadLiveAccounting({ isRefresh: true })
      }
      setRateValueText("")
      setBanner({
        tone: "positive",
        text: ar
          ? `تم تسجيل سعر الصرف الجمركي (${parsedRate} EGP / 1 ${rateCurrency}) مع الحفاظ على أسعار الحركات السابقة دون تغيير.`
          : `Recorded official rate (${parsedRate} EGP / 1 ${rateCurrency}). Historical posted entries remain locked.`,
      })
    } catch (err) {
      setRateError(
        err instanceof NileLinkApiError
          ? err.serverMessage || err.message
          : ar
            ? "تعذر حفظ سعر الصرف."
            : "Failed to save exchange rate.",
      )
    } finally {
      setRateBusy(false)
    }
  }

  const handleConfirmCloseMonth = async () => {
    setCloseError(null)
    if (!activePermissions.canCloseMonth) {
      setCloseError(ar ? "لا تملك صلاحية إقفال الشهر." : "You do not have permission to close months.")
      return
    }
    if (!closeReconciliation.valid) {
      setCloseError(ar ? closeReconciliation.errorAr : closeReconciliation.errorEn)
      return
    }
    setCloseBusy(true)
    try {
      if (isWebPreview) {
        const key = `${selectedAccountId}:${selectedMonth}:${statementCurrency}`
        setPreviewDataset((prev) => ({
          ...prev,
          closes: {
            ...prev.closes,
            [key]: {
              recordedClosingBalance: closeReconciliation.signedEnteredBalance,
              recordedDirection: closeDirection,
              difference: closeReconciliation.difference,
              matched: closeReconciliation.matched,
              closedAt: new Date().toISOString(),
            },
          },
        }))
      } else {
        const liveUnified = liveStatement as UnifiedAccountingStatementPayload | null
        await apiClient.closeAdminAccountingMonth(selectedAccountId, {
          monthKey: selectedMonth,
          currency: statementCurrency,
          revision: liveUnified?.periodRevision,
          recordedClosingBalance: Math.abs(closeReconciliation.signedEnteredBalance),
          recordedDirection: closeDirection,
          zeroConfirmed: closeZeroConfirmed,
          notes: closeNotes.trim() || undefined,
        })
        await loadLiveAccounting({ isRefresh: true })
      }
      setBanner({
        tone: "positive",
        text: ar
          ? `تم إقفال شهر ${getMonthLabel(selectedMonth, "ar")} (${statementCurrency}) بنجاح. التقرير متاح للمعاينة والطباعة والتنزيل في أي وقت.`
          : `Closed ${getMonthLabel(selectedMonth, "en")} (${statementCurrency}). Monthly report remains available for preview, print & download.`,
      })
      setView("statement")
    } catch (err) {
      if (err instanceof NileLinkApiError) {
        if (err.httpStatus === 401 || err.code === "session_expired") {
          onSessionExpired?.()
          return
        }
        setCloseError(err.serverMessage || err.message)
      } else {
        setCloseError(ar ? "تعذر إقفال الشهر." : "Failed to close month.")
      }
    } finally {
      setCloseBusy(false)
    }
  }

  const handlePrintOrDownloadPdf = async (mode: "print" | "download") => {
    if (!activePermissions.canExportPdf) {
      setBanner({
        tone: "warning",
        text: ar ? "لا تملك صلاحية تصدير أو طباعة التقارير المالية." : "You do not have permission to export or print financial PDFs.",
      })
      return
    }
    if (isWebPreview) {
      if (mode === "print" && typeof globalThis !== "undefined" && typeof (globalThis as { print?: () => void }).print === "function") {
        ;(globalThis as { print: () => void }).print()
        return
      }
      setBanner({
        tone: "info",
        text: ar
          ? "في بيئة الإنتاج يتم تنزيل ملف A4 PDF الإنجليزي مباشرة من /api/admin/ledger/accounts/{id}/periods/report أو /export."
          : "In production, downloads the protected English A4 PDF directly from /api/admin/ledger/accounts/{id}/periods/report or /export.",
      })
      return
    }
    const pdfUrl = carrierPreviewMeta && detailEntry
      ? apiClient.getAdminAccountingAttachmentUrl(
          selectedAccountId,
          detailEntry._id,
          mode === "download",
        )
      : apiClient.getAdminAccountingReportPdfUrl(selectedAccountId, {
          month: selectedMonth,
          currency: statementCurrency,
          scope: previewReturnView === "close_month" ? "month_close" : "statement",
          search: previewReturnView === "close_month" ? undefined : statementFilters.query,
          download: mode === "download",
        })
    await Linking.openURL(pdfUrl)
  }

  const handleHeaderBack = () => {
    setBanner(null)
    if (view === "preview_pdf") {
      // CRITICAL (MOB-042 AC #4): Return directly to previous view while keeping statement filters intact!
      setCarrierPreviewMeta(null)
      setView(previewReturnView)
      return
    }
    if (view === "add_entry" || view === "close_month") {
      setView("statement")
      return
    }
    if (view === "statement") {
      setView("directory")
      return
    }
    if (view === "directory" || view === "rates") {
      setView("overview")
      return
    }
    onBackToTeam()
  }

  const headerTitle = useMemo(() => {
    if (view === "directory") return getCategoryLabel(selectedCategory, locale)
    if (view === "statement") return statementData?.account.name || (ar ? "كشف الحساب" : "Account Statement")
    if (view === "add_entry") {
      return (statementData?.account.category ?? selectedCategory) === "brokers"
        ? ar ? "إضافة مصروف أو عهدة" : "Add Expense or Advance"
        : ar ? "إضافة حركة أو دفعة" : "Add Entry or Payment"
    }
    if (view === "rates") return ar ? "العملة والصرف الجمركي" : "Currency & Customs FX"
    if (view === "close_month") return ar ? "إقفال الشهر" : "Close Month"
    if (view === "preview_pdf") {
      return carrierPreviewMeta
        ? ar ? "معاينة فاتورة الناقل" : "Carrier Invoice Preview"
        : ar ? "معاينة التقرير (PDF)" : "Document Preview (PDF)"
    }
    return ar ? "الحسابات" : "Accounting"
  }, [ar, carrierPreviewMeta, locale, selectedCategory, statementData?.account.category, statementData?.account.name, view])

  const headerSubtitle = useMemo(() => {
    if (view === "overview") return ar ? "الأرصدة والفئات والعملات المنفصلة" : "Balances, categories & separated currencies"
    if (view === "directory") return getMonthLabel(selectedMonth, locale)
    if (view === "statement") {
      const statusTxt = statementData?.summary.monthStatus === "closed"
        ? ar ? "الشهر مقفل" : "Month closed"
        : ar ? "الشهر مفتوح" : "Month open"
      return `${getMonthLabel(selectedMonth, locale)} · ${statementCurrency} · ${statusTxt}`
    }
    if (view === "close_month") return `${statementData?.account.name ?? ""} · ${statementCurrency}`
    if (view === "preview_pdf") return ar ? "نسخة إنجليزية رسمية بشعار NileLink Logistics" : "Official English A4 lockup · NileLink Logistics"
    return ar ? "قسم الحسابات — مساحة الفريق" : "Team Accounting Workspace"
  }, [ar, locale, selectedMonth, statementCurrency, statementData?.account.name, statementData?.summary.monthStatus, view])

  const hasActiveFilters =
    statementFilters.type !== "all" ||
    statementFilters.direction !== "all" ||
    statementFilters.query.trim().length > 0

  return (
    <View style={[styles.root, { backgroundColor: palette.canvas }]}>
      {/* Top Bar */}
      <View style={[styles.header, { flexDirection: rowDirection, borderBottomColor: palette.border, backgroundColor: palette.card }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={ar ? "رجوع" : "Back"}
          onPress={handleHeaderBack}
          style={[styles.iconButton, { backgroundColor: palette.surface, borderColor: palette.borderStrong }]}
        >
          <AppIcon name={rtl ? "arrow-right" : "arrow-left"} size={18} color={palette.textPrimary} />
        </Pressable>

        <View style={{ flex: 1, alignItems: rtl ? "flex-end" : "flex-start" }}>
          <AppText variant="title" tone="primary" locale={locale} resolvedTheme={resolvedTheme} numberOfLines={1}>
            {headerTitle}
          </AppText>
          <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} numberOfLines={1}>
            {headerSubtitle}
          </AppText>
        </View>

        <View style={[styles.headerActions, { flexDirection: rowDirection }]}>
          <Pressable
            accessibilityRole="button"
            onPress={() => onChangeLocale(ar ? "en" : "ar")}
            style={[styles.iconButton, { backgroundColor: palette.surface, borderColor: palette.borderStrong }]}
          >
            <AppText variant="caption" tone="primary" locale="en" resolvedTheme={resolvedTheme}>
              {ar ? "EN" : "AR"}
            </AppText>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => onChangeThemeMode(resolvedTheme === "dark" ? "light" : "dark")}
            style={[styles.iconButton, { backgroundColor: palette.surface, borderColor: palette.borderStrong }]}
          >
            <AppIcon name={resolvedTheme === "dark" ? "sun" : "moon"} size={18} color={palette.textPrimary} />
          </Pressable>
        </View>
      </View>

      {/* Isolated Web Preview Role Switcher */}
      {isWebPreview && onChangePreviewRolePreset ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[styles.previewRoleStrip, { flexDirection: rowDirection }]}
          style={[styles.previewRoleBar, { backgroundColor: palette.surface, borderBottomColor: palette.border }]}
        >
          {(
            [
              { id: "super_admin", ar: "مدير عام", en: "Super Admin" },
              { id: "accounts_staff", ar: "محاسب", en: "Accounts" },
              { id: "limited_accounts", ar: "صلاحية محدودة", en: "Scoped Staff" },
              { id: "designer", ar: "قراءة فقط", en: "Read-Only" },
              { id: "docs_staff", ar: "بدون صلاحية", en: "No Access (403)" },
            ] as const
          ).map((item) => {
            const active = previewRolePreset === item.id
            return (
              <Pressable
                key={item.id}
                onPress={() => onChangePreviewRolePreset(item.id)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? palette.accent : palette.card,
                    borderColor: active ? palette.accent : palette.borderStrong,
                  },
                ]}
              >
                <AppText
                  variant="caption"
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                  style={{ color: active ? "#ffffff" : palette.textSecondary, fontWeight: active ? "700" : "500" }}
                >
                  {ar ? item.ar : item.en}
                </AppText>
              </Pressable>
            )
          })}
        </ScrollView>
      ) : null}

      {/* Main Content */}
      {isForbidden ? (
        <View style={styles.centerWrap}>
          <ErrorStateView
            title={ar ? "غير مصرح بدخول قسم الحسابات" : "Accounting Access Restricted"}
            description={
              ar
                ? "قسم الحسابات متاح فقط للموظفين المصرّح لهم بصلاحية الحسابات من الخادم."
                : "The Accounting section is strictly limited to server-authorized finance staff."
            }
            retryLabel={ar ? "العودة لمساحة الفريق" : "Back to Team"}
            onRetry={onBackToTeam}
            locale={locale}
            resolvedTheme={resolvedTheme}
          />
        </View>
      ) : loading ? (
        <View style={styles.scrollContent}>
          <LoadingSkeletonState variant="dashboard" resolvedTheme={resolvedTheme} />
        </View>
      ) : errorState === "network" ? (
        <View style={styles.centerWrap}>
          <ErrorStateView
            title={ar ? "تعذر تحميل بيانات الحسابات" : "Could Not Load Accounting Data"}
            description={
              ar
                ? "تحقق من اتصالك بالإنترنت وأعد المحاولة. لم يتم حفظ أي تعديل جزئي."
                : "Check your connection and retry. No partial changes were committed."
            }
            retryLabel={ar ? "إعادة المحاولة" : "Retry"}
            onRetry={() => void loadLiveAccounting({ isRefresh: true })}
            locale={locale}
            resolvedTheme={resolvedTheme}
          />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void loadLiveAccounting({ isRefresh: true })}
              tintColor={palette.accent}
            />
          }
        >
          {banner ? (
            <StateBanner
              tone={banner.tone}
              message={banner.text}
              locale={locale}
              resolvedTheme={resolvedTheme}
            />
          ) : null}

          {activePermissions.readOnly ? (
            <StateBanner
              tone="warning"
              message={
                ar
                  ? "وضع العرض فقط: يمكنك مراجعة الأرصدة وكشوف الحساب دون إنشاء أو إقفال أو تصدير."
                  : "Read-only access: you can inspect balances and statements, but creating, closing, and exporting are disabled."
              }
              locale={locale}
              resolvedTheme={resolvedTheme}
            />
          ) : null}

          {/* ============================================================== */}
          {/* MODULE 1: ACCOUNTING OVERVIEW DASHBOARD                        */}
          {/* ============================================================== */}
          {view === "overview" && overviewData ? (
            <View style={styles.sectionGap}>
              {/* Month & Currency Selector Row */}
              <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
                <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                  {ar ? "الفترة الشهرية" : "Monthly Period"}
                </AppText>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.pillRow, { flexDirection: rowDirection }]}>
                  {ACCOUNTING_MONTH_OPTIONS.map((m) => {
                    const active = selectedMonth === m.key
                    return (
                      <Pressable
                        key={m.key}
                        onPress={() => setSelectedMonth(m.key)}
                        style={[
                          styles.chip,
                          {
                            backgroundColor: active ? palette.accent : palette.surface,
                            borderColor: active ? palette.accent : palette.borderStrong,
                          },
                        ]}
                      >
                        <AppText
                          variant="caption"
                          locale={locale}
                          resolvedTheme={resolvedTheme}
                          style={{ color: active ? "#ffffff" : palette.textPrimary, fontWeight: active ? "700" : "500" }}
                        >
                          {ar ? m.ar : m.en}
                        </AppText>
                      </Pressable>
                    )
                  })}
                </ScrollView>

                <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign} style={{ marginTop: 10 }}>
                  {ar ? "عملة الملخص (منفصلة بدون جمع العملات)" : "Summary Currency (Strictly Separated)"}
                </AppText>
                <View style={[styles.segmentedRow, { flexDirection: rowDirection }]}>
                  {ACCOUNTING_CURRENCIES.map((cur) => {
                    const active = overviewCurrency === cur
                    return (
                      <Pressable
                        key={cur}
                        onPress={() => setOverviewCurrency(cur)}
                        style={[
                          styles.segmentBtn,
                          {
                            backgroundColor: active ? palette.accent : palette.surface,
                            borderColor: active ? palette.accent : palette.borderStrong,
                          },
                        ]}
                      >
                        <AppText
                          variant="bodyStrong"
                          locale="en"
                          resolvedTheme={resolvedTheme}
                          latinDigits
                          style={{ color: active ? "#ffffff" : palette.textPrimary }}
                        >
                          {cur}
                        </AppText>
                      </Pressable>
                    )
                  })}
                </View>
              </View>

              {/* Obsidian Net Balance Hero */}
              <View style={[styles.heroCard, { backgroundColor: heroBg }]}>
                <View style={[styles.rowBetween, { flexDirection: rowDirection }]}>
                  <AppText variant="caption" locale={locale} resolvedTheme="dark" style={{ color: heroMuted }}>
                    {ar ? "صافي الرصيد" : "Net Balance"}
                  </AppText>
                  <StatusBadge
                    label={
                      overviewData.summary.totalsScope === "scoped"
                        ? ar ? "حساباتك المصرّح بها" : "Scoped Accounts"
                        : ar ? "الإجمالي العام" : "Global Totals"
                    }
                    tone={overviewData.summary.totalsScope === "scoped" ? "warning" : "info"}
                    locale={locale}
                    resolvedTheme="dark"
                  />
                </View>
                <AppText
                  variant="display"
                  locale="en"
                  resolvedTheme="dark"
                  latinDigits
                  align={textAlign}
                  style={{ color: heroText, marginTop: 6 }}
                >
                  {formatAccountingAmount(overviewData.summary.netBalance, overviewData.currency)}
                </AppText>
                <AppText variant="caption" locale={locale} resolvedTheme="dark" align={textAlign} style={{ color: heroMuted, marginTop: 4 }}>
                  {ar
                    ? `${getMonthLabel(selectedMonth, "ar")} · ${overviewData.summary.visibleAccountCount} حسابات فعّالة بعملة ${overviewData.currency}`
                    : `${getMonthLabel(selectedMonth, "en")} · ${overviewData.summary.visibleAccountCount} active accounts in ${overviewData.currency}`}
                </AppText>
              </View>

              {/* 3 Financial KPI Cards */}
              <View style={[styles.kpiGrid, { flexDirection: rowDirection }]}>
                <View style={[styles.kpiCard, { backgroundColor: palette.card, borderColor: palette.border }]}>
                  <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                    {ar ? "إجمالي لنا" : "Total Due to Us"}
                  </AppText>
                  <AppText
                    variant="title"
                    locale="en"
                    resolvedTheme={resolvedTheme}
                    latinDigits
                    align={textAlign}
                    style={{ color: palette.positive, marginTop: 4 }}
                  >
                    {formatAccountingAmount(overviewData.summary.totalDueToUs, overviewData.currency)}
                  </AppText>
                </View>
                <View style={[styles.kpiCard, { backgroundColor: palette.card, borderColor: palette.border }]}>
                  <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                    {ar ? "إجمالي علينا" : "Total Due by Us"}
                  </AppText>
                  <AppText
                    variant="title"
                    locale="en"
                    resolvedTheme={resolvedTheme}
                    latinDigits
                    align={textAlign}
                    style={{ color: palette.danger, marginTop: 4 }}
                  >
                    {formatAccountingAmount(overviewData.summary.totalDueByUs, overviewData.currency)}
                  </AppText>
                </View>
              </View>

              <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
                <View style={[styles.rowBetween, { flexDirection: rowDirection }]}>
                  <View style={{ alignItems: rtl ? "flex-end" : "flex-start" }}>
                    <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                      {ar ? "تحصيلات الشهر" : "Monthly Collections"}
                    </AppText>
                    <AppText variant="title" locale="en" resolvedTheme={resolvedTheme} latinDigits style={{ color: palette.positive, marginTop: 2 }}>
                      {formatAccountingAmount(overviewData.summary.monthlyCollections, overviewData.currency)}
                    </AppText>
                  </View>
                  <View style={[styles.circleIcon, { backgroundColor: palette.positiveSoft }]}>
                    <AppIcon name="wallet" size={18} color={palette.positive} />
                  </View>
                </View>
              </View>

              {/* 4 Account Categories */}
              <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                {ar ? "فئات الحسابات" : "Account Categories"}
              </AppText>

              <View style={{ gap: 10 }}>
                {overviewData.categories.map((cat) => {
                  const meta = ACCOUNTING_CATEGORIES.find((c) => c.key === cat.category)
                  return (
                    <Pressable
                      key={cat.category}
                      accessibilityRole="button"
                      onPress={() => openCategoryDirectory(cat.category)}
                      style={[
                        styles.rowCard,
                        { flexDirection: rowDirection, backgroundColor: palette.card, borderColor: palette.border },
                      ]}
                    >
                      <View style={[styles.circleIcon, { backgroundColor: palette.accentSoft }]}>
                        <AppIcon name={iconForCategory(cat.category)} size={19} color={palette.accent} />
                      </View>
                      <View style={{ flex: 1, gap: 2 }}>
                        <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                          {meta ? (ar ? meta.ar : meta.en) : cat.labelEn}
                        </AppText>
                        <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                          {ar
                            ? `${cat.accountCount} حساب · ${cat.openMonths} مفتوح · ${cat.closedMonths} مقفل`
                            : `${cat.accountCount} accounts · ${cat.openMonths} open · ${cat.closedMonths} closed`}
                        </AppText>
                      </View>
                      <View style={{ alignItems: rtl ? "flex-start" : "flex-end", gap: 2 }}>
                        <AppText
                          variant="bodyStrong"
                          locale="en"
                          resolvedTheme={resolvedTheme}
                          latinDigits
                          style={{ color: cat.netBalance < 0 ? palette.danger : palette.textPrimary }}
                        >
                          {formatAccountingAmount(cat.netBalance, cat.currency)}
                        </AppText>
                        <AppIcon name={rtl ? "chevron-left" : "chevron-right"} size={16} color={palette.textTertiary} />
                      </View>
                    </Pressable>
                  )
                })}
              </View>

              {/* Currency & Customs FX Settings Entry */}
              <Pressable
                accessibilityRole="button"
                onPress={() => setView("rates")}
                style={[
                  styles.secondaryBtn,
                  { flexDirection: rowDirection, backgroundColor: palette.card, borderColor: palette.accent },
                ]}
              >
                <AppIcon name="globe" size={18} color={palette.accent} />
                <AppText variant="bodyStrong" locale={locale} resolvedTheme={resolvedTheme} style={{ color: palette.accent }}>
                  {ar ? "إعدادات العملة وأسعار الصرف الجمركي" : "Currency & Customs FX Settings"}
                </AppText>
              </Pressable>
            </View>
          ) : null}

          {/* ============================================================== */}
          {/* MODULE 2: ACCOUNTS DIRECTORY                                   */}
          {/* ============================================================== */}
          {view === "directory" ? (
            <View style={styles.sectionGap}>
              {/* Search & Filters */}
              <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border, gap: 10 }]}>
                <View style={[styles.searchBox, { flexDirection: rowDirection, backgroundColor: palette.surface, borderColor: palette.borderStrong }]}>
                  <AppIcon name="search" size={17} color={palette.textTertiary} />
                  <TextInput
                    value={directoryQuery}
                    onChangeText={setDirectoryQuery}
                    placeholder={ar ? "ابحث باسم الجهة أو الكود..." : "Search account name or code..."}
                    placeholderTextColor={palette.textTertiary}
                    style={[styles.searchInput, { color: palette.textPrimary, textAlign }]}
                  />
                </View>

                <View style={[styles.rowBetween, { flexDirection: rowDirection }]}>
                  <Pressable
                    onPress={() => setIncludeArchived((v) => !v)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: includeArchived ? palette.accentSoft : palette.surface,
                        borderColor: includeArchived ? palette.accent : palette.borderStrong,
                      },
                    ]}
                  >
                    <AppText variant="caption" locale={locale} resolvedTheme={resolvedTheme} style={{ color: includeArchived ? palette.accent : palette.textSecondary }}>
                      {ar ? (includeArchived ? "إخفاء المؤرشف" : "إظهار المؤرشف") : includeArchived ? "Hide Archived" : "Show Archived"}
                    </AppText>
                  </Pressable>

                  {activePermissions.canCreateAccount ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        setNewAccCurrency("EGP")
                        setNewAccError(null)
                        setCreateAccountVisible(true)
                      }}
                      style={[styles.inlinePrimaryBtn, { flexDirection: rowDirection, backgroundColor: palette.accent }]}
                    >
                      <AppIcon name="plus" size={16} color="#ffffff" />
                      <AppText variant="caption" locale={locale} resolvedTheme="dark" style={{ color: "#ffffff", fontWeight: "700" }}>
                        {ar ? "إضافة حساب" : "Add Account"}
                      </AppText>
                    </Pressable>
                  ) : null}
                </View>
              </View>

              {directoryAccounts.length === 0 ? (
                <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border, alignItems: "center", paddingVertical: 28 }]}>
                  <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                    {ar ? "لا توجد حسابات مطابقة" : "No matching accounts"}
                  </AppText>
                  <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} style={{ marginTop: 4 }}>
                    {ar ? "جرّب تعديل نص البحث أو إظهار الحسابات المؤرشفة." : "Try adjusting your search or archived filter."}
                  </AppText>
                </View>
              ) : (
                <View style={{ gap: 10 }}>
                  {directoryAccounts.map((acc) => (
                    <Pressable
                      key={acc._id}
                      accessibilityRole="button"
                      onPress={() => openAccountStatement(acc)}
                      style={[
                        styles.card,
                        { backgroundColor: palette.card, borderColor: palette.border, gap: 8 },
                      ]}
                    >
                      <View style={[styles.rowBetween, { flexDirection: rowDirection }]}>
                        <View style={{ flex: 1, alignItems: rtl ? "flex-end" : "flex-start" }}>
                          <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                            {acc.name}
                          </AppText>
                          <AppText variant="caption" tone="secondary" locale="en" resolvedTheme={resolvedTheme}>
                            {`${acc.code ?? acc._id.slice(-6)} · ${acc.defaultCurrency}`}
                          </AppText>
                        </View>
                        <StatusBadge
                          label={
                            acc.isArchived
                              ? ar ? "مؤرشف" : "Archived"
                              : acc.monthStatus === "closed"
                                ? ar ? "مقفل" : "Closed"
                                : ar ? "مفتوح" : "Open"
                          }
                          tone={acc.isArchived ? "warning" : acc.monthStatus === "closed" ? "positive" : "info"}
                          locale={locale}
                          resolvedTheme={resolvedTheme}
                        />
                      </View>

                      {/* Separated currency pills — never summed! */}
                      <View style={[styles.pillRow, { flexDirection: rowDirection, flexWrap: "wrap" }]}>
                        {ACCOUNTING_CURRENCIES.filter(
                          (c) => c === acc.defaultCurrency || acc.balancesByCurrency[c] !== 0,
                        ).map((cur) => (
                          <View
                            key={cur}
                            style={[
                              styles.currencyPill,
                              {
                                backgroundColor: cur === acc.defaultCurrency ? palette.accentSoft : palette.surface,
                                borderColor: cur === acc.defaultCurrency ? palette.accent : palette.border,
                              },
                            ]}
                          >
                            <AppText
                              variant="caption"
                              locale="en"
                              resolvedTheme={resolvedTheme}
                              latinDigits
                              style={{
                                color: cur === acc.defaultCurrency ? palette.accent : palette.textPrimary,
                                fontWeight: "700",
                              }}
                            >
                              {formatAccountingAmount(acc.balancesByCurrency[cur], cur)}
                            </AppText>
                          </View>
                        ))}
                      </View>
                    </Pressable>
                  ))}
                </View>
              )}
            </View>
          ) : null}

          {/* ============================================================== */}
          {/* MODULE 3: ACCOUNT STATEMENT & SEPARATED MULTI-CURRENCY LEDGER  */}
          {/* ============================================================== */}
          {view === "statement" && statementData ? (
            <View style={styles.sectionGap}>
              {/* Month & Separated Currency Tabs */}
              <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border, gap: 10 }]}>
                <View style={[styles.rowBetween, { flexDirection: rowDirection }]}>
                  <View style={{ alignItems: rtl ? "flex-end" : "flex-start" }}>
                    <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                      {ar ? `عملة التعامل: ${statementData.account.defaultCurrency}` : `Dealing currency: ${statementData.account.defaultCurrency}`}
                    </AppText>
                  </View>
                  <StatusBadge
                    label={
                      statementData.summary.monthStatus === "closed"
                        ? ar ? "الشهر مقفل" : "Month Closed"
                        : ar ? "الشهر مفتوح" : "Month Open"
                    }
                    tone={statementData.summary.monthStatus === "closed" ? "positive" : "info"}
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                  />
                </View>

                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.pillRow, { flexDirection: rowDirection }]}>
                  {ACCOUNTING_MONTH_OPTIONS.map((m) => {
                    const active = selectedMonth === m.key
                    return (
                      <Pressable
                        key={m.key}
                        onPress={() => setSelectedMonth(m.key)}
                        style={[
                          styles.chip,
                          {
                            backgroundColor: active ? palette.accent : palette.surface,
                            borderColor: active ? palette.accent : palette.borderStrong,
                          },
                        ]}
                      >
                        <AppText variant="caption" locale={locale} resolvedTheme={resolvedTheme} style={{ color: active ? "#ffffff" : palette.textPrimary }}>
                          {ar ? m.ar : m.en}
                        </AppText>
                      </Pressable>
                    )
                  })}
                </ScrollView>

                {/* Currency Switcher — shows each currency's balance separately WITHOUT summing! */}
                <View style={[styles.segmentedRow, { flexDirection: rowDirection }]}>
                  {ACCOUNTING_CURRENCIES.map((cur) => {
                    const active = statementCurrency === cur
                    const bal = statementData.currencyBalances[cur]?.closingBalance ?? 0
                    return (
                      <Pressable
                        key={cur}
                        onPress={() => setStatementCurrency(cur)}
                        style={[
                          styles.currencyTabBtn,
                          {
                            backgroundColor: active ? palette.accent : palette.surface,
                            borderColor: active ? palette.accent : palette.borderStrong,
                          },
                        ]}
                      >
                        <AppText
                          variant="caption"
                          locale="en"
                          resolvedTheme={resolvedTheme}
                          style={{ color: active ? "#ffffff" : palette.textSecondary, fontWeight: "700" }}
                        >
                          {cur}
                        </AppText>
                        <AppText
                          variant="caption"
                          locale="en"
                          resolvedTheme={resolvedTheme}
                          latinDigits
                          numberOfLines={1}
                          style={{ color: active ? "#ffffff" : palette.textPrimary, fontWeight: "700" }}
                        >
                          {formatAccountingAmount(bal)}
                        </AppText>
                      </Pressable>
                    )
                  })}
                </View>
              </View>

              {/* Opening & Closing Summary Cards */}
              <View style={[styles.kpiGrid, { flexDirection: rowDirection }]}>
                <View style={[styles.kpiCard, { backgroundColor: palette.card, borderColor: palette.border }]}>
                  <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                    {ar ? "الرصيد الافتتاحي" : "Opening Balance"}
                  </AppText>
                  <AppText variant="title" locale="en" resolvedTheme={resolvedTheme} latinDigits align={textAlign} style={{ color: palette.textPrimary, marginTop: 4 }}>
                    {formatAccountingAmount(statementData.summary.openingBalance, statementCurrency)}
                  </AppText>
                </View>
                <View style={[styles.kpiCard, { backgroundColor: heroBg, borderColor: heroBg }]}>
                  <AppText variant="caption" locale={locale} resolvedTheme="dark" align={textAlign} style={{ color: heroMuted }}>
                    {ar ? "الرصيد الختامي" : "Closing Balance"}
                  </AppText>
                  <AppText variant="title" locale="en" resolvedTheme="dark" latinDigits align={textAlign} style={{ color: heroText, marginTop: 4 }}>
                    {formatAccountingAmount(statementData.summary.closingBalance, statementCurrency)}
                  </AppText>
                </View>
              </View>

              {/* Action Buttons Row */}
              <View style={[styles.actionsWrap, { flexDirection: rowDirection }]}>
                {activePermissions.canAddEntry ? (
                  <Pressable
                    accessibilityRole="button"
                    disabled={statementData.summary.monthStatus === "closed"}
                    onPress={openAddEntryScreen}
                    style={[
                      styles.actionChipPrimary,
                      {
                        backgroundColor:
                          statementData.summary.monthStatus === "closed" ? palette.muted : palette.accent,
                      },
                    ]}
                  >
                    <AppIcon name="plus" size={16} color="#ffffff" />
                    <AppText variant="caption" locale={locale} resolvedTheme="dark" style={{ color: "#ffffff", fontWeight: "700" }}>
                      {ar ? "إضافة حركة" : "Add Entry"}
                    </AppText>
                  </Pressable>
                ) : null}

                {activePermissions.canExportPdf ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => openReportPreview("statement")}
                    style={[styles.actionChip, { backgroundColor: palette.card, borderColor: palette.borderStrong }]}
                  >
                    <AppIcon name="invoice" size={16} color={palette.textPrimary} />
                    <AppText variant="caption" tone="primary" locale={locale} resolvedTheme={resolvedTheme} style={{ fontWeight: "600" }}>
                      {ar ? "تقرير الشهر PDF" : "Monthly PDF"}
                    </AppText>
                  </Pressable>
                ) : null}

                {activePermissions.canCloseMonth ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={openMonthCloseFlow}
                    style={[styles.actionChip, { backgroundColor: palette.card, borderColor: palette.borderStrong }]}
                  >
                    <AppIcon name="lock" size={16} color={palette.accent} />
                    <AppText variant="caption" locale={locale} resolvedTheme={resolvedTheme} style={{ color: palette.accent, fontWeight: "700" }}>
                      {statementData.summary.monthStatus === "closed"
                        ? ar ? "بيانات الإقفال" : "Close Details"
                        : ar ? "إقفال الشهر" : "Close Month"}
                    </AppText>
                  </Pressable>
                ) : null}

                <Pressable
                  accessibilityRole="button"
                  onPress={() => setFilterSheetVisible(true)}
                  style={[
                    styles.actionChip,
                    {
                      backgroundColor: hasActiveFilters ? palette.accentSoft : palette.card,
                      borderColor: hasActiveFilters ? palette.accent : palette.borderStrong,
                    },
                  ]}
                >
                  <AppIcon name="search" size={15} color={hasActiveFilters ? palette.accent : palette.textPrimary} />
                  <AppText
                    variant="caption"
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    style={{ color: hasActiveFilters ? palette.accent : palette.textPrimary, fontWeight: "600" }}
                  >
                    {ar ? (hasActiveFilters ? "تصفية (مفعّلة)" : "تصفية") : hasActiveFilters ? "Filter (Active)" : "Filter"}
                  </AppText>
                </Pressable>
              </View>

              {statementData.summary.monthStatus === "closed" ? (
                <StateBanner
                  tone="info"
                  message={
                    ar
                      ? `هذا الشهر مقفل (${statementCurrency}) — الإضافة مغلقة وتقرير الشهر متاح للمعاينة والتنزيل.`
                      : `Month is closed (${statementCurrency}) — new entries are locked; report preview & PDF remain available.`
                  }
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                />
              ) : null}

              {hasActiveFilters ? (
                <View style={{ gap: 8 }}>
                  <StateBanner
                    tone="warning"
                    message={
                      ar
                        ? "كشف الحساب مفلتر حاليًا — صافي الحركات المفلترة أدناه منفصل تمامًا عن الرصيد الختامي للشهر الكامل."
                        : "Statement filter is active — Filtered Net below is strictly separated from the Full-Month Closing Balance."
                    }
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                  />
                  {(() => {
                    const liveFiltered = (statementData as UnifiedAccountingStatementPayload).filteredSummary
                    const fRec =
                      liveFiltered?.filteredReceivable ??
                      statementData.entries
                        .filter((e) => e.direction === "due_to_us")
                        .reduce((s, e) => s + e.amount, 0)
                    const fPay =
                      liveFiltered?.filteredPayable ??
                      statementData.entries
                        .filter((e) => e.direction === "due_by_us")
                        .reduce((s, e) => s + e.amount, 0)
                    const fNet = liveFiltered?.filteredNet ?? Math.round((fRec - fPay) * 100) / 100
                    return (
                      <View
                        style={[
                          styles.card,
                          { backgroundColor: palette.surface, borderColor: palette.borderStrong, gap: 6 },
                        ]}
                      >
                        <View style={[styles.rowBetween, { flexDirection: rowDirection }]}>
                          <AppText variant="caption" tone="primary" locale={locale} resolvedTheme={resolvedTheme} style={{ fontWeight: "700" }}>
                            {ar ? "صافي الحركات المفلترة (منفصل عن الختامي)" : "Filtered Movements Net (Separate from Closing)"}
                          </AppText>
                          <AppText variant="bodyStrong" locale="en" resolvedTheme={resolvedTheme} latinDigits style={{ color: fNet >= 0 ? palette.positive : palette.danger }}>
                            {`${fNet > 0 ? "+" : ""}${formatAccountingAmount(fNet, statementCurrency)}`}
                          </AppText>
                        </View>
                        <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                          {ar
                            ? `لنا (مفلتر): ${formatAccountingAmount(fRec, statementCurrency)} · علينا (مفلتر): ${formatAccountingAmount(fPay, statementCurrency)} · الرصيد الختامي للشهر الكامل: ${formatAccountingAmount(statementData.summary.closingBalance, statementCurrency)}`
                            : `Filtered Due to Us: ${formatAccountingAmount(fRec, statementCurrency)} · Due by Us: ${formatAccountingAmount(fPay, statementCurrency)} · Full-Month Closing: ${formatAccountingAmount(statementData.summary.closingBalance, statementCurrency)}`}
                        </AppText>
                      </View>
                    )
                  })()}
                </View>
              ) : null}

              {/* Vertical Transactions List */}
              <View style={[styles.rowBetween, { flexDirection: rowDirection }]}>
                <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                  {ar ? "حركات كشف الحساب" : "Account Statement Entries"}
                </AppText>
                <AppText variant="caption" tone="secondary" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                  {`${statementData.entries.length} / ${statementData.unfilteredEntriesCount}`}
                </AppText>
              </View>

              {statementData.entries.length === 0 ? (
                <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border, alignItems: "center", paddingVertical: 26 }]}>
                  <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                    {ar ? "لا توجد حركات بهذه العملة أو الفلتر" : "No entries for this currency or filter"}
                  </AppText>
                </View>
              ) : (
                <View style={{ gap: 10 }}>
                  {statementData.entries.map((entry) => {
                    const isPositive = entry.direction === "due_to_us"
                    return (
                      <Pressable
                        key={entry._id}
                        accessibilityRole="button"
                        onPress={() => setDetailEntry(entry)}
                        style={[
                          styles.card,
                          { backgroundColor: palette.card, borderColor: palette.border, gap: 6 },
                        ]}
                      >
                        <View style={[styles.rowBetween, { flexDirection: rowDirection }]}>
                          <View style={{ flex: 1, alignItems: rtl ? "flex-end" : "flex-start" }}>
                            <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                              {getEntryKindLabel(entry, locale)}
                            </AppText>
                            <AppText variant="caption" tone="secondary" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                              {`${formatAccountingDateDMY(entry.entryDate)}${entry.reference ? ` · ${entry.reference}` : ""}`}
                            </AppText>
                          </View>
                          <View style={{ alignItems: rtl ? "flex-start" : "flex-end" }}>
                            <AppText
                              variant="bodyStrong"
                              locale="en"
                              resolvedTheme={resolvedTheme}
                              latinDigits
                              style={{ color: isPositive ? palette.positive : palette.danger }}
                            >
                              {`${isPositive ? "+" : "-"}${formatAccountingAmount(entry.amount, entry.currency)}`}
                            </AppText>
                            <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme}>
                              {isPositive ? (ar ? "لنا" : "Due to us") : ar ? "علينا" : "Due by us"}
                            </AppText>
                          </View>
                        </View>

                        {/* Badges for Carrier PDF or Official Customs FX Conversion */}
                        {(entry.carrierPdf || entry.customsConversion) ? (
                          <View style={[styles.pillRow, { flexDirection: rowDirection, flexWrap: "wrap" }]}>
                            {entry.carrierPdf ? (
                              <StatusBadge
                                label={ar ? `مرفق PDF · ${entry.carrierPdf.fileName}` : `PDF · ${entry.carrierPdf.fileName}`}
                                tone="info"
                                locale={locale}
                                resolvedTheme={resolvedTheme}
                              />
                            ) : null}
                            {entry.customsConversion ? (
                              <StatusBadge
                                label={`${formatAccountingAmount(entry.customsConversion.originalAmount, entry.customsConversion.originalCurrency)} × ${entry.customsConversion.rate}`}
                                tone="positive"
                                locale="en"
                                resolvedTheme={resolvedTheme}
                              />
                            ) : null}
                          </View>
                        ) : null}
                      </Pressable>
                    )
                  })}
                </View>
              )}
            </View>
          ) : null}

          {/* ============================================================== */}
          {/* MODULE 3B: ADD ENTRY / PAYMENT (TASK 122 + 123 + CARRIER PDF)  */}
          {/* ============================================================== */}
          {view === "add_entry" ? (
            <View style={styles.sectionGap}>
              {entrySubmitError ? (
                <StateBanner tone="danger" message={entrySubmitError} locale={locale} resolvedTheme={resolvedTheme} />
              ) : null}

              <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border, gap: 12 }]}>
                <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                  {ar ? "نوع الإثبات / الحركة *" : "Entry Type *"}
                </AppText>

                <View style={[styles.pillRow, { flexDirection: rowDirection, flexWrap: "wrap" }]}>
                  {(
                    entryDraft.category === "brokers"
                      ? ([
                          { k: "expense", ar: "مصروف", en: "Expense" },
                          { k: "advance", ar: "عهدة", en: "Advance" },
                          { k: "custom", ar: "نوع آخر", en: "Other" },
                        ] as const)
                      : entryDraft.category === "carriers"
                        ? ([
                            { k: "carrier_invoice", ar: "فاتورة ناقل", en: "Carrier Invoice" },
                            { k: "payment", ar: "سند صرف / دفعة", en: "Payment" },
                            { k: "receivable", ar: "حركة لنا", en: "Receivable" },
                          ] as const)
                        : ([
                            { k: "receivable", ar: "حركة لنا", en: "Receivable" },
                            { k: "payable", ar: "حركة علينا", en: "Payable" },
                            { k: "receipt", ar: "سند قبض", en: "Receipt" },
                            { k: "payment", ar: "سند صرف", en: "Payment" },
                          ] as const)
                  ).map((opt) => {
                    const active = entryDraft.entryKind === opt.k
                    return (
                      <Pressable
                        key={opt.k}
                        onPress={() => {
                          const nextBrokerClass =
                            entryDraft.category === "brokers"
                              ? opt.k === "advance"
                                ? "advance"
                                : opt.k === "expense"
                                  ? "expense"
                                  : entryDraft.brokerClass ?? "expense"
                              : null
                          setEntryDraft((prev) => ({
                            ...prev,
                            entryKind: opt.k,
                            brokerClass: nextBrokerClass,
                            direction: defaultDirectionForKind(prev.category, opt.k, nextBrokerClass),
                          }))
                        }}
                        style={[
                          styles.chip,
                          {
                            backgroundColor: active ? palette.accent : palette.surface,
                            borderColor: active ? palette.accent : palette.borderStrong,
                          },
                        ]}
                      >
                        <AppText variant="caption" locale={locale} resolvedTheme={resolvedTheme} style={{ color: active ? "#ffffff" : palette.textPrimary, fontWeight: active ? "700" : "500" }}>
                          {ar ? opt.ar : opt.en}
                        </AppText>
                      </Pressable>
                    )
                  })}
                </View>

                {/* Task 122: Custom type name + Broker classification when `custom` */}
                {entryDraft.entryKind === "custom" ? (
                  <View style={{ gap: 10 }}>
                    <View style={{ gap: 6 }}>
                      <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                        {ar ? "اسم النوع المخصص *" : "Custom Entry Type Name *"}
                      </AppText>
                      <TextInput
                        value={entryDraft.customTypeName}
                        onChangeText={(t) => setEntryDraft((p) => ({ ...p, customTypeName: t }))}
                        placeholder={ar ? "مثال: رسوم فحص سلامة الغذاء" : "e.g. Food safety inspection fee"}
                        placeholderTextColor={palette.textTertiary}
                        style={[styles.input, { backgroundColor: palette.surface, borderColor: palette.borderStrong, color: palette.textPrimary, textAlign }]}
                      />
                    </View>
                    {entryDraft.category === "brokers" ? (
                      <View style={{ gap: 6 }}>
                        <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                          {ar ? "التصنيف المحاسبي *" : "Accounting Category *"}
                        </AppText>
                        <View style={[styles.segmentedRow, { flexDirection: rowDirection }]}>
                          {(["expense", "advance"] as const).map((cls) => {
                            const active = entryDraft.brokerClass === cls
                            return (
                              <Pressable
                                key={cls}
                                onPress={() =>
                                  setEntryDraft((p) => ({
                                    ...p,
                                    brokerClass: cls,
                                    direction: cls === "advance" ? "due_to_us" : "due_by_us",
                                  }))
                                }
                                style={[
                                  styles.segmentBtn,
                                  {
                                    backgroundColor: active ? palette.accent : palette.surface,
                                    borderColor: active ? palette.accent : palette.borderStrong,
                                  },
                                ]}
                              >
                                <AppText variant="caption" locale={locale} resolvedTheme={resolvedTheme} style={{ color: active ? "#ffffff" : palette.textPrimary, fontWeight: "700" }}>
                                  {cls === "expense" ? (ar ? "مصروف (علينا)" : "Expense") : ar ? "عهدة (لنا)" : "Advance"}
                                </AppText>
                              </Pressable>
                            )
                          })}
                        </View>
                      </View>
                    ) : null}
                  </View>
                ) : null}

                {/* Amount & Date (Required) */}
                <View style={[styles.kpiGrid, { flexDirection: rowDirection }]}>
                  <View style={{ flex: 1, gap: 6 }}>
                    <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                      {ar ? "المبلغ *" : "Amount *"}
                    </AppText>
                    <TextInput
                      value={entryDraft.amountText}
                      onChangeText={(t) => setEntryDraft((p) => ({ ...p, amountText: t }))}
                      keyboardType="decimal-pad"
                      placeholder="0"
                      placeholderTextColor={palette.textTertiary}
                      style={[styles.input, { backgroundColor: palette.surface, borderColor: palette.borderStrong, color: palette.textPrimary, textAlign: "left" }]}
                    />
                  </View>
                  <View style={{ flex: 1, gap: 6 }}>
                    <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                      {ar ? "التاريخ (YYYY-MM-DD) *" : "Date (YYYY-MM-DD) *"}
                    </AppText>
                    <TextInput
                      value={entryDraft.entryDate}
                      onChangeText={(t) => setEntryDraft((p) => ({ ...p, entryDate: t }))}
                      placeholder="2026-12-20"
                      placeholderTextColor={palette.textTertiary}
                      style={[styles.input, { backgroundColor: palette.surface, borderColor: palette.borderStrong, color: palette.textPrimary, textAlign: "left" }]}
                    />
                  </View>
                </View>

                {/* Currency Selector (defaults to account's dealing currency, switchable!) */}
                <View style={{ gap: 6 }}>
                  <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                    {ar ? "عملة الحركة" : "Transaction Currency"}
                  </AppText>
                  <View style={[styles.segmentedRow, { flexDirection: rowDirection }]}>
                    {ACCOUNTING_CURRENCIES.map((cur) => {
                      const active = entryDraft.currency === cur
                      return (
                        <Pressable
                          key={cur}
                          onPress={() =>
                            setEntryDraft((p) => ({
                              ...p,
                              currency: cur,
                              applyCustomsConversion: cur === "EGP" ? false : p.applyCustomsConversion,
                            }))
                          }
                          style={[
                            styles.segmentBtn,
                            {
                              backgroundColor: active ? palette.accent : palette.surface,
                              borderColor: active ? palette.accent : palette.borderStrong,
                            },
                          ]}
                        >
                          <AppText variant="caption" locale="en" resolvedTheme={resolvedTheme} style={{ color: active ? "#ffffff" : palette.textPrimary, fontWeight: "700" }}>
                            {cur}
                          </AppText>
                        </Pressable>
                      )
                    })}
                  </View>
                </View>

                {/* Task 123: Official Customs FX Conversion Gate */}
                {entryDraft.currency !== "EGP" ? (
                  <View style={[styles.fxBox, { backgroundColor: palette.surface, borderColor: palette.borderStrong }]}>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() =>
                        setEntryDraft((p) => ({ ...p, applyCustomsConversion: !p.applyCustomsConversion }))
                      }
                      style={[styles.rowBetween, { flexDirection: rowDirection }]}
                    >
                      <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme} style={{ flex: 1 }} align={textAlign}>
                        {ar ? "تحويل بسعر الصرف الجمركي إلى EGP" : "Convert to EGP via Official Customs FX"}
                      </AppText>
                      <StatusBadge
                        label={entryDraft.applyCustomsConversion ? (ar ? "مفعّل" : "ON") : ar ? "معطّل" : "OFF"}
                        tone={entryDraft.applyCustomsConversion ? "positive" : "info"}
                        locale={locale}
                        resolvedTheme={resolvedTheme}
                      />
                    </Pressable>

                    {entryDraft.applyCustomsConversion && customsPreviewState ? (
                      customsPreviewState.ok ? (
                        <View style={{ marginTop: 8, gap: 4 }}>
                          <AppText variant="bodyStrong" locale="en" resolvedTheme={resolvedTheme} latinDigits align={textAlign} style={{ color: palette.positive }}>
                            {`${formatAccountingAmount(customsPreviewState.conversion.originalAmount, customsPreviewState.conversion.originalCurrency)} → ${formatAccountingAmount(customsPreviewState.conversion.convertedAmount, "EGP")}`}
                          </AppText>
                          <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                            {ar
                              ? `السعر: ${customsPreviewState.conversion.rate} EGP / 1 ${customsPreviewState.conversion.originalCurrency} · ساري من ${formatAccountingDateDMY(customsPreviewState.conversion.effectiveDate)} · المصدر: ${customsPreviewState.conversion.source}`
                              : `Rate: ${customsPreviewState.conversion.rate} EGP / 1 ${customsPreviewState.conversion.originalCurrency} · Effective ${formatAccountingDateDMY(customsPreviewState.conversion.effectiveDate)} · Source: ${customsPreviewState.conversion.source}`}
                          </AppText>
                        </View>
                      ) : (
                        <View style={{ marginTop: 8 }}>
                          <StateBanner
                            tone="danger"
                            message={ar ? customsPreviewState.messageAr : customsPreviewState.messageEn}
                            locale={locale}
                            resolvedTheme={resolvedTheme}
                          />
                        </View>
                      )
                    ) : null}
                  </View>
                ) : null}

                {/* Carrier Invoice PDF Attachment */}
                {entryDraft.category === "carriers" ? (
                  <View style={[styles.fxBox, { backgroundColor: palette.surface, borderColor: palette.borderStrong, gap: 8 }]}>
                    <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                      {ar ? "مرفق فاتورة الناقل (PDF)" : "Carrier Invoice Attachment (PDF)"}
                    </AppText>
                    {entryDraft.carrierPdf ? (
                      <View style={[styles.rowBetween, { flexDirection: rowDirection }]}>
                        <AppText variant="caption" tone="primary" locale="en" resolvedTheme={resolvedTheme} style={{ flex: 1 }}>
                          {`${entryDraft.carrierPdf.fileName} (${Math.round(entryDraft.carrierPdf.sizeBytes / 1024)} KB)`}
                        </AppText>
                        <Pressable
                          onPress={() => setEntryDraft((p) => ({ ...p, carrierPdf: null }))}
                          style={[styles.chip, { backgroundColor: palette.dangerSoft, borderColor: palette.danger }]}
                        >
                          <AppText variant="caption" locale={locale} resolvedTheme={resolvedTheme} style={{ color: palette.danger }}>
                            {ar ? "إزالة" : "Remove"}
                          </AppText>
                        </Pressable>
                      </View>
                    ) : (
                      <Pressable
                        accessibilityRole="button"
                        onPress={() =>
                          setEntryDraft((p) => ({
                            ...p,
                            carrierPdf: {
                              fileName: `CarrierInvoice_${p.reference.trim() || "BL9092"}.pdf`,
                              mimeType: "application/pdf",
                              sizeBytes: 142_400,
                              base64Content: SAMPLE_CARRIER_PDF_BASE64,
                            },
                          }))
                        }
                        style={[styles.secondaryBtn, { flexDirection: rowDirection, backgroundColor: palette.card, borderColor: palette.accent }]}
                      >
                        <AppIcon name="file-plus" size={17} color={palette.accent} />
                        <AppText variant="caption" locale={locale} resolvedTheme={resolvedTheme} style={{ color: palette.accent, fontWeight: "700" }}>
                          {ar ? "إرفاق فاتورة PDF" : "Attach Carrier Invoice PDF"}
                        </AppText>
                      </Pressable>
                    )}
                  </View>
                ) : null}

                {/* Optional Fields (Explicitly optional per Task 122!) */}
                <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                  {ar
                    ? "حقول اختيارية (يمكن الاعتماد بدونها):"
                    : "Optional fields (entry can be posted with these blank):"}
                </AppText>

                <TextInput
                  value={entryDraft.reference}
                  onChangeText={(t) => setEntryDraft((p) => ({ ...p, reference: t }))}
                  placeholder={ar ? "المرجع (اختياري)" : "Reference (optional)"}
                  placeholderTextColor={palette.textTertiary}
                  style={[styles.input, { backgroundColor: palette.surface, borderColor: palette.borderStrong, color: palette.textPrimary, textAlign }]}
                />
                <TextInput
                  value={entryDraft.shipmentId}
                  onChangeText={(t) => setEntryDraft((p) => ({ ...p, shipmentId: t }))}
                  placeholder={ar ? "معرّف الشحنة (اختياري)" : "Shipment ID (optional)"}
                  placeholderTextColor={palette.textTertiary}
                  style={[styles.input, { backgroundColor: palette.surface, borderColor: palette.borderStrong, color: palette.textPrimary, textAlign }]}
                />
                <TextInput
                  value={entryDraft.description}
                  onChangeText={(t) => setEntryDraft((p) => ({ ...p, description: t }))}
                  placeholder={ar ? "البيان / الملاحظات (اختياري)" : "Description / Notes (optional)"}
                  placeholderTextColor={palette.textTertiary}
                  style={[styles.input, { backgroundColor: palette.surface, borderColor: palette.borderStrong, color: palette.textPrimary, textAlign }]}
                />

                <Pressable
                  accessibilityRole="button"
                  disabled={entrySubmitting || !entryValidation.valid}
                  onPress={() => void handleSubmitEntry()}
                  style={[
                    styles.primaryBtn,
                    {
                      backgroundColor: entryValidation.valid && !entrySubmitting ? palette.accent : palette.muted,
                    },
                  ]}
                >
                  <AppText variant="bodyStrong" locale={locale} resolvedTheme="dark" style={{ color: "#ffffff" }}>
                    {entrySubmitting
                      ? ar ? "جاري الاعتماد..." : "Posting..."
                      : ar ? "اعتماد الحركة" : "Post Entry"}
                  </AppText>
                </Pressable>
              </View>
            </View>
          ) : null}

          {/* ============================================================== */}
          {/* MODULE 4A: CURRENCY & OFFICIAL CUSTOMS EXCHANGE RATES          */}
          {/* ============================================================== */}
          {view === "rates" ? (
            <View style={styles.sectionGap}>
              <StateBanner
                tone="info"
                message={
                  ar
                    ? "تُعتمد أسعار الصرف الجمركي الرسمية من مصلحة الجمارك أو نافذة فقط. لا يُستخدم سعر السوق العام تلقائيًا، وتحتفظ الحركات المعتمدة بسعرها التاريخي."
                    : "Official customs FX rates come strictly from Egyptian Customs / Nafeza. Market rates are never auto-substituted, and posted entries keep their locked historical rate."
                }
                locale={locale}
                resolvedTheme={resolvedTheme}
              />

              {/* Active Official Rates Table */}
              <View style={{ gap: 10 }}>
                {ratesList.map((r) => (
                  <View key={r._id} style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border, gap: 4 }]}>
                    <View style={[styles.rowBetween, { flexDirection: rowDirection }]}>
                      <AppText variant="title" locale="en" resolvedTheme={resolvedTheme} latinDigits style={{ color: palette.accent }}>
                        {`${formatAccountingAmount(r.rateToEgp)} EGP / 1 ${r.currency}`}
                      </AppText>
                      <StatusBadge
                        label={formatAccountingDateDMY(r.effectiveDate)}
                        tone="positive"
                        locale="en"
                        resolvedTheme={resolvedTheme}
                      />
                    </View>
                    <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                      {ar ? `المصدر الرسمي: ${r.source}` : `Official Source: ${r.source}`}
                    </AppText>
                  </View>
                ))}
              </View>

              {/* Admin-only Add Official Customs Rate Form */}
              {activePermissions.canManageExchangeRates ? (
                <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.accent, gap: 10 }]}>
                  <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                    {ar ? "تسجيل سعر صرف جمركي رسمي جديد (للمسؤول)" : "Record Official Customs FX Rate (Admin)"}
                  </AppText>
                  {rateError ? (
                    <StateBanner tone="danger" message={rateError} locale={locale} resolvedTheme={resolvedTheme} />
                  ) : null}

                  <View style={[styles.segmentedRow, { flexDirection: rowDirection }]}>
                    {(["USD", "EUR"] as const).map((cur) => {
                      const active = rateCurrency === cur
                      return (
                        <Pressable
                          key={cur}
                          onPress={() => setRateCurrency(cur)}
                          style={[
                            styles.segmentBtn,
                            {
                              backgroundColor: active ? palette.accent : palette.surface,
                              borderColor: active ? palette.accent : palette.borderStrong,
                            },
                          ]}
                        >
                          <AppText variant="caption" locale="en" resolvedTheme={resolvedTheme} style={{ color: active ? "#ffffff" : palette.textPrimary, fontWeight: "700" }}>
                            {`1 ${cur} → EGP`}
                          </AppText>
                        </Pressable>
                      )
                    })}
                  </View>

                  <TextInput
                    value={rateValueText}
                    onChangeText={setRateValueText}
                    keyboardType="decimal-pad"
                    placeholder={ar ? "سعر الجنيه مقابل 1 وحدة (مثال: 50.25)" : "EGP per 1 unit (e.g. 50.25)"}
                    placeholderTextColor={palette.textTertiary}
                    style={[styles.input, { backgroundColor: palette.surface, borderColor: palette.borderStrong, color: palette.textPrimary, textAlign: "left" }]}
                  />
                  <TextInput
                    value={rateEffectiveDate}
                    onChangeText={setRateEffectiveDate}
                    placeholder="2026-12-20"
                    placeholderTextColor={palette.textTertiary}
                    style={[styles.input, { backgroundColor: palette.surface, borderColor: palette.borderStrong, color: palette.textPrimary, textAlign: "left" }]}
                  />
                  <TextInput
                    value={rateSource}
                    onChangeText={setRateSource}
                    placeholder={ar ? "المصدر الرسمي (نافذة / مصلحة الجمارك)" : "Official source (Nafeza / Customs)"}
                    placeholderTextColor={palette.textTertiary}
                    style={[styles.input, { backgroundColor: palette.surface, borderColor: palette.borderStrong, color: palette.textPrimary, textAlign }]}
                  />

                  <Pressable
                    accessibilityRole="button"
                    disabled={rateBusy}
                    onPress={() => void handleAddExchangeRate()}
                    style={[styles.primaryBtn, { backgroundColor: palette.accent }]}
                  >
                    <AppText variant="bodyStrong" locale={locale} resolvedTheme="dark" style={{ color: "#ffffff" }}>
                      {rateBusy ? (ar ? "جاري الحفظ..." : "Saving...") : ar ? "حفظ السعر الجمركي" : "Save Official Rate"}
                    </AppText>
                  </Pressable>
                </View>
              ) : (
                <StateBanner
                  tone="warning"
                  message={
                    ar
                      ? "تعديل جدول أسعار الصرف الجمركي مقتصر على المسؤول المصرح له فقط."
                      : "Adding or editing official customs exchange rates is restricted to authorized administrators."
                  }
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                />
              )}
            </View>
          ) : null}

          {/* ============================================================== */}
          {/* MODULE 4B: 3-STEP MONTH CLOSE & RECONCILIATION (TASK 124)      */}
          {/* ============================================================== */}
          {view === "close_month" && statementData ? (
            <View style={styles.sectionGap}>
              {/* 3 Visual Steps */}
              <View style={[styles.stepperRow, { flexDirection: rowDirection }]}>
                {(
                  [
                    { n: 1, ar: "1. الأرصدة", en: "1. Balances" },
                    { n: 2, ar: "2. المطابقة", en: "2. Reconcile" },
                    { n: 3, ar: "3. التأكيد", en: "3. Confirm" },
                  ] as const
                ).map((s) => {
                  const active = closeStep === s.n
                  const done = closeStep > s.n || statementData.summary.monthStatus === "closed"
                  return (
                    <Pressable
                      key={s.n}
                      onPress={() => {
                        if (statementData.summary.monthStatus !== "closed") setCloseStep(s.n)
                      }}
                      style={[
                        styles.stepPill,
                        {
                          backgroundColor: active ? palette.accent : done ? palette.positiveSoft : palette.surface,
                          borderColor: active ? palette.accent : done ? palette.positive : palette.borderStrong,
                        },
                      ]}
                    >
                      <AppText
                        variant="caption"
                        locale={locale}
                        resolvedTheme={resolvedTheme}
                        style={{
                          color: active ? "#ffffff" : done ? palette.positive : palette.textSecondary,
                          fontWeight: "700",
                          textAlign: "center",
                        }}
                      >
                        {ar ? s.ar : s.en}
                      </AppText>
                    </Pressable>
                  )
                })}
              </View>

              {/* Already Closed Immutable Summary */}
              {statementData.summary.monthStatus === "closed" && statementData.summary.reconciliation ? (
                <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.positive, gap: 10 }]}>
                  <StatusBadge label={ar ? "الشهر مقفل ومعتمد" : "Month Closed & Locked"} tone="positive" locale={locale} resolvedTheme={resolvedTheme} />
                  <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                    {`${statementData.account.name} · ${getMonthLabel(selectedMonth, locale)} · ${statementCurrency}`}
                  </AppText>
                  <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                    {ar
                      ? `الرصيد المحسوب: ${formatAccountingAmount(statementData.summary.closingBalance, statementCurrency)} · رصيد المستندات: ${formatAccountingAmount(statementData.summary.reconciliation.recordedClosingBalance, statementCurrency)} · الفرق: ${formatAccountingAmount(statementData.summary.reconciliation.difference, statementCurrency)}`
                      : `Computed: ${formatAccountingAmount(statementData.summary.closingBalance, statementCurrency)} · Recorded: ${formatAccountingAmount(statementData.summary.reconciliation.recordedClosingBalance, statementCurrency)} · Diff: ${formatAccountingAmount(statementData.summary.reconciliation.difference, statementCurrency)}`}
                  </AppText>
                  {activePermissions.canExportPdf ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => openReportPreview("close_month")}
                      style={[styles.primaryBtn, { backgroundColor: palette.accent }]}
                    >
                      <AppText variant="bodyStrong" locale={locale} resolvedTheme="dark" style={{ color: "#ffffff" }}>
                        {ar ? "معاينة تقرير الشهر المقفل (PDF)" : "Preview Closed Month Report (PDF)"}
                      </AppText>
                    </Pressable>
                  ) : null}
                </View>
              ) : (
                <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border, gap: 12 }]}>
                  {closeError ? (
                    <StateBanner tone="danger" message={closeError} locale={locale} resolvedTheme={resolvedTheme} />
                  ) : null}

                  {/* Step 1: Review Balances */}
                  {closeStep === 1 ? (
                    <>
                      <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                        {ar ? "الخطوة 1: مراجعة أرصدة الشهر قبل الإقفال" : "Step 1: Review Monthly Balances"}
                      </AppText>
                      <View style={[styles.summaryList, { borderColor: palette.border }]}>
                        {[
                          [ar ? "الرصيد الافتتاحي" : "Opening Balance", formatAccountingAmount(statementData.summary.openingBalance, statementCurrency)],
                          [ar ? "إجمالي لنا" : "Total Due to Us", formatAccountingAmount(statementData.summary.totalDueToUs, statementCurrency)],
                          [ar ? "إجمالي علينا" : "Total Due by Us", formatAccountingAmount(statementData.summary.totalDueByUs, statementCurrency)],
                          [ar ? "الرصيد الختامي المحسوب" : "Computed Closing Balance", formatAccountingAmount(statementData.summary.closingBalance, statementCurrency)],
                        ].map(([k, v], idx) => (
                          <View key={k} style={[styles.summaryLine, { flexDirection: rowDirection, borderTopWidth: idx === 0 ? 0 : 1, borderTopColor: palette.border }]}>
                            <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>{k}</AppText>
                            <AppText variant="bodyStrong" tone="primary" locale="en" resolvedTheme={resolvedTheme} latinDigits>{v}</AppText>
                          </View>
                        ))}
                      </View>

                      <Pressable onPress={() => setCloseStep(2)} style={[styles.primaryBtn, { backgroundColor: palette.accent }]}>
                        <AppText variant="bodyStrong" locale={locale} resolvedTheme="dark" style={{ color: "#ffffff" }}>
                          {ar ? "متابعة إلى مطابقة الرصيد" : "Continue to Reconciliation"}
                        </AppText>
                      </Pressable>
                    </>
                  ) : null}

                  {/* Step 2: Reconcile Balance & Direction (Allows verified 0!) */}
                  {closeStep === 2 ? (
                    <>
                      <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                        {ar ? "الرصيد الختامي حسب كشف الحساب أو المستندات" : "Closing Balance from Statement or Records"}
                      </AppText>
                      <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                        {ar
                          ? "أدخل الرصيد الفعلي في نهاية الشهر مع تحديد اتجاهه (لنا / علينا). الصفر قيمة صحيحة بعد التحقق منه."
                          : "Enter the actual end-of-month balance and its direction. Zero (0) is valid after verification."}
                      </AppText>

                      <View style={[styles.segmentedRow, { flexDirection: rowDirection }]}>
                        {(
                          [
                            { id: "due_to_us", ar: "لنا", en: "Due to Us" },
                            { id: "due_by_us", ar: "علينا", en: "Due by Us" },
                            { id: "zero", ar: "صفر (0)", en: "Zero (0)" },
                          ] as const
                        ).map((dir) => {
                          const active = closeDirection === dir.id
                          return (
                            <Pressable
                              key={dir.id}
                              onPress={() => {
                                setCloseDirection(dir.id)
                                if (dir.id === "zero") setCloseRecordedText("0")
                              }}
                              style={[
                                styles.segmentBtn,
                                {
                                  backgroundColor: active ? palette.accent : palette.surface,
                                  borderColor: active ? palette.accent : palette.borderStrong,
                                },
                              ]}
                            >
                              <AppText variant="caption" locale={locale} resolvedTheme={resolvedTheme} style={{ color: active ? "#ffffff" : palette.textPrimary, fontWeight: "700" }}>
                                {ar ? dir.ar : dir.en}
                              </AppText>
                            </Pressable>
                          )
                        })}
                      </View>

                      {closeDirection !== "zero" ? (
                        <TextInput
                          value={closeRecordedText}
                          onChangeText={setCloseRecordedText}
                          keyboardType="decimal-pad"
                          placeholder="0"
                          placeholderTextColor={palette.textTertiary}
                          style={[styles.input, { backgroundColor: palette.surface, borderColor: palette.borderStrong, color: palette.textPrimary, textAlign: "left" }]}
                        />
                      ) : null}

                      {(closeDirection === "zero" || closeRecordedText.trim() === "0") ? (
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => setCloseZeroConfirmed((v) => !v)}
                          style={[
                            styles.rowBetween,
                            {
                              flexDirection: rowDirection,
                              padding: 12,
                              borderRadius: RADIUS.md,
                              borderWidth: 1,
                              borderColor: closeZeroConfirmed ? palette.positive : palette.warning,
                              backgroundColor: closeZeroConfirmed ? palette.positiveSoft : palette.warningSoft,
                            },
                          ]}
                        >
                          <AppText variant="caption" tone="primary" locale={locale} resolvedTheme={resolvedTheme} style={{ flex: 1 }} align={textAlign}>
                            {ar ? "أؤكد أن الرصيد الختامي الفعلي هو صفر بعد مراجعة المستندات." : "I confirm the verified actual closing balance is zero (0)."}
                          </AppText>
                          <AppIcon name={closeZeroConfirmed ? "check-circle" : "clock"} size={18} color={closeZeroConfirmed ? palette.positive : palette.warning} />
                        </Pressable>
                      ) : null}

                      {/* Live Difference Card */}
                      <View
                        style={[
                          styles.fxBox,
                          {
                            backgroundColor: closeReconciliation.matched ? palette.positiveSoft : palette.warningSoft,
                            borderColor: closeReconciliation.matched ? palette.positive : palette.warning,
                            gap: 4,
                          },
                        ]}
                      >
                        <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                          {ar ? "فرق المطابقة" : "Reconciliation Difference"}
                        </AppText>
                        <AppText variant="title" locale="en" resolvedTheme={resolvedTheme} latinDigits align={textAlign} style={{ color: closeReconciliation.matched ? palette.positive : palette.warning }}>
                          {formatAccountingAmount(closeReconciliation.difference, statementCurrency)}
                        </AppText>
                        <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                          {closeReconciliation.matched
                            ? ar ? "الأرصدة متطابقة تمامًا — جاهز للمراجعة النهائية." : "Balances match exactly — ready for final review."
                            : ar ? "يوجد فرق — راجع الحركات أو عدّل الرصيد المدخل قبل التأكيد." : "Variance detected — review entries or adjust recorded balance."}
                        </AppText>
                      </View>

                      <Pressable
                        disabled={!closeReconciliation.valid}
                        onPress={() => setCloseStep(3)}
                        style={[
                          styles.primaryBtn,
                          { backgroundColor: closeReconciliation.valid ? palette.accent : palette.muted },
                        ]}
                      >
                        <AppText variant="bodyStrong" locale={locale} resolvedTheme="dark" style={{ color: "#ffffff" }}>
                          {ar ? "متابعة إلى المراجعة والتأكيد" : "Continue to Review & Confirm"}
                        </AppText>
                      </Pressable>
                    </>
                  ) : null}

                  {/* Step 3: Final Review & Confirm */}
                  {closeStep === 3 ? (
                    <>
                      <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                        {ar ? "الخطوة 3: مراجعة وتأكيد إقفال الشهر" : "Step 3: Review & Confirm Month Close"}
                      </AppText>
                      <View style={[styles.summaryList, { borderColor: palette.border }]}>
                        {[
                          [ar ? "الرصيد المحسوب" : "Computed Balance", formatAccountingAmount(closeReconciliation.computedClosingBalance, statementCurrency)],
                          [ar ? "رصيد المستندات" : "Recorded Balance", formatAccountingAmount(closeReconciliation.signedEnteredBalance, statementCurrency)],
                          [ar ? "الفرق" : "Difference", formatAccountingAmount(closeReconciliation.difference, statementCurrency)],
                        ].map(([k, v], idx) => (
                          <View key={k} style={[styles.summaryLine, { flexDirection: rowDirection, borderTopWidth: idx === 0 ? 0 : 1, borderTopColor: palette.border }]}>
                            <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>{k}</AppText>
                            <AppText variant="bodyStrong" tone="primary" locale="en" resolvedTheme={resolvedTheme} latinDigits>{v}</AppText>
                          </View>
                        ))}
                      </View>
                      <AppText variant="caption" tone="warning" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                        {ar
                          ? "بعد تأكيد الإقفال يُغلق الشهر ضد إضافة حركات جديدة بهذه العملة، ويظل التقرير متاحًا للمعاينة والطباعة والتنزيل."
                          : "Confirming locks this month against new entries in this currency while keeping the report available for preview, print & download."}
                      </AppText>
                      <Pressable
                        accessibilityRole="button"
                        disabled={closeBusy || !closeReconciliation.valid}
                        onPress={() => void handleConfirmCloseMonth()}
                        style={[styles.primaryBtn, { backgroundColor: palette.accent }]}
                      >
                        <AppText variant="bodyStrong" locale={locale} resolvedTheme="dark" style={{ color: "#ffffff" }}>
                          {closeBusy ? (ar ? "جاري الإقفال..." : "Closing...") : ar ? "تأكيد إقفال الشهر" : "Confirm Month Close"}
                        </AppText>
                      </Pressable>
                    </>
                  ) : null}

                  {/* Preview Monthly Report — ALWAYS available BEFORE and AFTER close without mutating status! */}
                  {activePermissions.canExportPdf ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => openReportPreview("close_month")}
                      style={[styles.secondaryBtn, { flexDirection: rowDirection, backgroundColor: palette.surface, borderColor: palette.borderStrong }]}
                    >
                      <AppIcon name="eye" size={17} color={palette.textPrimary} />
                      <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                        {ar ? "معاينة تقرير الشهر (قبل الإقفال)" : "Preview Monthly Report (Pre-Close)"}
                      </AppText>
                    </Pressable>
                  ) : null}
                </View>
              )}
            </View>
          ) : null}

          {/* ============================================================== */}
          {/* MODULE 4C: IN-APP ENGLISH A4 PDF DOCUMENT PREVIEW (TASK 121)   */}
          {/* ============================================================== */}
          {view === "preview_pdf" ? (
            <View style={styles.sectionGap}>
              {/* Localized Action Bar (Print / Download / Multi-page 120-row test on web) */}
              <View style={[styles.actionsWrap, { flexDirection: rowDirection }]}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => void handlePrintOrDownloadPdf("print")}
                  style={[styles.actionChipPrimary, { backgroundColor: palette.accent }]}
                >
                  <AppIcon name="invoice" size={16} color="#ffffff" />
                  <AppText variant="caption" locale={locale} resolvedTheme="dark" style={{ color: "#ffffff", fontWeight: "700" }}>
                    {ar ? "طباعة" : "Print"}
                  </AppText>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => void handlePrintOrDownloadPdf("download")}
                  style={[styles.actionChip, { backgroundColor: palette.card, borderColor: palette.borderStrong }]}
                >
                  <AppIcon name="share" size={16} color={palette.textPrimary} />
                  <AppText variant="caption" tone="primary" locale={locale} resolvedTheme={resolvedTheme} style={{ fontWeight: "600" }}>
                    {ar ? "تنزيل PDF" : "Download PDF"}
                  </AppText>
                </Pressable>
                {isWebPreview && !carrierPreviewMeta ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setMultiPageDemo((v) => !v)}
                    style={[
                      styles.actionChip,
                      {
                        backgroundColor: multiPageDemo ? palette.accentSoft : palette.card,
                        borderColor: multiPageDemo ? palette.accent : palette.borderStrong,
                      },
                    ]}
                  >
                    <AppText variant="caption" locale={locale} resolvedTheme={resolvedTheme} style={{ color: multiPageDemo ? palette.accent : palette.textPrimary, fontWeight: "700" }}>
                      {multiPageDemo ? (ar ? "120 حركة (مفعّل)" : "120 Rows (ON)") : ar ? "اختبار تعدد الصفحات (120)" : "Test Multi-Page (120)"}
                    </AppText>
                  </Pressable>
                ) : null}
              </View>

              {/* Carrier Invoice PDF Preview OR Official English NileLink A4 Report */}
              {carrierPreviewMeta ? (
                <View style={styles.paperSheet}>
                  <View style={styles.paperBrandRow}>
                    <View style={styles.paperLogoMark}>
                      <AppText variant="caption" locale="en" resolvedTheme="dark" style={{ color: "#ffffff", fontWeight: "700" }}>
                        NL
                      </AppText>
                    </View>
                    <View>
                      <AppText variant="bodyStrong" locale="en" resolvedTheme="light" style={{ color: "#161616" }}>
                        CARRIER INVOICE ATTACHMENT
                      </AppText>
                      <AppText variant="caption" locale="en" resolvedTheme="light" style={{ color: "#4a4540" }}>
                        Original PDF Document · Unaltered Source Format
                      </AppText>
                    </View>
                  </View>
                  <View style={styles.paperDivider} />
                  <AppText variant="bodyStrong" locale="en" resolvedTheme="light" style={{ color: "#161616" }}>
                    {carrierPreviewMeta.fileName}
                  </AppText>
                  <AppText variant="caption" locale="en" resolvedTheme="light" style={{ color: "#4a4540", marginTop: 4 }}>
                    {`MIME: ${carrierPreviewMeta.mimeType} · Size: ${Math.round(carrierPreviewMeta.sizeBytes / 1024)} KB`}
                  </AppText>
                </View>
              ) : englishReportModel ? (
                <View style={styles.paperSheet}>
                  {/* Official English NileLink Logistics Header Lockup (ALWAYS English LTR on White!) */}
                  <View style={styles.paperTopRule} />
                  <View style={styles.paperBrandRow}>
                    <View style={styles.paperLogoMark}>
                      <AppText variant="caption" locale="en" resolvedTheme="dark" style={{ color: "#ffffff", fontWeight: "700" }}>
                        NL
                      </AppText>
                    </View>
                    <View style={{ flex: 1 }}>
                      <AppText variant="bodyStrong" locale="en" resolvedTheme="light" style={{ color: "#161616", letterSpacing: 0.6 }}>
                        NILELINK LOGISTICS
                      </AppText>
                      <AppText variant="caption" locale="en" resolvedTheme="light" style={{ color: "#4a4540" }}>
                        {englishReportModel.titleEn}
                      </AppText>
                    </View>
                    <View style={{ alignItems: "flex-end" }}>
                      <AppText variant="caption" locale="en" resolvedTheme="light" latinDigits style={{ color: "#4a4540" }}>
                        {`Generated: ${englishReportModel.generatedDateDMY}`}
                      </AppText>
                      <AppText
                        variant="caption"
                        locale="en"
                        resolvedTheme="light"
                        style={{ color: englishReportModel.monthStatus === "closed" ? "#2f6b45" : "#a4492a", fontWeight: "700" }}
                      >
                        {`Status: ${englishReportModel.monthStatus === "closed" ? "CLOSED" : "OPEN"}`}
                      </AppText>
                    </View>
                  </View>

                  <View style={styles.paperDivider} />

                  {/* Account Identity */}
                  <View style={{ gap: 2 }}>
                    <AppText variant="bodyStrong" locale="en" resolvedTheme="light" style={{ color: "#161616" }}>
                      {englishReportModel.accountDisplayName}
                    </AppText>
                    <AppText variant="caption" locale="en" resolvedTheme="light" latinDigits style={{ color: "#4a4540" }}>
                      {`${englishReportModel.categoryLabelEn} · ${englishReportModel.monthLabelEn} (${englishReportModel.monthKey}) · Currency: ${englishReportModel.currency}`}
                    </AppText>
                    <AppText variant="caption" locale="en" resolvedTheme="light" latinDigits style={{ color: "#2f6b45" }}>
                      {`Full Month Scope (${englishReportModel.fullMonthEntriesCount} entries · Est. ${englishReportModel.estimatedPageCount} A4 page${englishReportModel.estimatedPageCount > 1 ? "s" : ""})`}
                    </AppText>
                  </View>

                  {/* Summary Totals Block */}
                  <View style={styles.paperSummaryBox}>
                    {[
                      ["Opening Balance", formatAccountingAmount(englishReportModel.summary.openingBalance, englishReportModel.currency)],
                      ["Total Due to Us", formatAccountingAmount(englishReportModel.summary.totalDueToUs, englishReportModel.currency)],
                      ["Total Due by Us", formatAccountingAmount(englishReportModel.summary.totalDueByUs, englishReportModel.currency)],
                      ["Total Received", formatAccountingAmount(englishReportModel.summary.totalReceived, englishReportModel.currency)],
                      ["Total Paid", formatAccountingAmount(englishReportModel.summary.totalPaid, englishReportModel.currency)],
                      ["Closing Balance", formatAccountingAmount(englishReportModel.summary.closingBalance, englishReportModel.currency)],
                    ].map(([label, val]) => (
                      <View key={label} style={styles.paperLine}>
                        <AppText variant="caption" locale="en" resolvedTheme="light" style={{ color: "#4a4540" }}>{label}</AppText>
                        <AppText variant="caption" locale="en" resolvedTheme="light" latinDigits style={{ color: "#161616", fontWeight: "700" }}>{val}</AppText>
                      </View>
                    ))}
                    {englishReportModel.summary.reconciliation ? (
                      <View style={[styles.paperLine, { borderTopWidth: 1, borderTopColor: "#a4492a", marginTop: 4, paddingTop: 6 }]}>
                        <AppText variant="caption" locale="en" resolvedTheme="light" style={{ color: "#a4492a", fontWeight: "700" }}>
                          Reconciliation / Difference
                        </AppText>
                        <AppText variant="caption" locale="en" resolvedTheme="light" latinDigits style={{ color: "#161616", fontWeight: "700" }}>
                          {`${formatAccountingAmount(englishReportModel.summary.reconciliation.recordedClosingBalance, englishReportModel.currency)} (Diff ${formatAccountingAmount(englishReportModel.summary.reconciliation.difference, englishReportModel.currency)})`}
                        </AppText>
                      </View>
                    ) : null}
                  </View>

                  {/* Separated Other Currencies */}
                  {englishReportModel.otherCurrencies.length > 0 ? (
                    <View style={styles.paperOtherCur}>
                      <AppText variant="caption" locale="en" resolvedTheme="light" style={{ color: "#4a4540", fontWeight: "700" }}>
                        OTHER CURRENCIES (SEPARATED):
                      </AppText>
                      {englishReportModel.otherCurrencies.map((oc) => (
                        <AppText key={oc.currency} variant="caption" locale="en" resolvedTheme="light" latinDigits style={{ color: "#4a4540" }}>
                          {`${oc.currency}: Opening ${formatAccountingAmount(oc.openingBalance)} · Closing ${formatAccountingAmount(oc.closingBalance)}`}
                        </AppText>
                      ))}
                    </View>
                  ) : null}

                  {/* Table Header + Rows (showing repeated page header marker when multi-page!) */}
                  <View style={styles.paperTableHeader}>
                    <AppText variant="caption" locale="en" resolvedTheme="dark" style={{ color: "#fbf9f5", width: 66 }}>Date</AppText>
                    <AppText variant="caption" locale="en" resolvedTheme="dark" style={{ color: "#fbf9f5", flex: 1 }}>Type & Ref</AppText>
                    <AppText variant="caption" locale="en" resolvedTheme="dark" style={{ color: "#fbf9f5", width: 78, textAlign: "right" }}>Amount</AppText>
                  </View>

                  {englishReportModel.entries.slice(0, multiPageDemo ? 32 : 50).map((row, idx) => (
                    <React.Fragment key={row.id}>
                      {multiPageDemo && idx === 24 ? (
                        <>
                          <View style={styles.paperPageBreak}>
                            <AppText variant="caption" locale="en" resolvedTheme="light" style={{ color: "#a4492a", fontWeight: "700" }}>
                              {`Page 2 of ${englishReportModel.estimatedPageCount} — Repeated Table Header`}
                            </AppText>
                          </View>
                          <View style={styles.paperTableHeader}>
                            <AppText variant="caption" locale="en" resolvedTheme="dark" style={{ color: "#fbf9f5", width: 66 }}>Date</AppText>
                            <AppText variant="caption" locale="en" resolvedTheme="dark" style={{ color: "#fbf9f5", flex: 1 }}>Type & Ref</AppText>
                            <AppText variant="caption" locale="en" resolvedTheme="dark" style={{ color: "#fbf9f5", width: 78, textAlign: "right" }}>Amount</AppText>
                          </View>
                        </>
                      ) : null}
                      <View style={[styles.paperTableRow, { backgroundColor: idx % 2 === 1 ? "#fbf9f5" : "#ffffff" }]}>
                        <AppText variant="caption" locale="en" resolvedTheme="light" latinDigits style={{ color: "#4a4540", width: 66 }}>
                          {row.dateDMY}
                        </AppText>
                        <View style={{ flex: 1 }}>
                          <AppText variant="caption" locale="en" resolvedTheme="light" style={{ color: "#161616", fontWeight: "600" }}>
                            {`${row.typeLabelEn}${row.reference !== "-" ? ` · ${row.reference}` : ""}`}
                          </AppText>
                          {row.customsNote ? (
                            <AppText variant="caption" locale="en" resolvedTheme="light" style={{ color: "#4a4540", fontSize: 10 }}>
                              {row.customsNote}
                            </AppText>
                          ) : null}
                        </View>
                        <AppText
                          variant="caption"
                          locale="en"
                          resolvedTheme="light"
                          latinDigits
                          style={{ color: row.direction === "due_to_us" ? "#2f6b45" : "#9e2b25", fontWeight: "700", width: 78, textAlign: "right" }}
                        >
                          {row.amountFormatted}
                        </AppText>
                      </View>
                    </React.Fragment>
                  ))}

                  {multiPageDemo && englishReportModel.entries.length > 32 ? (
                    <AppText variant="caption" locale="en" resolvedTheme="light" latinDigits style={{ color: "#4a4540", textAlign: "center", marginTop: 8 }}>
                      {`+ ${englishReportModel.entries.length - 32} additional entries across pages 2–${englishReportModel.estimatedPageCount} in exported A4 PDF.`}
                    </AppText>
                  ) : null}
                </View>
              ) : null}
            </View>
          ) : null}
        </ScrollView>
      )}

      {/* ================================================================== */}
      {/* BOTTOM SHEET: STATEMENT FILTERS (PRESERVED AFTER PDF PREVIEW!)     */}
      {/* ================================================================== */}
      <BottomSheet
        visible={filterSheetVisible}
        title={ar ? "تصفية كشف الحساب" : "Filter Statement"}
        onClose={() => setFilterSheetVisible(false)}
        locale={locale}
        resolvedTheme={resolvedTheme}
      >
        <View style={{ gap: 12 }}>
          <TextInput
            value={statementFilters.query}
            onChangeText={(q) => setStatementFilters((p) => ({ ...p, query: q }))}
            placeholder={ar ? "بحث في المرجع أو البيان أو النوع المخصص..." : "Search reference, notes or custom type..."}
            placeholderTextColor={palette.textTertiary}
            style={[styles.input, { backgroundColor: palette.surface, borderColor: palette.borderStrong, color: palette.textPrimary, textAlign }]}
          />

          <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
            {ar ? "الاتجاه" : "Direction"}
          </AppText>
          <View style={[styles.segmentedRow, { flexDirection: rowDirection }]}>
            {(
              [
                { id: "all", ar: "الكل", en: "All" },
                { id: "due_to_us", ar: "لنا", en: "Due to Us" },
                { id: "due_by_us", ar: "علينا", en: "Due by Us" },
              ] as const
            ).map((d) => {
              const active = statementFilters.direction === d.id
              return (
                <Pressable
                  key={d.id}
                  onPress={() => setStatementFilters((p) => ({ ...p, direction: d.id }))}
                  style={[
                    styles.segmentBtn,
                    {
                      backgroundColor: active ? palette.accent : palette.surface,
                      borderColor: active ? palette.accent : palette.borderStrong,
                    },
                  ]}
                >
                  <AppText variant="caption" locale={locale} resolvedTheme={resolvedTheme} style={{ color: active ? "#ffffff" : palette.textPrimary, fontWeight: "700" }}>
                    {ar ? d.ar : d.en}
                  </AppText>
                </Pressable>
              )
            })}
          </View>

          <View style={[styles.kpiGrid, { flexDirection: rowDirection }]}>
            <Pressable
              onPress={() => {
                setStatementFilters({ type: "all", direction: "all", query: "" })
                setFilterSheetVisible(false)
              }}
              style={[styles.secondaryBtn, { flex: 1, backgroundColor: palette.surface, borderColor: palette.borderStrong }]}
            >
              <AppText variant="caption" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                {ar ? "مسح الفلاتر" : "Reset"}
              </AppText>
            </Pressable>
            <Pressable
              onPress={() => setFilterSheetVisible(false)}
              style={[styles.primaryBtn, { flex: 1, backgroundColor: palette.accent }]}
            >
              <AppText variant="caption" locale={locale} resolvedTheme="dark" style={{ color: "#ffffff", fontWeight: "700" }}>
                {ar ? "تطبيق" : "Apply"}
              </AppText>
            </Pressable>
          </View>
        </View>
      </BottomSheet>

      {/* ================================================================== */}
      {/* BOTTOM SHEET: TRANSACTION DETAILS & CARRIER PDF VIEWER             */}
      {/* ================================================================== */}
      <BottomSheet
        visible={detailEntry !== null}
        title={detailEntry ? getEntryKindLabel(detailEntry, locale) : ""}
        onClose={() => setDetailEntry(null)}
        locale={locale}
        resolvedTheme={resolvedTheme}
      >
        {detailEntry ? (
          <View style={{ gap: 10 }}>
            <View style={[styles.summaryList, { borderColor: palette.border }]}>
              {[
                [ar ? "التاريخ" : "Date", formatAccountingDateDMY(detailEntry.entryDate)],
                [ar ? "المبلغ" : "Amount", formatAccountingAmount(detailEntry.amount, detailEntry.currency)],
                [ar ? "الاتجاه" : "Direction", detailEntry.direction === "due_to_us" ? (ar ? "لنا" : "Due to Us") : ar ? "علينا" : "Due by Us"],
                [ar ? "المرجع" : "Reference", detailEntry.reference || "-"],
                ...(detailEntry.shipmentId ? [[ar ? "الشحنة" : "Shipment", detailEntry.shipmentId]] : []),
                ...(detailEntry.description ? [[ar ? "البيان" : "Description", detailEntry.description]] : []),
              ].map(([k, v], idx) => (
                <View key={k} style={[styles.summaryLine, { flexDirection: rowDirection, borderTopWidth: idx === 0 ? 0 : 1, borderTopColor: palette.border }]}>
                  <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>{k}</AppText>
                  <AppText variant="caption" tone="primary" locale={locale} resolvedTheme={resolvedTheme} style={{ fontWeight: "700" }}>{v}</AppText>
                </View>
              ))}
            </View>

            {detailEntry.customsConversion ? (
              <View style={[styles.fxBox, { backgroundColor: palette.positiveSoft, borderColor: palette.positive, gap: 4 }]}>
                <AppText variant="caption" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign} style={{ fontWeight: "700" }}>
                  {ar ? "تفاصيل التحويل بسعر الصرف الجمركي (محفوظة مع الحركة)" : "Locked Official Customs FX Details"}
                </AppText>
                <AppText variant="caption" locale="en" resolvedTheme={resolvedTheme} latinDigits align={textAlign} style={{ color: palette.positive }}>
                  {`${formatAccountingAmount(detailEntry.customsConversion.originalAmount, detailEntry.customsConversion.originalCurrency)} × ${detailEntry.customsConversion.rate} = ${formatAccountingAmount(detailEntry.customsConversion.convertedAmount, "EGP")}`}
                </AppText>
                <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                  {`${formatAccountingDateDMY(detailEntry.customsConversion.effectiveDate)} · ${detailEntry.customsConversion.source}`}
                </AppText>
              </View>
            ) : null}

            {detailEntry.carrierPdf ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  const pdf = detailEntry.carrierPdf!
                  setDetailEntry(null)
                  setCarrierPreviewMeta(pdf)
                  setPreviewReturnView("statement")
                  setView("preview_pdf")
                }}
                style={[styles.primaryBtn, { backgroundColor: palette.accent }]}
              >
                <AppText variant="bodyStrong" locale={locale} resolvedTheme="dark" style={{ color: "#ffffff" }}>
                  {ar ? `معاينة فاتورة الناقل (${detailEntry.carrierPdf.fileName})` : `Preview Carrier PDF (${detailEntry.carrierPdf.fileName})`}
                </AppText>
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </BottomSheet>

      {/* ================================================================== */}
      {/* BOTTOM SHEET: ADMIN CREATE ACCOUNT WITH DEALING CURRENCY           */}
      {/* ================================================================== */}
      <BottomSheet
        visible={createAccountVisible}
        title={ar ? "إضافة حساب جديد" : "Create Account"}
        onClose={() => setCreateAccountVisible(false)}
        locale={locale}
        resolvedTheme={resolvedTheme}
      >
        <View style={{ gap: 10 }}>
          {newAccError ? <StateBanner tone="danger" message={newAccError} locale={locale} resolvedTheme={resolvedTheme} /> : null}
          <TextInput
            value={newAccName}
            onChangeText={setNewAccName}
            placeholder={ar ? "اسم الجهة بالعربية أو الاسم الرسمي *" : "Account Name *"}
            placeholderTextColor={palette.textTertiary}
            style={[styles.input, { backgroundColor: palette.surface, borderColor: palette.borderStrong, color: palette.textPrimary, textAlign }]}
          />
          <TextInput
            value={newAccNameEn}
            onChangeText={setNewAccNameEn}
            placeholder={ar ? "الاسم بالإنجليزية للمطبوعات (اختياري)" : "English Name for Print/PDF (optional)"}
            placeholderTextColor={palette.textTertiary}
            style={[styles.input, { backgroundColor: palette.surface, borderColor: palette.borderStrong, color: palette.textPrimary, textAlign: "left" }]}
          />
          <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
            {ar ? "عملة التعامل *" : "Dealing Currency *"}
          </AppText>
          <View style={[styles.segmentedRow, { flexDirection: rowDirection }]}>
            {ACCOUNTING_CURRENCIES.map((cur) => {
              const active = newAccCurrency === cur
              return (
                <Pressable
                  key={cur}
                  onPress={() => setNewAccCurrency(cur)}
                  style={[
                    styles.segmentBtn,
                    {
                      backgroundColor: active ? palette.accent : palette.surface,
                      borderColor: active ? palette.accent : palette.borderStrong,
                    },
                  ]}
                >
                  <AppText variant="caption" locale="en" resolvedTheme={resolvedTheme} style={{ color: active ? "#ffffff" : palette.textPrimary, fontWeight: "700" }}>
                    {cur}
                  </AppText>
                </Pressable>
              )
            })}
          </View>
          <TextInput
            value={newAccOpeningText}
            onChangeText={setNewAccOpeningText}
            keyboardType="decimal-pad"
            placeholder={ar ? "الرصيد الافتتاحي (0)" : "Opening Balance (0)"}
            placeholderTextColor={palette.textTertiary}
            style={[styles.input, { backgroundColor: palette.surface, borderColor: palette.borderStrong, color: palette.textPrimary, textAlign: "left" }]}
          />
          <Pressable
            accessibilityRole="button"
            disabled={newAccBusy}
            onPress={() => void handleCreateAccount()}
            style={[styles.primaryBtn, { backgroundColor: palette.accent }]}
          >
            <AppText variant="bodyStrong" locale={locale} resolvedTheme="dark" style={{ color: "#ffffff" }}>
              {newAccBusy ? (ar ? "جاري الإنشاء..." : "Creating...") : ar ? "حفظ الحساب" : "Save Account"}
            </AppText>
          </Pressable>
        </View>
      </BottomSheet>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: LAYOUT.screenPadding,
    paddingVertical: 12,
    borderBottomWidth: 1,
    gap: 10,
  },
  headerActions: { alignItems: "center", gap: 8 },
  iconButton: {
    minWidth: 44,
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 10,
  },
  previewRoleBar: { maxHeight: 48, borderBottomWidth: 1 },
  previewRoleStrip: { paddingHorizontal: LAYOUT.screenPadding, paddingVertical: 8, gap: 8, alignItems: "center" },
  centerWrap: { flex: 1, justifyContent: "center", padding: LAYOUT.screenPadding },
  scrollContent: { padding: LAYOUT.screenPadding, paddingBottom: 40, gap: 14 },
  sectionGap: { gap: 12 },
  card: { borderRadius: RADIUS.lg, borderWidth: 1, padding: 14 },
  heroCard: { borderRadius: RADIUS.xl, padding: 18 },
  rowCard: {
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    padding: 14,
    alignItems: "center",
    gap: 12,
    minHeight: 68,
  },
  rowBetween: { alignItems: "center", justifyContent: "space-between", gap: 10 },
  kpiGrid: { gap: 10 },
  kpiCard: { flex: 1, borderRadius: RADIUS.lg, borderWidth: 1, padding: 14 },
  circleIcon: { width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  pillRow: { gap: 8, alignItems: "center" },
  chip: {
    minHeight: 36,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  segmentedRow: { gap: 8 },
  segmentBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
  },
  currencyTabBtn: {
    flex: 1,
    minHeight: 54,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 6,
    gap: 2,
  },
  currencyPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
  },
  searchBox: {
    minHeight: 46,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    paddingHorizontal: 12,
    alignItems: "center",
    gap: 8,
  },
  searchInput: { flex: 1, fontSize: 14, paddingVertical: 8 },
  inlinePrimaryBtn: {
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: RADIUS.md,
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  actionsWrap: { flexWrap: "wrap", gap: 8 },
  actionChipPrimary: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: RADIUS.md,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  actionChip: {
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  input: {
    minHeight: 48,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  fxBox: { borderRadius: RADIUS.md, borderWidth: 1, padding: 12 },
  primaryBtn: {
    minHeight: LAYOUT.buttonHeight,
    borderRadius: LAYOUT.buttonRadius,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  secondaryBtn: {
    minHeight: 48,
    borderRadius: LAYOUT.buttonRadius,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 14,
    gap: 8,
  },
  stepperRow: { gap: 6 },
  stepPill: {
    flex: 1,
    minHeight: 42,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 6,
  },
  summaryList: { borderWidth: 1, borderRadius: RADIUS.md, overflow: "hidden" },
  summaryLine: { paddingHorizontal: 12, paddingVertical: 10, justifyContent: "space-between", alignItems: "center" },
  paperSheet: {
    backgroundColor: "#ffffff",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#d8d0c3",
    padding: 16,
    gap: 10,
  },
  paperTopRule: { height: 4, backgroundColor: "#a4492a", borderRadius: 2 },
  paperBrandRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  paperLogoMark: {
    width: 34,
    height: 34,
    borderRadius: 9,
    backgroundColor: "#a4492a",
    alignItems: "center",
    justifyContent: "center",
  },
  paperDivider: { height: 1, backgroundColor: "#e6e0d5" },
  paperSummaryBox: {
    backgroundColor: "#fbf9f5",
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#e6e0d5",
    padding: 10,
    gap: 4,
  },
  paperLine: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  paperOtherCur: {
    backgroundColor: "#f2eee6",
    borderRadius: 8,
    padding: 8,
    gap: 2,
  },
  paperTableHeader: {
    flexDirection: "row",
    backgroundColor: "#161616",
    paddingHorizontal: 8,
    paddingVertical: 7,
    borderRadius: 6,
    gap: 6,
  },
  paperTableRow: {
    flexDirection: "row",
    paddingHorizontal: 8,
    paddingVertical: 7,
    borderBottomWidth: 1,
    borderBottomColor: "#e6e0d5",
    gap: 6,
  },
  paperPageBreak: {
    marginTop: 8,
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderTopWidth: 2,
    borderTopColor: "#a4492a",
    backgroundColor: "#f2e2d9",
    borderRadius: 4,
  },
})
