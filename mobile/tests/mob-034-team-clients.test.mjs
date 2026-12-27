/**
 * MOB-034 — Team Clients Directory, Similar-Name Disambiguation, Sub-Account Separation,
 * Stale-Safe Search Cancellation & Zero-Stale-Results-On-Error Unit Tests.
 */

import assert from "node:assert/strict"
import test from "node:test"
import {
  buildCompanyDisambiguator,
  ClientDirectorySearchController,
  createIsolatedWebPreviewClientDetail,
  createIsolatedWebPreviewClients,
  parseAdminCustomerDetailResponse,
} from "../src/staff/teamClientsCore.ts"
import {
  createIsolatedWebPreviewTeamRequests,
  filterTeamRequestsLocally,
} from "../src/staff/teamRequestsCore.ts"
import { createIsolatedWebPreviewStaffOverview } from "../src/staff/teamOverviewCore.ts"
import { canAccessRoute } from "../src/navigation/routingCore.ts"

test("MOB-034 AC #1: two similarly named companies are unmistakably disambiguated, sub-accounts never mix company phone, and selecting one opens ONLY its requests", () => {
  const adminCaps = createIsolatedWebPreviewStaffOverview("super_admin", "ar").capabilities
  const docsCaps = createIsolatedWebPreviewStaffOverview("docs_staff", "ar").capabilities
  const clients = createIsolatedWebPreviewClients("ar")

  // First two companies share the exact same Arabic companyName
  const [alexZanaty, damiettaZanaty] = clients
  assert.equal(alexZanaty.companyName, damiettaZanaty.companyName)
  assert.notEqual(alexZanaty.id, damiettaZanaty.id)
  assert.notEqual(alexZanaty.customerCode, damiettaZanaty.customerCode)
  assert.notEqual(buildCompanyDisambiguator(alexZanaty), buildCompanyDisambiguator(damiettaZanaty))

  // Inspect detail context for Alex Zanaty -> sub-account has null personal phone (NOT company phone!)
  const detailAdmin = createIsolatedWebPreviewClientDetail(alexZanaty.id, "ar", adminCaps)
  assert.equal(detailAdmin.customer.contactPhone, "+20 3 542 1100")
  assert.equal(detailAdmin.primaryAdmins.length, 1)
  assert.equal(detailAdmin.subAccounts.length, 1)
  assert.equal(
    detailAdmin.subAccounts[0].phone,
    null,
    "Sub-account phone MUST stay null and NEVER inherit company contactPhone",
  )
  assert.ok(detailAdmin.recentInvoices.length > 0)

  // Docs-only staff detail strips financial recentInvoices (defense-in-depth)
  const detailDocs = createIsolatedWebPreviewClientDetail(alexZanaty.id, "ar", docsCaps)
  assert.equal(detailDocs.recentInvoices.length, 0)

  // Selecting Alex Zanaty opens ONLY Alex Zanaty's requests (never Damietta twin or Delta!)
  const allReqs = createIsolatedWebPreviewTeamRequests("ar")
  const alexReqs = filterTeamRequestsLocally(allReqs, {
    q: "",
    status: "all",
    customerId: alexZanaty.id,
    assignedFilter: "all",
  })
  assert.equal(alexReqs.length, 1)
  assert.equal(alexReqs[0].customer.id, alexZanaty.id)

  const damiettaReqs = filterTeamRequestsLocally(allReqs, {
    q: "",
    status: "all",
    customerId: damiettaZanaty.id,
    assignedFilter: "all",
  })
  assert.equal(damiettaReqs.length, 0)
})

test("MOB-034 AC #2: debounced search controller drops stale out-of-order responses, clears results on search error, and blocks customer roles", async () => {
  const clients = createIsolatedWebPreviewClients("en")
  const controller = new ClientDirectorySearchController()

  // 1. Successful search for Zanaty
  const s1 = await controller.runSearch({
    query: "Zanaty",
    fetcher: async () => clients.slice(0, 2),
  })
  assert.equal(s1.status, "ready")
  assert.equal(s1.results.length, 2)

  // 2. Race condition: Slow query "Delta" superseded by fast query "RedSea"
  let resolveSlow
  const slowPromise = controller.runSearch({
    query: "Delta",
    fetcher: async (_q, signal) =>
      new Promise((resolve, reject) => {
        resolveSlow = () => {
          if (signal.aborted) reject(new Error("aborted"))
          else resolve([clients[2]])
        }
      }),
  })
  const fastResult = await controller.runSearch({
    query: "RedSea",
    fetcher: async () => [clients[3]],
  })
  resolveSlow()
  await slowPromise

  assert.equal(fastResult.status, "ready")
  assert.equal(controller.getState().results.length, 1)
  assert.equal(controller.getState().results[0].id, "cust_redsea")

  // 3. Search error MUST immediately clear prior company results (ZERO stale data shown on error!)
  const failedState = await controller.runSearch({
    query: "NonExistent",
    fetcher: async () => {
      throw new Error("Network timeout")
    },
  })
  assert.equal(failedState.status, "error")
  assert.deepEqual(
    failedState.results,
    [],
    "Search failure MUST clear previous company results completely",
  )

  // 4. Customer roles strictly blocked from staff_customers & detail parser
  assert.equal(canAccessRoute("staff_customers", "customer"), false)
  assert.equal(canAccessRoute("staff_customers", "customer_admin"), false)
  assert.equal(canAccessRoute("staff_customers", "staff"), true)
  assert.equal(
    parseAdminCustomerDetailResponse(
      { customer: { id: "c1", companyName: "Test" } },
      { ...createIsolatedWebPreviewStaffOverview("super_admin", "en").capabilities, role: "customer_admin" },
    ),
    null,
  )
})
