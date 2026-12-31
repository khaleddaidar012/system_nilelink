import test from "node:test"
import assert from "node:assert/strict"
import {
  MOB060_ENDPOINT_PARITY_MAP,
  buildStableDraftRequestKey,
  buildWebsiteCreateAccountPayload,
  buildWebsiteLedgerPostingPayload,
  buildWebsitePeriodClosePayload,
  categoryToWebsiteLedgerRole,
  computeWebsiteCustomsAmountMinor,
  formatWebsiteRateString,
  getMonthDateBounds,
  majorToMinor,
  minorToMajor,
  normalizeOfficialCustomsSourceUrl,
  websiteLedgerRoleToCategory,
} from "../src/staff/ledgerAdapterCore.ts"
import {
  formatAccountingAmount,
  formatAccountingDateDMY,
} from "../src/staff/teamAccountingCore.ts"
import { NileLinkHttpClient } from "../src/services/apiClientCore.ts"
import { AccountScopeGuard, NileLinkApiError } from "../src/services/apiContract.ts"

const SAMPLE_PDF_B64 = Buffer.from("%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%%EOF").toString("base64")

test("MOB-060-01: All mobile accounting client methods target live website v1.0 /api/admin/ledger/* endpoints", async () => {
  assert.equal(MOB060_ENDPOINT_PARITY_MAP.length, 7)

  const calls = []
  const client = new NileLinkHttpClient({
    baseUrl: "https://nilelinklogistics.com",
    isNativeClient: true,
    fetchImpl: async (url, init) => {
      const path = String(url).replace("https://nilelinklogistics.com", "")
      calls.push({ method: init?.method || "GET", path, headers: init?.headers || {}, body: init?.body })

      if (path.startsWith("/api/admin/ledger/accounts?")) {
        return new Response(JSON.stringify({ accounts: [], totalsByCurrency: { EGP: 0 }, nextOffset: null }), {
          status: 200,
          headers: { "content-type": "application/json" },
        })
      }
      if (path === "/api/admin/ledger/accounts" && init?.method === "POST") {
        return new Response(JSON.stringify({ accountId: "acc_1", partyId: "pty_1" }), { status: 201 })
      }
      if (path.includes("/statement?")) {
        return new Response(
          JSON.stringify({
            rows: [],
            currency: "EGP",
            openingMinor: 100000,
            closingMinor: 100000,
            filteredNetMinor: 0,
            filteredReceivableMinor: 0,
            filteredPayableMinor: 0,
            matchingRows: 0,
            hiddenRows: 0,
          }),
          { status: 200 },
        )
      }
      if (path.includes("/periods?month=")) {
        return new Response(
          JSON.stringify({
            currency: "EGP",
            month: "2026-12",
            status: "open",
            revision: 3,
            openingMinor: 100000,
            receivableMinor: 0,
            payableMinor: 0,
            collectedMinor: 0,
            paidMinor: 0,
            closingMinor: 100000,
            movementCount: 0,
          }),
          { status: 200 },
        )
      }
      if (path.endsWith("/periods") && init?.method === "POST") {
        return new Response(JSON.stringify({ closureId: "cls_1", nextMonth: "2027-01", openingMinor: 100000 }), { status: 200 })
      }
      if (path.startsWith("/api/admin/ledger/currencies")) {
        return new Response(
          JSON.stringify({
            rate: {
              id: 7,
              currency: "USD",
              effective_date: "2026-12-01",
              valid_through: "2026-12-31",
              rate_micros: 49500000,
              source_url: "https://www.customs.gov.eg/",
            },
          }),
          { status: 200 },
        )
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 })
    },
  })

  await client.getAdminAccountingOverview({ month: "2026-12", currency: "EGP" })
  await client.listAdminAccountingAccounts({ category: "brokers", month: "2026-12", q: "Delta" })
  await client.createAdminAccountingAccount({
    category: "suppliers",
    name: "Test Mutual Supplier",
    defaultCurrency: "EGP",
    monthKey: "2026-12",
    openingBalances: { EGP: 1500.5 },
  })
  await client.getAdminAccountingStatement("acc_1", { month: "2026-12", q: "BL" })
  await client.getAdminAccountingExchangeRates({ currency: "USD", date: "2026-12-20", amount: 100 })
  await client.createAdminAccountingExchangeRate({
    currency: "USD",
    rateToEgp: 49.55,
    effectiveDate: "2026-12-20",
    source: "Nafeza",
  })
  await client.closeAdminAccountingMonth("acc_1", {
    monthKey: "2026-12",
    currency: "EGP",
    recordedClosingBalance: 1000,
    recordedDirection: "due_to_us",
  })
  await client.getAdminAccountingReportJson("acc_1", { month: "2026-12" })
  await client.getAdminAccountingVouchers("acc_1")
  await client.getAdminAccountingSettlement("acc_1", "2026-12")

  assert.ok(calls.length >= 10)
  for (const call of calls) {
    assert.ok(
      call.path.startsWith("/api/admin/ledger/"),
      `Expected unified /api/admin/ledger/* path, got: ${call.path}`,
    )
    assert.equal(call.path.includes("/api/admin/accounting/"), false)
    if (call.method !== "GET") {
      assert.equal(call.headers.origin, "https://nilelinklogistics.com")
    }
  }

  // Verify PDF & Carrier Attachment URLs also point to /api/admin/ledger/*
  const fullMonthPdf = client.getAdminAccountingReportPdfUrl("acc_1", {
    month: "2026-12",
    scope: "month_close",
  })
  assert.equal(fullMonthPdf, "https://nilelinklogistics.com/api/admin/ledger/accounts/acc_1/periods/report?month=2026-12")

  const filteredStmtPdf = client.getAdminAccountingReportPdfUrl("acc_1", {
    month: "2026-12",
    scope: "statement",
    search: "MAEU",
    download: true,
  })
  assert.ok(filteredStmtPdf.startsWith("https://nilelinklogistics.com/api/admin/ledger/accounts/acc_1/export?"))
  assert.ok(filteredStmtPdf.includes("kind=statement"))
  assert.ok(filteredStmtPdf.includes("format=pdf"))
  assert.ok(filteredStmtPdf.includes("locale=en"))
  assert.ok(filteredStmtPdf.includes("from=2026-12-01"))
  assert.ok(filteredStmtPdf.includes("through=2026-12-31"))
  assert.ok(filteredStmtPdf.includes("search=MAEU"))

  const carrierPdf = client.getAdminAccountingAttachmentUrl("acc_car_1", "ent_99", true)
  assert.equal(
    carrierPdf,
    "https://nilelinklogistics.com/api/admin/ledger/accounts/acc_car_1/carrier-invoices/ent_99/pdf?download=1",
  )
})

