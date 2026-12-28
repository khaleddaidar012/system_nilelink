import assert from "node:assert/strict"
import { test } from "node:test"
import {
  buildEnglishMonthlyReportModel,
  computeCustomsConversionPreview,
  computeIsolatedOverview,
  computeIsolatedStatement,
  computeMonthCloseReconciliation,
  createIsolatedAccountingDataset,
  filterStatementEntries,
  formatAccountingAmount,
  formatAccountingDateDMY,
  getPermissionsForRolePreset,
  validateAccountingEntryDraft,
} from "../src/staff/teamAccountingCore.ts"
import {
  canAccessRoute,
  parseDeepLinkDestination,
} from "../src/navigation/routingCore.ts"

test("MOB-042 formatting: DD/MM/YYYY dates and suppressing .00 ONLY on integers", () => {
  assert.equal(formatAccountingDateDMY("2026-12-05"), "05/12/2026")
  assert.equal(formatAccountingDateDMY("2026-01-09T14:30:00Z"), "09/01/2026")

  assert.equal(formatAccountingAmount(25000, "EGP"), "25,000 EGP")
  assert.equal(formatAccountingAmount(0, "USD"), "0 USD")
  assert.equal(formatAccountingAmount(1250.5, "EGP"), "1,250.50 EGP")
  assert.equal(formatAccountingAmount(4250.25, "EUR"), "4,250.25 EUR")
  assert.equal(formatAccountingAmount(-9000, "EGP"), "-9,000 EGP")
})

test("MOB-042 currency separation: EGP, USD, and EUR balances are never summed together", () => {
  const dataset = createIsolatedAccountingDataset()
  const adminPerms = getPermissionsForRolePreset("super_admin")

  const stmtEgp = computeIsolatedStatement(dataset, "acc-supplier-01", "2026-12", "EGP", adminPerms)
  const stmtUsd = computeIsolatedStatement(dataset, "acc-supplier-01", "2026-12", "USD", adminPerms)
  assert.ok(stmtEgp && stmtUsd)

  // Supplier opening EGP 1250 + 25000 - 9000 - 6000 = 11250 EGP
  assert.equal(stmtEgp.summary.openingBalance, 1250)
  assert.equal(stmtEgp.summary.closingBalance, 11250)
  // Supplier opening USD 150 + 2500 = 2650 USD (completely separate from EGP!)
  assert.equal(stmtUsd.summary.openingBalance, 150)
  assert.equal(stmtUsd.summary.closingBalance, 2650)
  assert.equal(stmtEgp.currencyBalances.USD.closingBalance, 2650)
  assert.equal(stmtEgp.currencyBalances.EGP.closingBalance, 11250)

  const ovEgp = computeIsolatedOverview(dataset, "2026-12", "EGP", adminPerms)
  const ovUsd = computeIsolatedOverview(dataset, "2026-12", "USD", adminPerms)
  assert.equal(ovEgp.currency, "EGP")
  assert.equal(ovUsd.currency, "USD")
  assert.notEqual(ovEgp.summary.netBalance, ovUsd.summary.netBalance)
})

test("MOB-042 Task 122: broker entry requires ONLY type, amount, date; custom type requires name & class", () => {
  const dataset = createIsolatedAccountingDataset()

  // Valid broker expense with ALL optional fields empty
  const validSimple = validateAccountingEntryDraft(
    {
      category: "brokers",
      entryKind: "expense",
      customTypeName: "",
      brokerClass: "expense",
      direction: "due_by_us",
      amountText: "3500.50",
      currency: "EGP",
      entryDate: "2026-12-18",
      reference: "",
      shipmentId: "",
      driveDocumentId: "",
      description: "",
      applyCustomsConversion: false,
      carrierPdf: null,
    },
    dataset.rates,
    false,
  )
  assert.equal(validSimple.valid, true)
  assert.equal(validSimple.parsedAmount, 3500.5)

  // Missing custom type name rejected
  const missingCustomName = validateAccountingEntryDraft(
    {
      category: "brokers",
      entryKind: "custom",
      customTypeName: " ",
      brokerClass: "expense",
      direction: "due_by_us",
      amountText: "1000",
      currency: "EGP",
      entryDate: "2026-12-18",
      reference: "",
      shipmentId: "",
      driveDocumentId: "",
      description: "",
      applyCustomsConversion: false,
      carrierPdf: null,
    },
    dataset.rates,
    false,
  )
  assert.equal(missingCustomName.valid, false)
  assert.equal(missingCustomName.errorCode, "CUSTOM_TYPE_REQUIRED")

  // Valid custom broker type with blank optional fields
  const validCustom = validateAccountingEntryDraft(
    {
      category: "brokers",
      entryKind: "custom",
      customTypeName: "رسوم فحص سلامة الغذاء",
      brokerClass: "advance",
      direction: "due_to_us",
      amountText: "2500",
      currency: "EGP",
      entryDate: "2026-12-18",
      reference: "",
      shipmentId: "",
      driveDocumentId: "",
      description: "",
      applyCustomsConversion: false,
      carrierPdf: null,
    },
    dataset.rates,
    false,
  )
  assert.equal(validCustom.valid, true)
})

