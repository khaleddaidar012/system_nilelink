/**
 * MOB-032 — Update Milestone Sheet Core, Double-Submit Guard, App-Resume Deduplication,
 * 409 Stale Revision Conflict & Zero-Notification-On-Failure Unit Tests.
 */

import assert from "node:assert/strict"
import test from "node:test"
import {
  buildMilestoneIdempotencyKey,
  MilestoneSaveCoordinator,
  validateMilestoneUpdateDraft,
} from "../src/staff/milestoneUpdateCore.ts"
import { createIsolatedWebPreviewManageRequest } from "../src/staff/teamRequestsCore.ts"
import { createIsolatedWebPreviewStaffOverview } from "../src/staff/teamOverviewCore.ts"
import { NileLinkApiError } from "../src/services/apiContract.ts"

test("MOB-032 AC #1: double-tap save fires strictly ONE request, re-reads tracking, and app-resume replay emits strictly ONE event", async () => {
  const adminCaps = createIsolatedWebPreviewStaffOverview("super_admin", "ar").capabilities
  const bundle = createIsolatedWebPreviewManageRequest("req_team_0049", "ar")
  const [inland] = bundle.orderedTrackingServices

  const idemKey = buildMilestoneIdempotencyKey({
    userId: "staff_me",
    requestId: bundle.request.id,
    serviceId: inland.id,
    stageKey: "factory_departure",
    nextStatus: "completed",
    expectedRevision: inland.revision,
    intentNonce: "tap1",
  })

  const draft = {
    serviceId: inland.id,
    stageKey: "factory_departure",
    nextStatus: "completed",
    expectedRevision: inland.revision,
    customerNote: "Truck left factory towards Damietta",
    internalNote: "Driver ref #882 — internal only",
    idempotencyKey: idemKey,
  }

  let serverCalls = 0
  let refetchCalls = 0
  const emittedEvents = []

  const coordinator = new MilestoneSaveCoordinator()

  // Simulate rapid double-tap (concurrent submit calls)
  const [first, second] = await Promise.all([
    coordinator.submit({
      bundle,
      capabilities: adminCaps,
      draft,
      saveStage: async () => {
        serverCalls += 1
        await new Promise((r) => setTimeout(r, 25))
        return { success: true, changed: true, replayed: false, eventId: "evt_032_1", revision: 3 }
      },
      refetchTracking: async () => {
        refetchCalls += 1
      },
      onSingleSuccessEvent: (eventId) => emittedEvents.push(eventId),
    }),
    coordinator.submit({
      bundle,
      capabilities: adminCaps,
      draft,
      saveStage: async () => {
        serverCalls += 1
        return { success: true, changed: true, replayed: false, eventId: "evt_032_dup", revision: 3 }
      },
      refetchTracking: async () => {
        refetchCalls += 1
      },
      onSingleSuccessEvent: (eventId) => emittedEvents.push(eventId),
    }),
  ])

  assert.equal(first.status, "saved")
  assert.equal(second.status, "ignored_in_flight")
  assert.equal(serverCalls, 1, "Double-tap MUST only send ONE HTTP PUT")
  assert.equal(refetchCalls, 1, "Must re-read tracking once after save")
  assert.deepEqual(emittedEvents, ["evt_032_1"])

  // Simulate app resume re-submitting the same intent -> server returns replayed: true with same eventId
  const resumed = await coordinator.submit({
    bundle,
    capabilities: adminCaps,
    draft,
    saveStage: async () => ({
      success: true,
      changed: false,
      replayed: true,
      eventId: "evt_032_1",
      revision: 3,
    }),
    refetchTracking: async () => {
      refetchCalls += 1
    },
    onSingleSuccessEvent: (eventId) => emittedEvents.push(eventId),
  })

  assert.equal(resumed.status, "saved")
  assert.equal(resumed.replayed, true)
  assert.equal(resumed.emittedEvent, false)
  assert.deepEqual(emittedEvents, ["evt_032_1"], "Resume replay MUST NOT emit a duplicate event")
})

test("MOB-032 AC #2: stale revision 409 and failed save emit ZERO success events, and reopen validation enforces correction note", async () => {
  const adminCaps = createIsolatedWebPreviewStaffOverview("super_admin", "en").capabilities
  const bundle = createIsolatedWebPreviewManageRequest("req_team_0049", "en")
  const [inland] = bundle.orderedTrackingServices

  const draft = {
    serviceId: inland.id,
    stageKey: "factory_departure",
    nextStatus: "completed",
    expectedRevision: inland.revision,
    customerNote: "Update",
    internalNote: "",
    idempotencyKey: "mob32_conflict_test_1",
  }

  let successCount = 0
  let refetchCount = 0
  const coordinator = new MilestoneSaveCoordinator()

  // 1. Server returns 409 Conflict -> returns conflict state, ZERO success alert, waits for explicit Reload
  const conflictRes = await coordinator.submit({
    bundle,
    capabilities: adminCaps,
    draft,
    saveStage: async () => {
      throw new NileLinkApiError({
        code: "conflict",
        httpStatus: 409,
        serverMessage: "Service changed. Reload first",
        retryable: false,
        allowAutoRetry: false,
      })
    },
    refetchTracking: async () => {
      refetchCount += 1
    },
    onSingleSuccessEvent: () => {
      successCount += 1
    },
  })
  assert.equal(conflictRes.status, "conflict")
  assert.equal(successCount, 0)
  assert.equal(refetchCount, 0)

  // 2. Server returns 500 error -> returns error state, ZERO success alert
  const errorRes = await coordinator.submit({
    bundle,
    capabilities: adminCaps,
    draft,
    saveStage: async () => {
      throw new NileLinkApiError({
        code: "server_error",
        httpStatus: 500,
        serverMessage: "Internal error",
        retryable: true,
        allowAutoRetry: false,
      })
    },
    refetchTracking: async () => {
      refetchCount += 1
    },
    onSingleSuccessEvent: () => {
      successCount += 1
    },
  })
  assert.equal(errorRes.status, "error")
  assert.equal(successCount, 0)

  // 3. Reopening a completed stage without a correction note fails validation
  const reopenNoNote = validateMilestoneUpdateDraft({
    bundle,
    capabilities: adminCaps,
    draft: {
      serviceId: inland.id,
      stageKey: "factory_arrival", // already completed
      nextStatus: "in_progress",
      expectedRevision: inland.revision,
      customerNote: "",
      internalNote: "",
      idempotencyKey: "mob32_reopen_1",
    },
  })
  assert.equal(reopenNoNote.valid, false)
  assert.equal(reopenNoNote.code, "correction_note_required")

  // Reopening with an internal correction note passes validation for super_admin
  const reopenWithNote = validateMilestoneUpdateDraft({
    bundle,
    capabilities: adminCaps,
    draft: {
      serviceId: inland.id,
      stageKey: "factory_arrival",
      nextStatus: "in_progress",
      expectedRevision: inland.revision,
      customerNote: "",
      internalNote: "Driver reported wrong gate timestamp",
      idempotencyKey: "mob32_reopen_2",
    },
  })
  assert.equal(reopenWithNote.valid, true)
})