test("MOB-060-02: Single-currency isolation, exact minor-unit conversion, and Filtered Net vs Full-Month Closing", async () => {
  assert.equal(majorToMinor(40500.5), 4050050)
  assert.equal(minorToMajor(4050050), 40500.5)
  assert.equal(formatAccountingAmount(40500, "EGP"), "40,500 EGP")
  assert.equal(formatAccountingAmount(40500.5, "EGP"), "40,500.50 EGP")
  assert.equal(formatAccountingAmount(1200.75, "USD"), "1,200.75 USD")
  assert.equal(formatAccountingDateDMY("2026-12-31"), "31/12/2026")
  assert.deepEqual(getMonthDateBounds("2024-02"), { from: "2024-02-01", through: "2024-02-29" })
  assert.equal(categoryToWebsiteLedgerRole("brokers"), "one_sided_supplier")
  assert.equal(websiteLedgerRoleToCategory("mutual_supplier"), "suppliers")

  const client = new NileLinkHttpClient({
    baseUrl: "https://nilelinklogistics.com",
    fetchImpl: async (url) => {
      const path = String(url)
      if (path.includes("/api/admin/ledger/accounts?")) {
        return new Response(
          JSON.stringify({
            accounts: [
              {
                id: "acc_egp_1",
                party_id: "p1",
                party_role: "mutual_supplier",
                currency: "EGP",
                cutover_period: "2026-12",
                archived_at: null,
                name: "Delta Co EGP",
                summary: {
                  openingMinor: 1000000,
                  receivableMinor: 3050050,
                  payableMinor: 0,
                  balanceMinor: 4050050,
                  lastPosting: "2026-12-18",
                  periodStatus: "open",
                },
              },
              {
                id: "acc_usd_1",
                party_id: "p2",
                party_role: "carrier",
                currency: "USD",
                cutover_period: "2026-12",
                archived_at: null,
                name: "Maersk Line USD",
                summary: {
                  openingMinor: 0,
                  receivableMinor: 0,
                  payableMinor: 250000,
                  balanceMinor: -250000,
                  lastPosting: "2026-12-19",
                  periodStatus: "open",
                },
              },
            ],
            totalsByCurrency: { EGP: 4050050, USD: -250000 },
            nextOffset: null,
          }),
          { status: 200 },
        )
      }
      if (path.includes("/statement?")) {
        return new Response(
          JSON.stringify({
            rows: [
              {
                id: "ent_filtered_1",
                posting_date: "2026-12-15",
                amount_minor: 150000,
                kind: "receivable",
                reason: "Port clearance",
                custom_type_name: null,
                customsConversion: null,
                source_kind: "mutual_supplier_service",
                source_ref: "BL-771",
                reversal_of: null,
                hasCarrierPdf: 0,
                shipment_id: null,
                attachment_id: null,
                runningMinor: 1150000,
              },
            ],
            currency: "EGP",
            openingMinor: 1000000,
            closingMinor: 4050050,
            filteredNetMinor: 150000,
            filteredReceivableMinor: 150000,
            filteredPayableMinor: 0,
            matchingRows: 1,
            hiddenRows: 4,
            page: 1,
            hasNext: false,
          }),
          { status: 200 },
        )
      }
      return new Response(
        JSON.stringify({
          currency: "EGP",
          month: "2026-12",
          status: "open",
          revision: 5,
          openingMinor: 1000000,
          receivableMinor: 3550050,
          payableMinor: 500000,
          collectedMinor: 200000,
          paidMinor: 200000,
          closingMinor: 4050050,
          movementCount: 5,
        }),
        { status: 200 },
      )
    },
  })

  // Overview for EGP MUST NOT include USD carrier balance
  const egpOverview = await client.getAdminAccountingOverview({ month: "2026-12", currency: "EGP" })
  assert.equal(egpOverview.summary.netBalance, 40500.5)
  assert.equal(egpOverview.summary.visibleAccountCount, 1)

  const usdOverview = await client.getAdminAccountingOverview({ month: "2026-12", currency: "USD" })
  assert.equal(usdOverview.summary.netBalance, -2500)
  assert.equal(usdOverview.summary.visibleAccountCount, 1)

  // Filtered statement MUST separate filteredNet (1,500) from full-month closing (40,500.5)
  const stmt = await client.getAdminAccountingStatement("acc_egp_1", { month: "2026-12", q: "BL-771" })
  assert.equal(stmt.sourceLedger, "website_ledger_v1")
  assert.equal(stmt.periodRevision, 5)
  assert.equal(stmt.summary.openingBalance, 10000)
  assert.equal(stmt.summary.closingBalance, 40500.5)
  assert.equal(stmt.summary.totalReceived, 2000)
  assert.equal(stmt.summary.totalPaid, 2000)
  assert.equal(stmt.filteredSummary?.filteredNet, 1500)
  assert.equal(stmt.filteredSummary?.matchingRows, 1)
  assert.equal(stmt.filteredSummary?.hiddenRows, 4)
  assert.equal(stmt.unfilteredEntriesCount, 5)
})

