/**
 * MOB-030 Team Overview, Live Role/Permission Enforcement, Web Dashboard KPI Parity &
 * Mid-Session Permission Revocation — Real Cloudflare D1 Test (Miniflare).
 *
 * Verifies every MOB-030 acceptance criterion against real D1 SQLite:
 * 1. Customer attempting to call `GET /api/admin/overview` (`admin-system-overview`)
 *    or `GET /api/admin/analytics/overview` is strictly rejected with `403`.
 * 2. Documents-only staff sees their live D1 review queue (`pendingReviewDocs`,
 *    `expiringSoonDocs`, `expiredDocs`) matching the web dashboard analytics query
 *    EXACTLY, with ZERO financial data (`workQueues.financials === null`,
 *    `permissions.canAccessAccounts === false`, financial audit logs filtered out).
 * 3. Super Admin & Accounts Staff see exact D1 KPI parity with web dashboard plus
 *    `permissions.canAccessAccounts === true` (unlocking Accounting entry per MOB-042).
 * 4. Revoking `canReviewDocuments` or `canAccessAccounts` directly in D1 mid-session
 *    (reusing the SAME active Bearer JWT) immediately removes the restricted queue &
 *    capabilities on the very next refresh!
 */

import assert from "node:assert/strict"
import { after, before, test } from "node:test"
import { Miniflare } from "miniflare"
import { readD1MigrationStatements } from "../../scripts/d1/migrations.mjs"
import { createD1WorkflowHandler } from "../../lib/workflows/d1-handlers.ts"
import { createAccessToken } from "../../lib/auth/token-service.ts"
import {
  getVisibleTeamMoreDestinations,
  parseStaffOverviewResponse,
} from "../../mobile/src/staff/teamOverviewCore.ts"

const CUST_1 = "000000000000000000001a30"
const CUST_2 = "000000000000000000002a30"
const USER_CUSTOMER = "000000000000000000001c30"
const USER_DOCS_STAFF = "000000000000000000002d30"
const USER_ACCOUNTS_STAFF = "000000000000000000003f30"
const USER_SUPER_ADMIN = "000000000000000000004s30"

const originalJwtSecret = process.env.JWT_SECRET
let simulator, db, handler
let tokenCustomer, tokenDocsStaff, tokenAccountsStaff, tokenSuperAdmin

