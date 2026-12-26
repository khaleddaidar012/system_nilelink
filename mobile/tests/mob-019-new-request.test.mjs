/**
 * MOB-019 — 2-Step New Service Request Validation, Draft Preservation &
 * Double-Tap / Reconnect Idempotency Unit Tests.
 */

import assert from "node:assert/strict"
import test from "node:test"
import {
  buildCreatePortalRequestPayload,
  createEmptyNewRequestDraft,
  NewRequestSubmitCoordinator,
  validateNewRequestStep1,
  validateNewRequestStep2,
} from "../src/portal/newRequestCore.ts"
import { NileLinkApiError } from "../src/services/apiContract.ts"

test("MOB-019: rejects subject < 3, description < 5, and missing shipping operationType WITHOUT losing draft inputs", () => {
  const draft = {
    ...createEmptyNewRequestDraft(),
    selectedServices: ["sea_freight", "customs_clearance"],
    shipmentDetails: { origin: "Shanghai", destination: "Damietta", containerCount: "٢", containerSize: "40ft" },
    operationType: "none",
    subject: "ab",
    description: "1234",
  }

  // Step 1 valid
  assert.deepEqual(validateNewRequestStep1(draft, "ar"), {})

  // Step 2 catches all 3 validation rules while leaving `draft` 100% untouched
  const errs = validateNewRequestStep2(draft, "ar")
  assert.ok(errs.operationType)
  assert.ok(errs.subject)
  assert.ok(errs.description)
  assert.equal(draft.subject, "ab")
  assert.equal(draft.description, "1234")
  assert.deepEqual(draft.selectedServices, ["sea_freight", "customs_clearance"])

  // Fixing values produces ONE payload with 2 services sharing the SINGLE shipmentDetails entry (Latin containerCount = 2)
  const validDraft = { ...draft, operationType: "import", subject: "Damietta Import", description: "40ft spare parts cargo" }
  assert.deepEqual(validateNewRequestStep2(validDraft, "en"), {})
  const payload = buildCreatePortalRequestPayload(validDraft)
  assert.equal(payload.services.length, 2)
  assert.equal(payload.services[0].details.containerCount, 2)
  assert.equal(payload.services[1].details.containerCount, 2)
  assert.equal(payload.services[0].details.origin, "Shanghai")
  assert.equal(payload.services[1].details.destination, "Damietta")
  assert.equal(payload.operationType, "import")
})

test("MOB-019: double-tap sends ONLY 1 call, and reconnect retry reuses the EXACT same Idempotency-Key", async () => {
  const coordinator = new NewRequestSubmitCoordinator()
  const draft = {
    ...createEmptyNewRequestDraft(),
    selectedServices: ["sea_freight", "customs_clearance"],
    operationType: "import",
    subject: "Damietta Spares",
    description: "Two 40ft containers to Damietta",
  }

  const seenKeys = []
  let attempts = 0

  // 1. Concurrent double-tap -> single-flight coordinator sends ONLY 1 request!
  const slowSend = async (_payload, idemKey) => {
    seenKeys.push(idemKey)
    attempts += 1
    await new Promise((r) => setTimeout(r, 40))
    if (attempts === 1) {
      throw new NileLinkApiError({
        code: "network_offline",
        message: "Connection dropped",
        retryable: true,
        allowAutoRetry: true,
      })
    }
    return {
      success: true,
      replayed: true,
      request: {
        _id: "00000000000000000000aa19",
        trackingNumber: "NL20260019-1",
        status: "document_required",
        operationType: "import",
        subject: draft.subject,
        services: [{ serviceKey: "sea_freight" }, { serviceKey: "customs_clearance" }],
      },
    }
  }

  const [tap1, tap2] = await Promise.all([
    coordinator.submit({ draft, locale: "ar", sendCreate: slowSend }),
    coordinator.submit({ draft, locale: "ar", sendCreate: slowSend }),
  ])
  assert.equal(attempts, 1)
  assert.equal(tap1.status, "uncertain_retryable")
  assert.equal(tap2.status, "uncertain_retryable")

  // 2. Reconnect retry reuses the EXACT SAME draftIdempotencyKey and returns server _id
  const retry = await coordinator.submit({ draft, locale: "ar", sendCreate: slowSend })
  assert.equal(retry.status, "submitted")
  assert.equal(retry.result.id, "00000000000000000000aa19")
  assert.equal(retry.result.trackingNumber, "NL20260019-1")
  assert.equal(seenKeys.length, 2)
  assert.equal(seenKeys[0], seenKeys[1])
})