test("MOB-060-03: Bi-directional sync (Web <-> Android <-> iOS) with broker custom type, customs FX, carrier PDF & idempotent retry", async () => {
  // Isolated shared D1-like website ledger mock shared across Web, Android, and iOS clients
  const dbAccounts = new Map()
  const dbEntries = []
  const dbPeriodRevisions = new Map()

  const sharedLedgerFetch = async (url, init) => {
    const u = new URL(String(url))
    const method = init?.method || "GET"

    // POST /api/admin/ledger/accounts
    if (u.pathname === "/api/admin/ledger/accounts" && method === "POST") {
      const body = JSON.parse(String(init.body))
      const accountId = `acc_test_${dbAccounts.size + 1}`
      dbAccounts.set(accountId, {
        id: accountId,
        party_id: `pty_${dbAccounts.size + 1}`,
        party_role: body.role,
        currency: body.currency,
        cutover_period: body.month,
        archived_at: null,
        name: body.name || "Test Account",
        openingMinor: body.openingMinor,
      })
      dbPeriodRevisions.set(`${accountId}:${body.month}`, { status: "open", revision: 1 })
      return new Response(JSON.stringify({ accountId, partyId: `pty_${dbAccounts.size}` }), { status: 201 })
    }

    // POST /api/admin/ledger/accounts/:id/entries (JSON or multipart PDF)
    const entryMatch = u.pathname.match(/^\/api\/admin\/ledger\/accounts\/([^/]+)\/entries$/)
    if (entryMatch && method === "POST") {
      const accountId = decodeURIComponent(entryMatch[1])
      const acc = dbAccounts.get(accountId)
      if (!acc) return new Response(JSON.stringify({ error: "Account not found" }), { status: 404 })

      let payload
      let hasCarrierPdf = 0
      if (init.body instanceof FormData) {
        payload = JSON.parse(String(init.body.get("entry")))
        const pdf = init.body.get("pdf")
        assert.ok(pdf && typeof pdf.size === "number" && pdf.size > 10)
        hasCarrierPdf = 1
      } else {
        payload = JSON.parse(String(init.body))
      }

      const periodState = dbPeriodRevisions.get(`${accountId}:${payload.postingDate.slice(0, 7)}`)
      if (periodState?.status === "closed") {
        return new Response(JSON.stringify({ error: "Posting requires an open account period" }), { status: 409 })
      }

      // Server idempotency via requestKey (exact v1.0 posting.ts behavior!)
      const existing = dbEntries.find((e) => e.accountId === accountId && e.requestKey === payload.requestKey)
      if (existing) {
        if (existing.rawAmountMinor !== payload.amountMinor || existing.kind !== payload.kind) {
          return new Response(JSON.stringify({ error: "Posting key is already used for another entry" }), { status: 409 })
        }
        return new Response(JSON.stringify({ entry: existing }), { status: 200 })
      }

      let postedMinor = payload.amountMinor
      let customsConversion = null
      if (payload.movementCurrency && payload.movementCurrency !== acc.currency) {
        assert.equal(payload.customsRateId, 7)
        postedMinor = computeWebsiteCustomsAmountMinor(payload.amountMinor, 49500000)
        customsConversion = {
          id: 7,
          currency: payload.movementCurrency,
          effective_date: "2026-12-01",
          valid_through: "2026-12-31",
          rate_micros: 49500000,
          source_url: "https://www.customs.gov.eg/",
          originalMinor: payload.amountMinor,
        }
      }

      const signedMinor =
        payload.kind === "receivable" || payload.kind === "disbursement"
          ? postedMinor
          : -postedMinor

      const created = {
        id: `ent_sync_${dbEntries.length + 1}`,
        accountId,
        requestKey: payload.requestKey,
        rawAmountMinor: payload.amountMinor,
        posting_date: payload.postingDate,
        amount_minor: signedMinor,
        kind: payload.kind,
        reason: payload.reason || "",
        custom_type_name: payload.customTypeName || null,
        customsConversion,
        source_kind: payload.sourceKind,
        source_ref: payload.sourceRef || `AUTO-${payload.requestKey}`,
        reversal_of: null,
        hasCarrierPdf,
        shipment_id: payload.shipmentId || null,
        attachment_id: payload.attachmentId || null,
      }
      dbEntries.push(created)
      return new Response(JSON.stringify({ entry: created }), { status: 200 })
    }

    // GET /api/admin/ledger/accounts/:id/statement
    const stmtMatch = u.pathname.match(/^\/api\/admin\/ledger\/accounts\/([^/]+)\/statement$/)
    if (stmtMatch && method === "GET") {
      const accountId = decodeURIComponent(stmtMatch[1])
      const acc = dbAccounts.get(accountId)
      let running = acc.openingMinor
      const rows = dbEntries
        .filter((e) => e.accountId === accountId)
        .map((e) => {
          running += e.amount_minor
          return { ...e, runningMinor: running }
        })
      return new Response(
        JSON.stringify({
          rows,
          currency: acc.currency,
          openingMinor: acc.openingMinor,
          closingMinor: running,
          filteredNetMinor: running - acc.openingMinor,
          filteredReceivableMinor: rows.reduce((s, r) => s + Math.max(0, r.amount_minor), 0),
          filteredPayableMinor: rows.reduce((s, r) => s + Math.max(0, -r.amount_minor), 0),
          matchingRows: rows.length,
          hiddenRows: 0,
        }),
        { status: 200 },
      )
    }

    // GET & POST /api/admin/ledger/accounts/:id/periods
    const periodMatch = u.pathname.match(/^\/api\/admin\/ledger\/accounts\/([^/]+)\/periods$/)
    if (periodMatch) {
      const accountId = decodeURIComponent(periodMatch[1])
      const acc = dbAccounts.get(accountId)
      const month = u.searchParams.get("month") || "2026-12"
      const state = dbPeriodRevisions.get(`${accountId}:${month}`) || { status: "open", revision: 1 }
      const rows = dbEntries.filter((e) => e.accountId === accountId)
      const closingMinor = acc.openingMinor + rows.reduce((s, r) => s + r.amount_minor, 0)
      if (method === "GET") {
        return new Response(
          JSON.stringify({
            currency: acc.currency,
            month,
            status: state.status,
            revision: state.revision,
            openingMinor: acc.openingMinor,
            receivableMinor: rows.reduce((s, r) => s + Math.max(0, r.amount_minor), 0),
            payableMinor: rows.reduce((s, r) => s + Math.max(0, -r.amount_minor), 0),
            collectedMinor: 0,
            paidMinor: 0,
            closingMinor,
            movementCount: rows.length,
          }),
          { status: 200 },
        )
      }
      const body = JSON.parse(String(init.body))
      if (body.statementMinor !== closingMinor) {
        return new Response(JSON.stringify({ error: "Unreconciled difference" }), { status: 409 })
      }
      dbPeriodRevisions.set(`${accountId}:${body.month}`, { status: "closed", revision: state.revision + 1 })
      return new Response(JSON.stringify({ closureId: "cls_ok", nextMonth: "2027-01", openingMinor: closingMinor }), { status: 200 })
    }

    return new Response(JSON.stringify({ error: "Not found" }), { status: 404 })
  }

  const webClient = new NileLinkHttpClient({ baseUrl: "https://nilelinklogistics.com", fetchImpl: sharedLedgerFetch })
  const androidClient = new NileLinkHttpClient({ baseUrl: "https://nilelinklogistics.com", isNativeClient: true, fetchImpl: sharedLedgerFetch })
  const iosClient = new NileLinkHttpClient({ baseUrl: "https://nilelinklogistics.com", isNativeClient: true, fetchImpl: sharedLedgerFetch })

  // 1) Website creates isolated test Broker (EGP) & Carrier (USD) accounts
  const brokerRes = await webClient.createAdminAccountingAccount({
    category: "brokers",
    name: "QA Broker Isolated",
    defaultCurrency: "EGP",
    monthKey: "2026-12",
    openingBalances: { EGP: 1000 },
  })
  const carrierRes = await webClient.createAdminAccountingAccount({
    category: "carriers",
    name: "QA Carrier Isolated",
    defaultCurrency: "USD",
    monthKey: "2026-12",
    openingBalances: { USD: 0 },
  })

  // 2) Android posts broker custom-type expense (ONLY type, customTypeName, amount, date — no ref/notes!)
  const stableKey = buildStableDraftRequestKey({
    accountId: String(brokerRes.accountId),
    entryKind: "custom",
    amountMinor: 25050,
    postingDate: "2026-12-10",
    draftNonce: "abc12345",
  })
  const firstPost = await androidClient.createAdminAccountingEntry(
    String(brokerRes.accountId),
    {
      requestKey: stableKey,
      category: "brokers",
      accountCurrency: "EGP",
      entryKind: "custom",
      customTypeName: "رسوم فحص جمركي",
      brokerClass: "expense",
      direction: "due_by_us",
      amount: 250.5,
      currency: "EGP",
      entryDate: "2026-12-10",
    },
    stableKey,
  )
  // Retry exact same requestKey (e.g. after timeout) -> MUST return exact same entry ID with ZERO duplicate!
  const retryPost = await androidClient.createAdminAccountingEntry(
    String(brokerRes.accountId),
    {
      requestKey: stableKey,
      category: "brokers",
      accountCurrency: "EGP",
      entryKind: "custom",
      customTypeName: "رسوم فحص جمركي",
      brokerClass: "expense",
      direction: "due_by_us",
      amount: 250.5,
      currency: "EGP",
      entryDate: "2026-12-10",
    },
    stableKey,
  )
  assert.equal(firstPost.entry.id, retryPost.entry.id)

  // Reusing same requestKey with different amount -> 409 conflict!
  await assert.rejects(
    () =>
      androidClient.createAdminAccountingEntry(
        String(brokerRes.accountId),
        {
          requestKey: stableKey,
          category: "brokers",
          entryKind: "custom",
          customTypeName: "رسوم فحص جمركي",
          brokerClass: "expense",
          direction: "due_by_us",
          amount: 999,
          currency: "EGP",
          entryDate: "2026-12-10",
        },
        stableKey,
      ),
    (err) => err instanceof NileLinkApiError && err.httpStatus === 409,
  )

  // 3) Android posts USD customs-FX entry on EGP broker account (100 USD * 49.5 = 4950 EGP)
  await androidClient.createAdminAccountingEntry(
    String(brokerRes.accountId),
    {
      requestKey: "mob:fx-usd-1",
      category: "brokers",
      accountCurrency: "EGP",
      entryKind: "expense",
      direction: "due_by_us",
      amount: 100,
      currency: "USD",
      entryDate: "2026-12-12",
      applyCustomsConversion: true,
      customsRateId: "7",
    },
    "mob:fx-usd-1",
  )

  // 4) iOS reads broker statement -> matches exact entry IDs, FX conversion & closing (1000 - 250.5 - 4950 = -4200.5)
  const iosBrokerStmt = await iosClient.getAdminAccountingStatement(String(brokerRes.accountId), { month: "2026-12" })
  assert.equal(iosBrokerStmt.entries.length, 2)
  assert.equal(iosBrokerStmt.entries[0]._id, firstPost.entry.id)
  assert.equal(iosBrokerStmt.entries[0].customTypeName, "رسوم فحص جمركي")
  assert.equal(iosBrokerStmt.entries[1].customsConversion?.rate, 49.5)
  assert.equal(iosBrokerStmt.entries[1].amount, 4950)
  assert.equal(iosBrokerStmt.summary.closingBalance, -4200.5)

  // 5) iOS uploads carrier invoice PDF via multipart/form-data -> Web & Android see PDF attachment URL!
  const iosCarrierPost = await iosClient.createAdminAccountingEntry(
    String(carrierRes.accountId),
    {
      requestKey: "mob:carrier-pdf-1",
      category: "carriers",
      accountCurrency: "USD",
      entryKind: "carrier_invoice",
      direction: "due_by_us",
      amount: 1200,
      currency: "USD",
      entryDate: "2026-12-15",
      reference: "INV-MSKU-01",
      description: "Ocean freight 40HC",
      carrierPdf: {
        fileName: "maersk-inv.pdf",
        mimeType: "application/pdf",
        base64Content: SAMPLE_PDF_B64,
      },
    },
    "mob:carrier-pdf-1",
  )
  const androidCarrierStmt = await androidClient.getAdminAccountingStatement(String(carrierRes.accountId), { month: "2026-12" })
  assert.equal(androidCarrierStmt.entries.length, 1)
  assert.equal(androidCarrierStmt.entries[0]._id, iosCarrierPost.entry.id)
  assert.equal(
    androidCarrierStmt.entries[0].carrierPdf?.downloadUrl,
    `https://nilelinklogistics.com/api/admin/ledger/accounts/${carrierRes.accountId}/carrier-invoices/${iosCarrierPost.entry.id}/pdf`,
  )

  // 6) Close December on broker account with exact reconciled signed balance (-4200.5) -> subsequent posting blocked with 409!
  await assert.rejects(
    () =>
      iosClient.closeAdminAccountingMonth(String(brokerRes.accountId), {
        monthKey: "2026-12",
        currency: "EGP",
        recordedClosingBalance: 100,
        recordedDirection: "due_by_us",
      }),
    (err) => err instanceof NileLinkApiError && err.httpStatus === 409,
  )

  const closeRes = await iosClient.closeAdminAccountingMonth(String(brokerRes.accountId), {
    monthKey: "2026-12",
    currency: "EGP",
    recordedClosingBalance: 4200.5,
    recordedDirection: "due_by_us",
    notes: "Reconciled QA test month",
  })
  assert.equal(closeRes.nextMonth, "2027-01")
  assert.equal(closeRes.openingMinor, -420050)

  await assert.rejects(
    () =>
      androidClient.createAdminAccountingEntry(
        String(brokerRes.accountId),
        {
          requestKey: "mob:closed-month-block",
          category: "brokers",
          entryKind: "expense",
          direction: "due_by_us",
          amount: 50,
          currency: "EGP",
          entryDate: "2026-12-20",
        },
        "mob:closed-month-block",
      ),
    (err) => err instanceof NileLinkApiError && err.httpStatus === 409,
  )
})