function makeAuthedRequest(path, token) {
  return new Request(`https://nilelinklogistics.com${path}`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${token}`,
    },
  })
}

before(async () => {
  process.env.JWT_SECRET = "mob030-team-overview-secret-min-32-chars!"
  simulator = new Miniflare({
    modules: true,
    script: "export default { fetch() { return new Response('ok') } }",
    d1Databases: { DB: "mob030-overview-db" },
  })
  db = await simulator.getD1Database("DB")
  for (const statement of await readD1MigrationStatements()) {
    await db.prepare(statement).run()
  }

  handler = createD1WorkflowHandler(db)
  const now = new Date().toISOString()

  await db.batch([
    // Customers: 1 active, 1 warning
    db.prepare("INSERT INTO customers (id, data) VALUES (?, ?)").bind(
      CUST_1,
      JSON.stringify({
        _id: CUST_1,
        companyName: "Nile Delta Export Co",
        accountStatus: "active",
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO customers (id, data) VALUES (?, ?)").bind(
      CUST_2,
      JSON.stringify({
        _id: CUST_2,
        companyName: "Red Sea Trading Co",
        accountStatus: "warning",
        createdAt: now,
        updatedAt: now,
      }),
    ),

    // Users: Customer, Docs-only Staff, Accounts Staff, Super Admin
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      USER_CUSTOMER,
      JSON.stringify({
        _id: USER_CUSTOMER,
        email: "customer@mob030.test",
        firstName: "Moaz",
        lastName: "Client",
        role: "customer_admin",
        customerId: CUST_1,
        status: "active",
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      USER_DOCS_STAFF,
      JSON.stringify({
        _id: USER_DOCS_STAFF,
        email: "docs@mob030.test",
        firstName: "Nourhan",
        lastName: "Docs",
        role: "staff",
        status: "active",
        staffPermissions: {
          staffCategory: "operations",
          readOnly: false,
          canReviewDocuments: true,
          canManageCustomers: false,
          canViewShipmentData: false,
          canAccessAccounts: false,
          createInvoice: false,
          viewCustomerStatements: false,
        },
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      USER_ACCOUNTS_STAFF,
      JSON.stringify({
        _id: USER_ACCOUNTS_STAFF,
        email: "accounts@mob030.test",
        firstName: "Karim",
        lastName: "Accounts",
        role: "staff",
        status: "active",
        staffPermissions: {
          staffCategory: "accounts",
          readOnly: false,
          canReviewDocuments: false,
          canManageCustomers: false,
          canViewShipmentData: false,
          canAccessAccounts: true,
          createInvoice: true,
          viewCustomerStatements: true,
        },
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      USER_SUPER_ADMIN,
      JSON.stringify({
        _id: USER_SUPER_ADMIN,
        email: "admin@mob030.test",
        firstName: "Mohamed",
        lastName: "Admin",
        role: "super_admin",
        status: "active",
        createdAt: now,
        updatedAt: now,
      }),
    ),

    // Documents: 2 pending_review, 1 expiring_soon, 1 expired (isArchived = 0)
    db.prepare("INSERT INTO documents (id, data) VALUES (?, ?)").bind(
      "doc_mob030_1",
      JSON.stringify({ _id: "doc_mob030_1", customerId: CUST_1, status: "pending_review", isArchived: false, createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO documents (id, data) VALUES (?, ?)").bind(
      "doc_mob030_2",
      JSON.stringify({ _id: "doc_mob030_2", customerId: CUST_2, status: "pending_review", isArchived: false, createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO documents (id, data) VALUES (?, ?)").bind(
      "doc_mob030_3",
      JSON.stringify({ _id: "doc_mob030_3", customerId: CUST_2, status: "expiring_soon", isArchived: false, createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO documents (id, data) VALUES (?, ?)").bind(
      "doc_mob030_4",
      JSON.stringify({ _id: "doc_mob030_4", customerId: CUST_2, status: "expired", isArchived: false, createdAt: now, updatedAt: now }),
    ),

    // Requests: 1 quote_pending, 1 processing, 1 completed
    db.prepare("INSERT INTO customer_requests (id, data) VALUES (?, ?)").bind(
      "req_mob030_1",
      JSON.stringify({ _id: "req_mob030_1", trackingNumber: "NL20260301-1", customerId: CUST_1, status: "quote_pending", createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO customer_requests (id, data) VALUES (?, ?)").bind(
      "req_mob030_2",
      JSON.stringify({ _id: "req_mob030_2", trackingNumber: "NL20260302-1", customerId: CUST_1, status: "processing", createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO customer_requests (id, data) VALUES (?, ?)").bind(
      "req_mob030_3",
      JSON.stringify({ _id: "req_mob030_3", trackingNumber: "NL20260303-1", customerId: CUST_2, status: "completed", createdAt: now, updatedAt: now }),
    ),

    // Invoices: 2 open (issued + partially_paid), 1 paid
    db.prepare("INSERT INTO invoices (id, data) VALUES (?, ?)").bind(
      "inv_mob030_1",
      JSON.stringify({ _id: "inv_mob030_1", invoiceNumber: "INV-2026-0301", token: "tok_mob030_1", customerId: CUST_1, status: "issued", isArchived: false, totalAmount: 15000, createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO invoices (id, data) VALUES (?, ?)").bind(
      "inv_mob030_2",
      JSON.stringify({ _id: "inv_mob030_2", invoiceNumber: "INV-2026-0302", token: "tok_mob030_2", customerId: CUST_1, status: "partially_paid", isArchived: false, totalAmount: 22000, createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO invoices (id, data) VALUES (?, ?)").bind(
      "inv_mob030_3",
      JSON.stringify({ _id: "inv_mob030_3", invoiceNumber: "INV-2026-0303", token: "tok_mob030_3", customerId: CUST_2, status: "paid", isArchived: false, totalAmount: 9000, createdAt: now, updatedAt: now }),
    ),

    // Audit logs: 1 sensitive financial invoice event + 1 general document upload event
    db.prepare("INSERT INTO system_audit_logs (id, data) VALUES (?, ?)").bind(
      "log_fin_1",
      JSON.stringify({
        _id: "log_fin_1",
        event: "INVOICE_ISSUED",
        action: "invoice.issued",
        operation: "create_invoice",
        result: "success",
        actor: { name: "Karim Accounts", role: "staff" },
        createdAt: now,
      }),
    ),
    db.prepare("INSERT INTO system_audit_logs (id, data) VALUES (?, ?)").bind(
      "log_doc_1",
      JSON.stringify({
        _id: "log_doc_1",
        event: "DOCUMENT_UPLOADED",
        action: "document.uploaded",
        operation: "upload_document",
        result: "success",
        actor: { name: "Moaz Client", role: "customer_admin" },
        createdAt: now,
      }),
    ),
  ])

  tokenCustomer = await createAccessToken({ userId: USER_CUSTOMER, email: "customer@mob030.test", role: "customer_admin", customerId: CUST_1 })
  tokenDocsStaff = await createAccessToken({ userId: USER_DOCS_STAFF, email: "docs@mob030.test", role: "staff" })
  tokenAccountsStaff = await createAccessToken({ userId: USER_ACCOUNTS_STAFF, email: "accounts@mob030.test", role: "staff" })
  tokenSuperAdmin = await createAccessToken({ userId: USER_SUPER_ADMIN, email: "admin@mob030.test", role: "super_admin" })
})

after(async () => {
  await simulator?.dispose()
  if (originalJwtSecret === undefined) delete process.env.JWT_SECRET
  else process.env.JWT_SECRET = originalJwtSecret
})

test("MOB-030 D1 AC #1: customer is rejected with 403 on admin overview & analytics endpoints", async () => {
  const resOverview = await handler({
    action: "admin-system-overview",
    request: makeAuthedRequest("/api/admin/overview", tokenCustomer),
  })
  assert.equal(resOverview.status, 403)

  const resAnalytics = await handler({
    action: "admin-analytics-overview",
    request: makeAuthedRequest("/api/admin/analytics/overview", tokenCustomer),
  })
  assert.equal(resAnalytics.status, 403)
})

test("MOB-030 D1 AC #1 & #2: docs-only staff sees exact web-matching doc queue with ZERO financial data or financial audit logs", async () => {
  const [resOverview, resAnalytics] = await Promise.all([
    handler({
      action: "admin-system-overview",
      request: makeAuthedRequest("/api/admin/overview", tokenDocsStaff),
    }),
    handler({
      action: "admin-analytics-overview",
      request: makeAuthedRequest("/api/admin/analytics/overview", tokenDocsStaff),
    }),
  ])

  assert.equal(resOverview.status, 200)
  assert.equal(resAnalytics.status, 200)

  const overview = await resOverview.json()
  const webAnalytics = await resAnalytics.json()

  // Exact SQL parity with web dashboard analytics
  assert.equal(overview.workQueues.documents.pendingReviewDocs, webAnalytics.metrics.pendingReviewDocs)
  assert.equal(overview.workQueues.documents.expiringSoonDocs, webAnalytics.metrics.expiringSoonDocs)
  assert.equal(overview.workQueues.documents.expiredDocs, webAnalytics.metrics.expiredDocs)
  assert.equal(overview.workQueues.documents.pendingReviewDocs, 2)
  assert.equal(overview.workQueues.documents.expiringSoonDocs, 1)
  assert.equal(overview.workQueues.documents.expiredDocs, 1)

  // Strictly ZERO restricted financial data, requests, or employee PII list
  assert.equal(overview.workQueues.financials, null)
  assert.equal(overview.workQueues.requests, null)
  assert.equal(overview.permissions.canAccessAccounts, false)
  assert.equal(overview.permissions.canViewFinancials, false)
  assert.equal(overview.employees.recentlyAdded.length, 0)
  assert.equal(
    overview.recentActivity.some((a) => String(a.event || "").includes("INVOICE")),
    false,
    "Financial audit events MUST NOT leak to documents-only staff",
  )

  // Verify mobile parser + Team More menu hide Accounting for this real server response
  const parsed = parseStaffOverviewResponse(overview, "staff")
  assert.equal(parsed.workQueues.financials, null)
  assert.equal(
    getVisibleTeamMoreDestinations(parsed.capabilities, parsed.workQueues).some(
      (i) => i.key === "staff_accounting",
    ),
    false,
  )
})

test("MOB-030 D1 + MOB-042: super_admin & accounts staff receive exact web KPI parity and Accounting access", async () => {
  const [resAdmin, resWeb, resAccounts] = await Promise.all([
    handler({
      action: "admin-system-overview",
      request: makeAuthedRequest("/api/admin/overview", tokenSuperAdmin),
    }),
    handler({
      action: "admin-analytics-overview",
      request: makeAuthedRequest("/api/admin/analytics/overview", tokenSuperAdmin),
    }),
    handler({
      action: "admin-system-overview",
      request: makeAuthedRequest("/api/admin/overview", tokenAccountsStaff),
    }),
  ])

  assert.equal(resAdmin.status, 200)
  assert.equal(resWeb.status, 200)
  assert.equal(resAccounts.status, 200)

  const adminData = await resAdmin.json()
  const webData = await resWeb.json()
  const accountsData = await resAccounts.json()

  // Super Admin KPIs match web dashboard metrics 100%
  assert.equal(adminData.workQueues.customers.totalCustomers, webData.metrics.totalCustomers)
  assert.equal(adminData.workQueues.requests.totalServiceRequests, webData.metrics.totalServiceRequests)
  assert.equal(adminData.workQueues.requests.pendingServiceRequests, webData.metrics.pendingServiceRequests)
  assert.equal(adminData.workQueues.documents.pendingReviewDocs, webData.metrics.pendingReviewDocs)
  assert.equal(adminData.workQueues.financials.totalInvoices, 3)
  assert.equal(adminData.workQueues.financials.openInvoicesCount, 2)
  assert.equal(adminData.workQueues.financials.paidInvoicesCount, 1)
  assert.equal(adminData.permissions.canAccessAccounts, true)

  // Accounts Staff gets financials + Accounting access, with docs & requests hidden
  assert.equal(accountsData.permissions.canAccessAccounts, true)
  assert.equal(accountsData.workQueues.financials.openInvoicesCount, 2)
  assert.equal(accountsData.workQueues.documents, null)
  assert.equal(accountsData.workQueues.requests, null)

  const parsedAcc = parseStaffOverviewResponse(accountsData, "staff")
  assert.equal(
    getVisibleTeamMoreDestinations(parsedAcc.capabilities, parsedAcc.workQueues).some(
      (i) => i.key === "staff_accounting",
    ),
    true,
  )
})

test("MOB-030 D1 AC #2: revoking permissions in D1 mid-session immediately removes restricted queues on refresh with the same JWT", async () => {
  // Revoke canReviewDocuments from docsStaff AND revoke canAccessAccounts/financials from accountsStaff in D1!
  await db.batch([
    db
      .prepare(
        "UPDATE users SET data = json_set(data, '$.staffPermissions.canReviewDocuments', json('false')) WHERE id = ?",
      )
      .bind(USER_DOCS_STAFF),
    db
      .prepare(
        "UPDATE users SET data = json_set(data, '$.staffPermissions.canAccessAccounts', json('false'), '$.staffPermissions.createInvoice', json('false'), '$.staffPermissions.viewCustomerStatements', json('false')) WHERE id = ?",
      )
      .bind(USER_ACCOUNTS_STAFF),
  ])

  // Re-fetch using the EXACT SAME active session tokens (no re-login!)
  const [resDocsAfter, resAccountsAfter] = await Promise.all([
    handler({
      action: "admin-system-overview",
      request: makeAuthedRequest("/api/admin/overview", tokenDocsStaff),
    }),
    handler({
      action: "admin-system-overview",
      request: makeAuthedRequest("/api/admin/overview", tokenAccountsStaff),
    }),
  ])

  assert.equal(resDocsAfter.status, 200)
  assert.equal(resAccountsAfter.status, 200)

  const docsAfter = await resDocsAfter.json()
  const accountsAfter = await resAccountsAfter.json()

  // Docs queue immediately gone for docsStaff
  assert.equal(docsAfter.permissions.canReviewDocuments, false)
  assert.equal(docsAfter.workQueues.documents, null)
  const parsedDocsAfter = parseStaffOverviewResponse(docsAfter, "staff")
  assert.equal(
    getVisibleTeamMoreDestinations(parsedDocsAfter.capabilities, parsedDocsAfter.workQueues).some(
      (i) => i.key === "staff_documents",
    ),
    false,
  )

  // Accounting & financials immediately gone for accountsStaff
  assert.equal(accountsAfter.permissions.canAccessAccounts, false)
  assert.equal(accountsAfter.permissions.canViewFinancials, false)
  assert.equal(accountsAfter.workQueues.financials, null)
  const parsedAccountsAfter = parseStaffOverviewResponse(accountsAfter, "staff")
  assert.equal(
    getVisibleTeamMoreDestinations(
      parsedAccountsAfter.capabilities,
      parsedAccountsAfter.workQueues,
    ).some((i) => i.key === "staff_accounting"),
    false,
  )
})
