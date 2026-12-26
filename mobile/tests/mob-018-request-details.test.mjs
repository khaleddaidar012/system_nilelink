/**
 * MOB-018 — Request Details, Live Execution Timeline, Identifier Separation &
 * Cold-Start Single-Request Loading Unit Tests.
 */

import assert from "node:assert/strict"
import test from "node:test"
import {
  createIsolatedWebPreviewRequestDetails,
  loadSingleRequestDetails,
  parseRequestDetailsBundle,
} from "../src/portal/requestDetailsCore.ts"

test("MOB-018: preserves exact server stage order & completedAt and never marks unconfirmed stages completed", () => {
  const parsed = parseRequestDetailsBundle({
    requestId: "req_18_order",
    trackingRaw: {
      processing: true,
      completed: false,
      request: {
        id: "req_18_order",
        trackingNumber: "NL20260018-1",
        subject: "Damietta Import",
        status: "processing",
        operationType: "import",
        ucrStatus: "provided_by_admin",
        ucrValue: "ACID-9018",
        createdAt: "2026-12-20T08:00:00.000Z",
        updatedAt: "2026-12-25T10:00:00.000Z",
        timeline: [
          { eventId: "e1", status: "submitted", title: "Submitted", createdAt: "2026-12-20T08:00:00.000Z" },
          { eventId: "e2", status: "processing", title: "Stage 1 Done", createdAt: "2026-12-25T10:00:00.000Z" },
        ],
      },
      shipment: {
        id: "ship_18",
        booking: "BK-MSC-1800",
        ucr: "ACID-9018",
        containerCount: 2,
        containerSize: "40ft",
        containers: ["MSCU1000018", "MSCU1000019"],
      },
      serviceTracking: [
        {
          serviceId: "svc_1",
          serviceKey: "customs_clearance",
          executionOrder: 1,
          executionLocked: false,
          isCompleted: false,
          stages: [
            { stageKey: "s1", labelAr: "توثيق UCR", labelEn: "UCR Verified", status: "completed", completedAt: "2026-12-25T10:00:00.000Z" },
            { stageKey: "s2", labelAr: "الفحص", labelEn: "Inspection", status: "in_progress", completedAt: "2026-12-26T00:00:00.000Z" },
            { stageKey: "s3", labelAr: "الإفراج", labelEn: "Release", status: "not_started", completedAt: null },
          ],
        },
      ],
    },
    quotesRaw: { quote: { _id: "qt_18", quoteNumber: "NL-QT-18", status: "accepted", totalAmount: 30000, currency: "EGP" }, items: [] },
    invoicesRaw: { invoices: [{ id: "inv_18", invoiceNumber: "INV-18", currency: "EGP", total: "30000", status: "published" }] },
    finalDocsRaw: { files: [] },
  })

  // Exact stage order and strict completedAt handling (uncompleted stages NEVER have completedAt)
  const stages = parsed.serviceTracking[0].stages
  assert.deepEqual(stages.map((s) => s.stageKey), ["s1", "s2", "s3"])
  assert.equal(stages[0].status, "completed")
  assert.equal(stages[0].completedAt, "2026-12-25T10:00:00.000Z")
  assert.equal(stages[1].status, "in_progress")
  assert.equal(stages[1].completedAt, null)
  assert.equal(stages[2].status, "not_started")
  assert.equal(stages[2].completedAt, null)

  // Identifiers are strictly distinct
  assert.equal(parsed.identifiers.requestNumber, "NL20260018-1")
  assert.equal(parsed.identifiers.ucr, "ACID-9018")
  assert.equal(parsed.identifiers.bookingNumber, "BK-MSC-1800")
  assert.deepEqual(parsed.identifiers.containers, ["MSCU1000018", "MSCU1000019"])

  // Linked Quote and Invoice preserved by exact IDs
  assert.equal(parsed.quote?.id, "qt_18")
  assert.equal(parsed.invoices[0]?.id, "inv_18")
})

test("MOB-018: absent UCR, booking, and containers NEVER fabricate dummy values", () => {
  const noUcr = createIsolatedWebPreviewRequestDetails("ar", "no_ucr")
  assert.equal(noUcr.identifiers.requestNumber, "NL20260039-1")
  assert.equal(noUcr.identifiers.ucr, null)
  assert.equal(noUcr.identifiers.bookingNumber, null)
  assert.deepEqual(noUcr.identifiers.containers, [])
  assert.equal(noUcr.identifiers.containerCount, null)
  // Only genuinely available actions show (provide_ucr & complete_documents)
  assert.deepEqual(noUcr.availableActions.map((a) => a.type), ["provide_ucr", "complete_documents"])
})

test("MOB-018: cold-start single request loader tolerates secondary failure and hides actions on completed requests", async () => {
  const calledEndpoints = []
  const data = await loadSingleRequestDetails({
    requestId: "req_cold_18",
    fetchTracking: async (id) => {
      calledEndpoints.push(`tracking:${id}`)
      return {
        processing: false,
        completed: true,
        request: {
          id,
          trackingNumber: "NL20260099-1",
          subject: "Closed Order",
          status: "completed",
          operationType: "export",
          ucrStatus: "requested_from_customer",
          ucrValue: null,
        },
        shipment: null,
        serviceTracking: [],
      }
    },
    fetchQuotes: async (id) => {
      calledEndpoints.push(`quotes:${id}`)
      return { quote: null, items: [] }
    },
    fetchInvoices: async (id) => {
      calledEndpoints.push(`invoices:${id}`)
      throw new Error("Transient 503")
    },
    fetchFinalDocuments: async (id) => {
      calledEndpoints.push(`finalDocs:${id}`)
      return { files: [{ id: "doc_99", title: "BL", fileName: "bl.pdf", mimeType: "application/pdf", createdAt: "2026-12-26T00:00:00.000Z" }] }
    },
  })

  // Strictly single-request reads — never fetched all shipments or print export
  assert.deepEqual(calledEndpoints, [
    "tracking:req_cold_18",
    "quotes:req_cold_18",
    "invoices:req_cold_18",
    "finalDocs:req_cold_18",
  ])
  assert.equal(data.partialErrors.invoices, true)
  assert.equal(data.finalDocuments[0]?.id, "doc_99")
  // Completed request exposes ZERO mutation CTAs
  assert.equal(data.availableActions.length, 0)
})