test("MOB-060-04: Pure payload builders match exact v1.0 Zod contracts and official customs rate host validation", () => {
  const accBody = buildWebsiteCreateAccountPayload({
    category: "customers",
    name: "Zanaty Trade",
    customerId: "cust_42",
    defaultCurrency: "EGP",
    monthKey: "2026-12",
    openingMajor: 5000.25,
  })
  assert.equal(accBody.identity, "customer")
  assert.equal(accBody.customerId, "cust_42")
  assert.equal(accBody.role, "customer")
  assert.equal(accBody.openingMinor, 500025)

  const brokerAdv = buildWebsiteLedgerPostingPayload({
    requestKey: "req_adv_1",
    category: "brokers",
    entryKind: "custom",
    customTypeName: "عهدة أرضيات",
    brokerClass: "advance",
    direction: "due_to_us",
    amount: 3000,
    currency: "EGP",
    entryDate: "2026-12-11",
  })
  assert.equal(brokerAdv.kind, "disbursement")
  assert.equal(brokerAdv.sourceKind, "broker_advance")
  assert.equal(brokerAdv.paymentMethod, "cash")
  assert.equal(brokerAdv.customTypeName, "عهدة أرضيات")
  assert.equal(brokerAdv.amountMinor, 300000)

  const closeZero = buildWebsitePeriodClosePayload({
    monthKey: "2026-12",
    revision: 2,
    recordedClosingBalance: 0,
    recordedDirection: "zero",
  })
  assert.equal(closeZero.statementMinor, 0)
  assert.equal(closeZero.revision, 2)

  assert.equal(normalizeOfficialCustomsSourceUrl("Nafeza / نافذة"), "https://www.nafeza.gov.eg/")
  assert.equal(normalizeOfficialCustomsSourceUrl("https://evil.example/rate"), "https://www.customs.gov.eg/")
  assert.equal(formatWebsiteRateString(49.55), "49.55")
  assert.equal(computeWebsiteCustomsAmountMinor(10000, 49555555), 495556)
})

