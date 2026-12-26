/**
 * MOB-017 Server-Side Service Requests Search, Multi-Filter, Pagination,
 * Cross-Company Isolation & Empty Account vs No Filter Matches —
 * Real Cloudflare D1 Test (Miniflare).
 */

import assert from "node:assert/strict"
import { after, before, test } from "node:test"
import { Miniflare } from "miniflare"
import { readD1MigrationStatements } from "../../scripts/d1/migrations.mjs"
import { createD1WorkflowHandler } from "../../lib/workflows/d1-handlers.ts"
import { ACCESS_COOKIE_NAME, createAccessToken } from "../../lib/auth/token-service.ts"
import {
  classifyEmptyRequestsState,
  DEFAULT_REQUESTS_FILTERS,
  parsePortalRequestsResponse,
} from "../../mobile/src/portal/serviceRequestsCore.ts"

const CUST_A = "000000000000000000000a17"
const CUST_B = "000000000000000000000b17"
const CUST_EMPTY = "000000000000000000000e17"
const USER_A = "000000000000000000000c17"
const USER_EMPTY = "000000000000000000000f17"

const REQ_A1 = "000000000000000000001017"
const REQ_A2 = "000000000000000000001117"
const REQ_A3 = "000000000000000000001217"
const REQ_B1 = "000000000000000000001917"

const SVC_A1 = "000000000000000000002017"
const SVC_A2 = "000000000000000000002117"
const SVC_A3 = "000000000000000000002217"

const originalJwtSecret = process.env.JWT_SECRET
let simulator, db, cookieA, cookieEmpty

