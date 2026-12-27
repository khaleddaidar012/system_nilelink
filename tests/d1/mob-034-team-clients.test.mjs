/**
 * MOB-034 Team Clients Directory, Similar-Name Disambiguation, Sub-Account Separation &
 * Customer Access Denial — Real Cloudflare D1 Test (Miniflare).
 *
 * Verifies against real D1 SQLite:
 * 1. Customer attempting `GET /api/admin/customers`, `/search`, or `/{id}` is rejected with `403`.
 * 2. Two similarly named companies ("Al-Nile Trading Co") return distinct `customerCode`,
 *    `commercialRegisterNumber`, and contact phones from `customers-search` & `customers-list`.
 * 3. `customer-get` separates Company contact info from Primary Admin and Sub-Account without
 *    mixing or substituting phone numbers.
 * 4. Filtering `admin-requests-list?customerId=<company1>` returns ONLY Company 1's requests!
 */

import assert from "node:assert/strict"
import { after, before, test } from "node:test"
import { Miniflare } from "miniflare"
import { readD1MigrationStatements } from "../../scripts/d1/migrations.mjs"
import { createD1AccountsHandler } from "../../lib/accounts/d1-handlers.ts"
import { createD1WorkflowHandler } from "../../lib/workflows/d1-handlers.ts"
import { createAccessToken } from "../../lib/auth/token-service.ts"
import {
  buildCompanyDisambiguator,
  parseAdminCustomerDetailResponse,
  parseAdminCustomersResponse,
} from "../../mobile/src/staff/teamClientsCore.ts"
import { resolveStaffCapabilities } from "../../mobile/src/staff/teamOverviewCore.ts"

const CUST_TWIN_1 = "000000000000000000001a34"
const CUST_TWIN_2 = "000000000000000000002a34"
const USER_ADMIN_1 = "000000000000000000001c34"
const USER_SUB_1 = "000000000000000000002c34"
const USER_ADMIN_2 = "000000000000000000003c34"
const USER_STAFF = "000000000000000000004s34"
const REQ_1 = "000000000000000000001r34"
const REQ_2 = "000000000000000000002r34"

const originalJwtSecret = process.env.JWT_SECRET
let simulator, db, accountsHandler, workflowHandler
let tokenCustomer, tokenStaff

function makeReq(path, token) {
  return new Request(`https://nilelinklogistics.com${path}`, {
    method: "GET",
    headers: { Authorization: `Bearer ${token}` },
  })
}