test("MOB-060-05: Strict RBAC propagation (401/403/500 never fallback to mock) and Account Switch abort", async () => {
  const scopeGuard = new AccountScopeGuard()
  scopeGuard.setScope({ userId: "usr_acc_a", role: "staff" })

  const deniedClient = new NileLinkHttpClient({
    baseUrl: "https://nilelinklogistics.com",
    scopeGuard,
    fetchImpl: async () =>
      new Response(JSON.stringify({ error: "Accounting access required" }), {
        status: 403,
        headers: { "content-type": "application/json" },
      }),
  })

  await assert.rejects(
    () => deniedClient.getAdminAccountingOverview({ month: "2026-12", currency: "EGP" }),
    (err) => err instanceof NileLinkApiError && err.httpStatus === 403 && err.code === "forbidden",
  )

  await assert.rejects(
    () => deniedClient.getAdminAccountingStatement("acc_1", { month: "2026-12" }),
    (err) => err instanceof NileLinkApiError && err.httpStatus === 403,
  )

  // Account switch aborts in-flight ledger request immediately
  let aborted = false
  let markFetchStarted
  const fetchStarted = new Promise((resolve) => {
    markFetchStarted = resolve
  })
  const slowClient = new NileLinkHttpClient({
    baseUrl: "https://nilelinklogistics.com",
    scopeGuard,
    fetchImpl: (_url, init) => {
      markFetchStarted()
      return new Promise((_resolve, reject) => {
        if (init?.signal?.aborted) {
          aborted = true
          reject(Object.assign(new Error("Aborted"), { name: "AbortError" }))
          return
        }
        init?.signal?.addEventListener("abort", () => {
          aborted = true
          reject(Object.assign(new Error("Aborted"), { name: "AbortError" }))
        })
      })
    },
  })

  const pending = slowClient.getAdminAccountingOverview({ month: "2026-12", currency: "EGP" })
  await fetchStarted
  scopeGuard.setScope({ userId: "usr_acc_b", role: "customer_admin" })
  await assert.rejects(() => pending)
  assert.equal(aborted, true)
})