before(async () => {
  process.env.JWT_SECRET = "mob017-test-secret-key-min-32-chars-0001"
  simulator = new Miniflare({
    modules: true,
    script: "export default { fetch() { return new Response('ok') } }",
    d1Databases: { DB: "mob017-requests-db" },
  })
  db = await simulator.getD1Database("DB")
  for (const statement of await readD1MigrationStatements()) {
    await db.prepare(statement).run()
  }

  const now = new Date().toISOString()
  await db.batch([
    db.prepare("INSERT INTO customers (id, data) VALUES (?, ?)").bind(
      CUST_A,
      JSON.stringify({ _id: CUST_A, companyName: "Alpha Trade", accountStatus: "active", createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO customers (id, data) VALUES (?, ?)").bind(
      CUST_B,
      JSON.stringify({ _id: CUST_B, companyName: "Beta Secret", accountStatus: "active", createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO customers (id, data) VALUES (?, ?)").bind(
      CUST_EMPTY,
      JSON.stringify({ _id: CUST_EMPTY, companyName: "Fresh Startup", accountStatus: "active", createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      USER_A,
      JSON.stringify({ _id: USER_A, email: "alpha@mob017.test", firstName: "Alpha", lastName: "User", role: "customer_admin", customerId: CUST_A, status: "active", createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      USER_EMPTY,
      JSON.stringify({ _id: USER_EMPTY, email: "empty@mob017.test", firstName: "Fresh", lastName: "User", role: "customer_admin", customerId: CUST_EMPTY, status: "active", createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO customer_requests (id, data) VALUES (?, ?)").bind(
      REQ_A1,
      JSON.stringify({ _id: REQ_A1, customerId: CUST_A, requestedBy: USER_A, trackingNumber: "NL20260117-1", subject: "Damietta Sea Import", operationType: "import", status: "processing", origin: "Shanghai", destination: "Damietta", services: [SVC_A1], createdAt: "2026-12-25T10:00:00.000Z", updatedAt: now }),
    ),
    db.prepare("INSERT INTO customer_requests (id, data) VALUES (?, ?)").bind(
      REQ_A2,
      JSON.stringify({ _id: REQ_A2, customerId: CUST_A, requestedBy: USER_A, trackingNumber: "NL20260118-1", subject: "Jeddah Air Export", operationType: "export", status: "quote_provided", origin: "Cairo", destination: "Jeddah", services: [SVC_A2], createdAt: "2026-12-24T10:00:00.000Z", updatedAt: now }),
    ),
    db.prepare("INSERT INTO customer_requests (id, data) VALUES (?, ?)").bind(
      REQ_A3,
      JSON.stringify({ _id: REQ_A3, customerId: CUST_A, requestedBy: USER_A, trackingNumber: "NL20260119-1", subject: "Alexandria Completed Sea", operationType: "import", status: "completed", origin: "Hamburg", destination: "Alexandria", services: [SVC_A3], createdAt: "2026-12-20T10:00:00.000Z", updatedAt: now }),
    ),
    db.prepare("INSERT INTO customer_requests (id, data) VALUES (?, ?)").bind(
      REQ_B1,
      JSON.stringify({ _id: REQ_B1, customerId: CUST_B, trackingNumber: "NL20269999-1", subject: "Damietta Sea Import Secret Beta", operationType: "import", status: "processing", services: [], createdAt: "2026-12-26T10:00:00.000Z", updatedAt: now }),
    ),
    db.prepare("INSERT INTO request_services (id, data) VALUES (?, ?)").bind(
      SVC_A1,
      JSON.stringify({ _id: SVC_A1, requestId: REQ_A1, serviceKey: "sea_freight", status: "active", createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO request_services (id, data) VALUES (?, ?)").bind(
      SVC_A2,
      JSON.stringify({ _id: SVC_A2, requestId: REQ_A2, serviceKey: "air_freight", status: "pending", createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO request_services (id, data) VALUES (?, ?)").bind(
      SVC_A3,
      JSON.stringify({ _id: SVC_A3, requestId: REQ_A3, serviceKey: "sea_freight", status: "completed", createdAt: now, updatedAt: now }),
    ),
  ])

  const tokenA = await createAccessToken({ userId: USER_A, email: "alpha@mob017.test", role: "customer_admin", customerId: CUST_A, firstName: "Alpha", lastName: "User" })
  const tokenEmpty = await createAccessToken({ userId: USER_EMPTY, email: "empty@mob017.test", role: "customer_admin", customerId: CUST_EMPTY, firstName: "Fresh", lastName: "User" })
  cookieA = `${ACCESS_COOKIE_NAME}=${tokenA}`
  cookieEmpty = `${ACCESS_COOKIE_NAME}=${tokenEmpty}`
})

after(async () => {
  process.env.JWT_SECRET = originalJwtSecret
  if (simulator) await simulator.dispose()
})

test("MOB-017 D1: server-side multi-filters, search, pagination, company isolation, and empty_account vs no_filter_matches", async () => {
  const workflow = createD1WorkflowHandler(db)
  const fetchList = async (cookie, query = "") => {
    const res = await workflow({
      action: "requests-list",
      request: new Request(`https://nilelinklogistics.com/api/portal/requests${query}`, {
        method: "GET",
        headers: { cookie },
      }),
    })
    assert.equal(res.status, 200)
    return parsePortalRequestsResponse(await res.json())
  }

  // 1. Unfiltered Company A list returns all 3 Company A records and ZERO Company B records
  const fullA = await fetchList(cookieA)
  assert.equal(fullA.accountTotal, 3)
  assert.equal(fullA.total, 3)
  assert.equal(fullA.requests.some((r) => r.id === REQ_B1), false)

  // 2. Two simultaneous filters: status=processing & serviceKey=sea_freight
  const twoFilters = await fetchList(cookieA, "?status=processing&serviceKey=sea_freight")
  assert.equal(twoFilters.accountTotal, 3)
  assert.equal(twoFilters.total, 1)
  assert.equal(twoFilters.requests[0].trackingNumber, "NL20260117-1")

  // 3. Server-side search `q=Jeddah`
  const searchRes = await fetchList(cookieA, "?q=Jeddah")
  assert.equal(searchRes.total, 1)
  assert.equal(searchRes.requests[0].trackingNumber, "NL20260118-1")

  // 4. Explicit pagination (`page=2&limit=2`)
  const page2 = await fetchList(cookieA, "?page=2&limit=2")
  assert.equal(page2.total, 3)
  assert.equal(page2.pages, 2)
  assert.equal(page2.requests.length, 1)
  assert.equal(page2.requests[0].trackingNumber, "NL20260119-1")

  // 5. No filter matches on Company A vs Empty Account on Company C
  const noMatch = await fetchList(cookieA, "?status=cancelled&operationType=export")
  assert.equal(noMatch.total, 0)
  assert.equal(noMatch.accountTotal, 3)
  assert.equal(
    classifyEmptyRequestsState({
      itemsCount: noMatch.requests.length,
      accountTotal: noMatch.accountTotal,
      filters: { ...DEFAULT_REQUESTS_FILTERS, status: "cancelled", operationType: "export" },
      searchQuery: "",
    }),
    "no_filter_matches",
  )

  const emptyAccount = await fetchList(cookieEmpty)
  assert.equal(emptyAccount.total, 0)
  assert.equal(emptyAccount.accountTotal, 0)
  assert.equal(
    classifyEmptyRequestsState({
      itemsCount: emptyAccount.requests.length,
      accountTotal: emptyAccount.accountTotal,
      filters: DEFAULT_REQUESTS_FILTERS,
      searchQuery: "",
    }),
    "empty_account",
  )
})