test("MOB-042 Task 123: customs FX picks effectiveDate <= entryDate and blocks missing documented rate", () => {
  const dataset = createIsolatedAccountingDataset()

  // Dec 15 uses Dec 1 rate (50 EGP / 1 USD)
  const decPreview = computeCustomsConversionPreview(200, "USD", "2026-12-15", dataset.rates)
  assert.equal(decPreview.ok, true)
  if (decPreview.ok) {
    assert.equal(decPreview.conversion.rate, 50)
    assert.equal(decPreview.conversion.convertedAmount, 10000)
    assert.equal(decPreview.conversion.effectiveDate, "2026-12-01")
  }

  // Nov 20 uses Nov 1 historical rate (49.5 EGP / 1 USD)
  const novPreview = computeCustomsConversionPreview(200, "USD", "2026-11-20", dataset.rates)
  assert.equal(novPreview.ok, true)
  if (novPreview.ok) {
    assert.equal(novPreview.conversion.rate, 49.5)
    assert.equal(novPreview.conversion.convertedAmount, 9900)
  }

  // Oct 10 has NO documented official rate -> MUST block submission!
  const octValidation = validateAccountingEntryDraft(
    {
      category: "brokers",
      entryKind: "expense",
      customTypeName: "",
      brokerClass: "expense",
      direction: "due_by_us",
      amountText: "200",
      currency: "USD",
      entryDate: "2026-10-10",
      reference: "",
      shipmentId: "",
      driveDocumentId: "",
      description: "",
      applyCustomsConversion: true,
      carrierPdf: null,
    },
    dataset.rates,
    false,
  )
  assert.equal(octValidation.valid, false)
  assert.equal(octValidation.errorCode, "CUSTOMS_RATE_MISSING")
})

test("MOB-042 Task 124: month close reconciliation supports verified 0 balance & exact difference", () => {
  // Unconfirmed zero balance blocked
  const unconfirmedZero = computeMonthCloseReconciliation({
    computedClosingBalance: 0,
    enteredAmountText: "0",
    enteredDirection: "zero",
    zeroConfirmed: false,
  })
  assert.equal(unconfirmedZero.valid, false)
  assert.equal(unconfirmedZero.requiresZeroConfirmation, true)

  // Verified zero balance accepted with exact 0 difference
  const confirmedZero = computeMonthCloseReconciliation({
    computedClosingBalance: 0,
    enteredAmountText: "0",
    enteredDirection: "zero",
    zeroConfirmed: true,
  })
  assert.equal(confirmedZero.valid, true)
  assert.equal(confirmedZero.matched, true)
  assert.equal(confirmedZero.difference, 0)

  // Variance when recorded balance differs from computed
  const variance = computeMonthCloseReconciliation({
    computedClosingBalance: 11250,
    enteredAmountText: "11000",
    enteredDirection: "due_to_us",
    zeroConfirmed: false,
  })
  assert.equal(variance.valid, true)
  assert.equal(variance.matched, false)
  assert.equal(variance.difference, -250)
})

test("MOB-042 Task 121/124: English report uses full month (unfiltered) & estimates multi-page for 120 rows", () => {
  const dataset = createIsolatedAccountingDataset()
  const adminPerms = getPermissionsForRolePreset("super_admin")
  const stmt = computeIsolatedStatement(dataset, "acc-supplier-01", "2026-12", "EGP", adminPerms)
  assert.ok(stmt)

  // Filter statement to a single row, verify filter works
  const filtered = filterStatementEntries(stmt.entries, {
    type: "all",
    direction: "due_to_us",
    query: "NL-26-01",
  })
  assert.equal(filtered.length, 1)

  // Build 120-row multi-page report model
  const manyEntries = Array.from({ length: 120 }, (_, i) => ({
    ...stmt.entries[0],
    _id: `row-${i + 1}`,
    reference: `NL-${i + 1}`,
  }))
  const report = buildEnglishMonthlyReportModel({
    reportType: "monthly_account_report",
    monthKey: "2026-12",
    currency: "EGP",
    account: stmt.account,
    summary: stmt.summary,
    allCurrencyBalances: stmt.currencyBalances,
    fullMonthEntries: manyEntries,
  })
  assert.equal(report.titleEn, "MONTHLY ACCOUNT REPORT")
  assert.equal(report.accountDisplayName, "Horizon Logistics Services")
  assert.equal(report.fullMonthEntriesCount, 120)
  assert.ok(report.estimatedPageCount >= 4)
  assert.equal(report.otherCurrencies.length, 1)
  assert.equal(report.otherCurrencies[0].currency, "USD")
})

test("MOB-042 RBAC routing & permission presets isolate accounting from customers and non-finance staff", () => {
  const dl = parseDeepLinkDestination("nilelink://accounting/acc-1")
  assert.ok(dl)
  assert.equal(dl.targetRoute, "staff_accounting")
  assert.equal(dl.requiredAudience, "staff")

  assert.equal(canAccessRoute("staff_accounting", "customer_admin"), false)
  assert.equal(canAccessRoute("staff_accounting", "customer"), false)
  assert.equal(canAccessRoute("staff_accounting", "staff"), true)
  assert.equal(canAccessRoute("staff_accounting", "super_admin"), true)

  const docsPerms = getPermissionsForRolePreset("docs_staff")
  assert.equal(docsPerms.canViewAccounting, false)

  const designerPerms = getPermissionsForRolePreset("designer")
  assert.equal(designerPerms.canViewAccounting, true)
  assert.equal(designerPerms.readOnly, true)
  assert.equal(designerPerms.canAddEntry, false)
  assert.equal(designerPerms.canCloseMonth, false)
  assert.equal(designerPerms.canExportPdf, false)

  const limitedPerms = getPermissionsForRolePreset("limited_accounts")
  assert.equal(limitedPerms.totalsScope, "scoped")
  assert.equal(limitedPerms.canCloseMonth, false)
  assert.equal(limitedPerms.canManageExchangeRates, false)
})
