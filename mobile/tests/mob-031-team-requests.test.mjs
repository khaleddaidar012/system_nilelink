/**
 * MOB-031 — Team Requests Queue, Filter Preservation, Multi-Service Ordering,
 * Locked Service Dependencies & Direct Unavailable Stage Guard Unit Tests.
 */

import assert from "node:assert/strict"
import test from "node:test"
import {
  applyReturnedRequestPatch,
  createIsolatedWebPreviewManageRequest,
  createIsolatedWebPreviewTeamRequests,
  filterTeamRequestsLocally,
  resolveAllowedRequestActions,
  validateDirectStageExecutionGuard,
} from "../src/staff/teamRequestsCore.ts"
import { createIsolatedWebPreviewStaffOverview } from "../src/staff/teamOverviewCore.ts"
import { canAccessRoute } from "../src/navigation/routingCore.ts"

test("MOB-031 AC #1: selecting a request from a filtered list opens the exact customer, and returning preserves filters while reflecting status updates", () => {
  const all = createIsolatedWebPreviewTeamRequests("ar")
  const activeFilters = {
    q: "الزناتي",
    status: "processing",
    customerId: "cust_zanaty",
    assignedFilter: "me",
  }

  const filtered = filterTeamRequestsLocally(all, activeFilters, "staff_me")
  assert.equal(filtered.length, 1)
  assert.equal(filtered[0].id, "req_team_0049")
  assert.equal(filtered[0].customer.id, "cust_zanaty")
  assert.match(filtered[0].customer.companyName, /الزناتي/)

  // Open detail for selected item -> verify exact customer & request match
  const detail = createIsolatedWebPreviewManageRequest(filtered[0].id, "ar")
  assert.equal(detail.request.id, "req_team_0049")
  assert.equal(detail.request.customer.id, "cust_zanaty")
  assert.equal(detail.request.trackingNumber, "NL20260049-1")

  // Simulate status update while inside Manage Request & returning to filtered list
  const updatedAll = applyReturnedRequestPatch(all, {
    id: "req_team_0049",
    status: "completed",
    updatedAt: "2026-12-27T18:00:00Z",
  })

  // Active filters stay preserved intact: `status: "processing"` now accurately excludes completed request
  assert.equal(activeFilters.q, "الزناتي")
  assert.equal(activeFilters.status, "processing")
  assert.equal(filterTeamRequestsLocally(updatedAll, activeFilters, "staff_me").length, 0)

  // Switching status filter to "all" (keeping search query & customer) shows updated status!
  const withUpdatedStatus = filterTeamRequestsLocally(
    updatedAll,
    { ...activeFilters, status: "all" },
    "staff_me",
  )
  assert.equal(withUpdatedStatus.length, 1)
  assert.equal(withUpdatedStatus[0].status, "completed")
  assert.equal(withUpdatedStatus[0].updatedAt, "2026-12-27T18:00:00Z")
})

test("MOB-031 AC #2: multi-service request separates general vs service status, enforces locked service order, and blocks direct unavailable stage execution", () => {
  const adminCaps = createIsolatedWebPreviewStaffOverview("super_admin", "ar").capabilities
  const designerCaps = createIsolatedWebPreviewStaffOverview("designer", "ar").capabilities
  const bundle = createIsolatedWebPreviewManageRequest("req_team_0049", "ar")

  // General request status is "processing", distinct from individual service statuses
  assert.equal(bundle.request.status, "processing")
  assert.equal(bundle.orderedTrackingServices.length, 3)

  const [inland, customs, sea] = bundle.orderedTrackingServices
  assert.equal(inland.executionOrder, 1)
  assert.equal(inland.status, "active")
  assert.equal(inland.executionLocked, false)

  assert.equal(customs.executionOrder, 2)
  assert.equal(customs.status, "pending")
  assert.equal(customs.executionLocked, true)
  assert.equal(customs.waitingForService, "inland_transportation")

  assert.equal(sea.executionOrder, 3)
  assert.equal(sea.executionLocked, true)

  // 1. Direct attempt to execute locked service #2 MUST be rejected!
  const lockedVerdict = validateDirectStageExecutionGuard({
    bundle,
    capabilities: adminCaps,
    serviceId: customs.id,
    stageKey: "ucr",
    nextStatus: "completed",
  })
  assert.equal(lockedVerdict.allowed, false)
  assert.equal(lockedVerdict.code, "service_locked")

  // 2. Direct attempt to skip ahead to an out-of-order stage on unlocked service #1 MUST be rejected!
  const outOfOrderVerdict = validateDirectStageExecutionGuard({
    bundle,
    capabilities: adminCaps,
    serviceId: inland.id,
    stageKey: "port_return",
    nextStatus: "completed",
  })
  assert.equal(outOfOrderVerdict.allowed, false)
  assert.equal(outOfOrderVerdict.code, "prior_stage_incomplete")

  // 3. Valid next unlocked stage on service #1 IS allowed for authorized staff
  const validVerdict = validateDirectStageExecutionGuard({
    bundle,
    capabilities: adminCaps,
    serviceId: inland.id,
    stageKey: "factory_departure",
    nextStatus: "completed",
  })
  assert.equal(validVerdict.allowed, true)

  // 4. Read-only Designer MUST be blocked from executing any stage and sees zero mutation actions
  const designerVerdict = validateDirectStageExecutionGuard({
    bundle,
    capabilities: designerCaps,
    serviceId: inland.id,
    stageKey: "factory_departure",
    nextStatus: "completed",
  })
  assert.equal(designerVerdict.allowed, false)
  assert.equal(designerVerdict.code, "forbidden")

  const designerActions = resolveAllowedRequestActions(bundle, designerCaps)
  assert.equal(designerActions.canPriceService, false)
  assert.equal(designerActions.canUpdateExecutionStage, false)
  assert.equal(designerActions.canStartProcessing, false)

  // 5. Quote-pending request exposes Pricing action to authorized admin, NOT stage execution
  const quotePendingBundle = createIsolatedWebPreviewManageRequest("req_team_0051", "en")
  const quoteActions = resolveAllowedRequestActions(quotePendingBundle, adminCaps)
  assert.equal(quoteActions.canPriceService, true)
  assert.equal(quoteActions.canUpdateExecutionStage, false)

  // 6. Customer roles are strictly blocked from opening staff_requests & staff_manage_request
  assert.equal(canAccessRoute("staff_requests", "customer"), false)
  assert.equal(canAccessRoute("staff_requests", "customer_admin"), false)
  assert.equal(canAccessRoute("staff_manage_request", "customer_admin"), false)
  assert.equal(canAccessRoute("staff_requests", "staff"), true)
  assert.equal(canAccessRoute("staff_manage_request", "super_admin"), true)
})
