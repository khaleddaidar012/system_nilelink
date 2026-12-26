/**
 * MOB-023 — Documents Vault Scope Separation, Archived Filtering,
 * Internal Review Notes Stripping, Expiry Classification & Expired Session Download Block Tests.
 */

import assert from "node:assert/strict"
import test from "node:test"
import {
  computeDocumentExpiryMetrics,
  filterDocumentsByStatus,
  parsePortalDocumentsResponse,
} from "../src/portal/documentsCore.ts"
import { parseDeepLinkDestination } from "../src/navigation/routingCore.ts"
import { NileLinkHttpClient } from "../src/services/apiClientCore.ts"

test("MOB-023: separates account docs from per-request docs without mixing, excludes archived/superseded docs, and strips internal reviewNotes", () => {
  const now = Date.parse("2026-12-26T12:00:00.000Z")
  const raw = {
    quota: { used: 2, max: 20 },
    documents: [
      {
        id: "doc_acc_1",
        entityType: "Customer",
        entityId: "cust_a",
        title: "Tax Card",
        category: "tax_card",
        fileName: "tax_card.pdf",
        fileSize: 240000,
        mimeType: "application/pdf",
        status: "approved",
        expiryDate: "2027-01-01T00:00:00.000Z", // 6 days left -> expiring_soon
        reviewNotes: "INTERNAL_STAFF_NOTE_A",
      },
      {
        id: "doc_acc_archived",
        entityType: "Customer",
        entityId: "cust_a",
        title: "Old Archived CR",
        category: "commercial_register",
        fileName: "old_cr.pdf",
        status: "approved",
        isArchived: true,
      },
      {
        id: "doc_acc_superseded",
        entityType: "Customer",
        entityId: "cust_a",
        title: "Superseded CR",
        category: "commercial_register",
        fileName: "superseded.pdf",
        status: "approved",
        supersededBy: "doc_acc_1",
      },
      {
        id: "doc_req_1",
        entityType: "CustomerRequest",
        entityId: "req_1",
        requestTrackingNumber: "NL20260001-1",
        title: "Packing List R1",
        category: "packing_list",
        fileName: "pl_r1.pdf",
        fileSize: 120000,
        mimeType: "application/pdf",
        status: "rejected",
        rejectionReason: "Missing stamp on page 2",
        reviewNotes: "CONFIDENTIAL_INTERNAL_COMMENT",
      },
      {
        id: "doc_req_2",
        entityType: "CustomerRequest",
        entityId: "req_2",
        requestTrackingNumber: "NL20260002-1",
        title: "AWB R2",
        category: "bill_of_lading",
        fileName: "awb_r2.pdf",
        fileSize: 180000,
        mimeType: "application/pdf",
        status: "approved",
      },
    ],
  }

  const vault = parsePortalDocumentsResponse(raw, now)
  // Archived & superseded strictly excluded
  assert.equal(vault.allDocuments.length, 3)
  assert.equal(vault.allDocuments.some((d) => d.id === "doc_acc_archived"), false)
  assert.equal(vault.allDocuments.some((d) => d.id === "doc_acc_superseded"), false)

  // ZERO internal reviewNotes leak
  const serialized = JSON.stringify(vault)
  assert.equal(serialized.includes("INTERNAL_STAFF_NOTE_A"), false)
  assert.equal(serialized.includes("CONFIDENTIAL_INTERNAL_COMMENT"), false)

  // Account vs Request separation + zero cross-request mixing
  assert.equal(vault.accountDocuments.length, 1)
  assert.equal(vault.accountDocuments[0]?.effectiveStatus, "expiring_soon")
  assert.equal(vault.accountDocuments[0]?.daysUntilExpiry, 6)
  assert.equal(vault.quota.used, 2)
  assert.equal(vault.quota.remaining, 18)

  assert.equal(vault.requestDocumentGroups.length, 2)
  const g1 = vault.requestDocumentGroups.find((g) => g.requestId === "req_1")
  const g2 = vault.requestDocumentGroups.find((g) => g.requestId === "req_2")
  assert.equal(g1?.documents.length, 1)
  assert.equal(g1?.documents[0]?.rejectionReason, "Missing stamp on page 2")
  assert.equal(g2?.documents.length, 1)
  assert.equal(g2?.documents[0]?.effectiveStatus, "approved")

  assert.equal(filterDocumentsByStatus(vault.allDocuments, "expiring").length, 1)
  assert.equal(filterDocumentsByStatus(vault.allDocuments, "rejected").length, 1)

  // Expiry notification deep link resolves directly to the exact document ID
  const parsedLink = parseDeepLinkDestination("nilelink://documents/doc_acc_1")
  assert.equal(parsedLink?.entityType, "document")
  assert.equal(parsedLink?.entityId, "doc_acc_1")

  // Expired calculation accuracy
  const expiredMetrics = computeDocumentExpiryMetrics("approved", "2026-12-20T00:00:00.000Z", now)
  assert.equal(expiredMetrics.effectiveStatus, "expired")
})

test("MOB-023: downloadPortalDocument stops immediately on expired session (401) and verifies authorized download", async () => {
  // 1. Expired session (401 on download + failed refresh) -> throws session_expired immediately!
  const expiredClient = new NileLinkHttpClient({
    baseUrl: "https://nilelinklogistics.com",
    fetchImpl: async () =>
      new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { "content-type": "application/json" },
      }),
  })
  await assert.rejects(
    () => expiredClient.downloadPortalDocument("doc_acc_1"),
    (err) => err?.code === "session_expired",
  )

  // 2. Authorized download returns exact bytes & UTF-8 decoded filename
  const payload = new TextEncoder().encode("PDF-CONTENT-DOC-023")
  const okClient = new NileLinkHttpClient({
    baseUrl: "https://nilelinklogistics.com",
    fetchImpl: async (url) => {
      assert.ok(String(url).includes("/api/portal/documents/doc_acc_1/download"))
      return new Response(payload, {
        status: 200,
        headers: {
          "content-type": "application/pdf",
          "content-disposition": "attachment; filename*=UTF-8''tax_card_2026.pdf",
          "cache-control": "private, no-store",
        },
      })
    },
  })
  const dl = await okClient.downloadPortalDocument("doc_acc_1")
  assert.equal(dl.filename, "tax_card_2026.pdf")
  assert.equal(dl.bytes.byteLength, payload.byteLength)
})