before(async () => {
  process.env.JWT_SECRET = "mob034-team-clients-secret-min-32-chars!"
  simulator = new Miniflare({
    modules: true,
    script: "export default { fetch() { return new Response('ok') } }",
    d1Databases: { DB: "mob034-clients-db" },
  })
  db = await simulator.getD1Database("DB")
  for (const statement of await readD1MigrationStatements()) {
    await db.prepare(statement).run()
  }

  accountsHandler = createD1AccountsHandler(db)
  workflowHandler = createD1WorkflowHandler(db)
  const now = new Date().toISOString()

  await db.batch([
    // Two companies with the EXACT SAME name, disambiguated by customerCode, CR, city & phone
    db.prepare("INSERT INTO customers (id, data) VALUES (?, ?)").bind(
      CUST_TWIN_1,
      JSON.stringify({
        _id: CUST_TWIN_1,
        customerCode: "NL-C-1001",
        companyName: "Al-Nile Trading Co",
        commercialRegisterNumber: "CR-111001",
        taxCardNumber: "TAX-111",
        contactEmail: "alex@alnile.test",
        contactPhone: "+2035421001",
        city: "Alexandria",
        country: "Egypt",
        accountStatus: "active",
        maxAllowedDocuments: 20,
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO customers (id, data) VALUES (?, ?)").bind(
      CUST_TWIN_2,
      JSON.stringify({
        _id: CUST_TWIN_2,
        customerCode: "NL-C-2002",
        companyName: "Al-Nile Trading Co",
        commercialRegisterNumber: "CR-222002",
        taxCardNumber: "TAX-222",
        contactEmail: "damietta@alnile.test",
        contactPhone: "+20572292002",
        city: "Damietta",
        country: "Egypt",
        accountStatus: "warning",
        maxAllowedDocuments: 20,
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      USER_ADMIN_1,
      JSON.stringify({
        _id: USER_ADMIN_1,
        email: "owner1@alnile.test",
        firstName: "Karim",
        lastName: "Owner",
        phone: "+201001110001",
        role: "customer_admin",
        customerId: CUST_TWIN_1,
        isSubAccount: false,
        status: "active",
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      USER_SUB_1,
      JSON.stringify({
        _id: USER_SUB_1,
        email: "sub1@alnile.test",
        firstName: "Sara",
        lastName: "Coordinator",
        phone: "", // Intentionally empty — must NEVER inherit company phone!
        role: "customer",
        customerId: CUST_TWIN_1,
        isSubAccount: true,
        jobTitle: "Logistics Coordinator",
        status: "active",
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      USER_ADMIN_2,
      JSON.stringify({
        _id: USER_ADMIN_2,
        email: "owner2@alnile.test",
        firstName: "Hossam",
        lastName: "Damietta",
        phone: "+201092220002",
        role: "customer_admin",
        customerId: CUST_TWIN_2,
        isSubAccount: false,
        status: "active",
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      USER_STAFF,
      JSON.stringify({
        _id: USER_STAFF,
        email: "staff@mob034.test",
        firstName: "Nourhan",
        lastName: "Staff",
        role: "staff",
        status: "active",
        staffPermissions: {
          staffCategory: "operations",
          readOnly: false,
          canReviewDocuments: true,
          canManageCustomers: true,
          canViewShipmentData: true,
        },
        createdAt: now,
        updatedAt: now,
      }),
    ),
    // One request per twin company
    db.prepare("INSERT INTO customer_requests (id, data) VALUES (?, ?)").bind(
      REQ_1,
      JSON.stringify({
        _id: REQ_1,
        trackingNumber: "NL20260341-1",
        customerId: CUST_TWIN_1,
        subject: "Alexandria Sea Shipment",
        status: "processing",
        services: [],
        timeline: [],
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO customer_requests (id, data) VALUES (?, ?)").bind(
      REQ_2,
      JSON.stringify({
        _id: REQ_2,
        trackingNumber: "NL20260342-1",
        customerId: CUST_TWIN_2,
        subject: "Damietta Free Zone Shipment",
        status: "quote_pending",
        services: [],
        timeline: [],
        createdAt: now,
        updatedAt: now,
      }),
    ),
  ])

  tokenCustomer = await createAccessToken({ userId: USER_ADMIN_1, email: "owner1@alnile.test", role: "customer_admin", customerId: CUST_TWIN_1 })
  tokenStaff = await createAccessToken({ userId: USER_STAFF, email: "staff@mob034.test", role: "staff" })
})

after(async () => {
  await simulator?.dispose()
  if (originalJwtSecret === undefined) delete process.env.JWT_SECRET
  else process.env.JWT_SECRET = originalJwtSecret
})

test("MOB-034 D1 AC #1 & #2: customer blocked with 403; twin companies disambiguated; sub-accounts isolated; requests scoped strictly to selected company", async () => {
  // 1. Customer is strictly blocked from all 3 directory endpoints
  assert.equal((await accountsHandler({ action: "customers-list", request: makeReq("/api/admin/customers", tokenCustomer) })).status, 403)
  assert.equal((await accountsHandler({ action: "customers-search", request: makeReq("/api/admin/customers/search?q=Al-Nile", tokenCustomer) })).status, 403)
  assert.equal((await accountsHandler({ action: "customer-get", id: CUST_TWIN_1, request: makeReq(`/api/admin/customers/${CUST_TWIN_1}`, tokenCustomer) })).status, 403)

  // 2. Staff search returns BOTH similarly named companies with distinct customerCode & CR
  const resSearch = await accountsHandler({
    action: "customers-search",
    request: makeReq("/api/admin/customers/search?q=Al-Nile", tokenStaff),
  })
  assert.equal(resSearch.status, 200)
  const found = parseAdminCustomersResponse(await resSearch.json())
  assert.equal(found.length, 2)
  const twin1 = found.find((c) => c.id === CUST_TWIN_1)
  const twin2 = found.find((c) => c.id === CUST_TWIN_2)
  assert.ok(twin1 && twin2)
  assert.equal(twin1.customerCode, "NL-C-1001")
  assert.equal(twin2.customerCode, "NL-C-2002")
  assert.notEqual(buildCompanyDisambiguator(twin1), buildCompanyDisambiguator(twin2))

  // 3. Company detail separates Company contacts from Primary Admin & Sub-Account (never mixes phones!)
  const resDetail = await accountsHandler({
    action: "customer-get",
    id: CUST_TWIN_1,
    request: makeReq(`/api/admin/customers/${CUST_TWIN_1}`, tokenStaff),
  })
  assert.equal(resDetail.status, 200)
  const staffCaps = resolveStaffCapabilities({
    role: "staff",
    rawPermissions: { staffCategory: "operations", canManageCustomers: true, canReviewDocuments: true },
  })
  const detail = parseAdminCustomerDetailResponse(await resDetail.json(), staffCaps)
  assert.ok(detail)
  assert.equal(detail.customer.contactPhone, "+2035421001")
  assert.equal(detail.primaryAdmins.length, 1)
  assert.equal(detail.primaryAdmins[0].phone, "+201001110001")
  assert.equal(detail.subAccounts.length, 1)
  assert.equal(detail.subAccounts[0].email, "sub1@alnile.test")
  assert.equal(detail.subAccounts[0].phone, null, "Sub-account phone must stay null and never copy company contactPhone")
  // Operations staff without finance access sees zero recentInvoices
  assert.equal(detail.recentInvoices.length, 0)

  // 4. Opening requests for Twin 1 returns ONLY Twin 1's request (ZERO leakage from Twin 2!)
  const resTwin1Reqs = await workflowHandler({
    action: "admin-requests-list",
    request: makeReq(`/api/admin/requests?customerId=${CUST_TWIN_1}`, tokenStaff),
  })
  assert.equal(resTwin1Reqs.status, 200)
  const reqData = await resTwin1Reqs.json()
  assert.equal(reqData.total, 1)
  assert.equal(reqData.requests[0]._id, REQ_1)
  assert.equal(reqData.requests[0].trackingNumber, "NL20260341-1")
})
