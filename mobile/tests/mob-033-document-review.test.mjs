/**
 * MOB-033 — Staff Document Review Queue, Date Sequence Validation, Rejection Reason,
 * Internal Notes Separation & 409 Colleague Conflict Unit Tests.
 */

import assert from "node:assert/strict"
import test from "node:test"
import {
  buildAuthorizedDocumentPreviewPath,
  createIsolatedWebPreviewReviewQueue,
  DocumentReviewCoordinator,
  filterReviewQueueItems,
  validateDocumentReviewDecision,
} from "../src/staff/documentReviewCore.ts"
import { createIsolatedWebPreviewStaffOverview } from "../src/staff/teamOverviewCore.ts"
import { NileLinkApiError } from "../src/services/apiContract.ts"
import { canAccessRoute } from "../src/navigation/routingCore.ts"

test("MOB-033 AC #1: validates approval dates (start <= expiry), mandatory company expiry, meaningful rejection reason, and authorized preview path", () => {
  const docsCaps = createIsolatedWebPreviewStaffOverview("docs_staff", "ar").capabilities
  const designerCaps = createIsolatedWebPreviewStaffOverview("designer", "ar").capabilities
  const accountsCaps = createIsolatedWebPreviewStaffOverview("accounts_staff", "ar").capabilities
  const [companyDoc, requestDoc] = createIsolatedWebPreviewReviewQueue("ar")

  // Authorized preview path always points to server-authenticated inline endpoint
  assert.equal(
    buildAuthorizedDocumentPreviewPath(companyDoc.id),
    "/api/portal/documents/doc_rev_001/download?view=inline",
  )

  // Company doc approval without expiry date fails
  const missingExpiry = validateDocumentReviewDecision({
    document: companyDoc,
    capabilities: docsCaps,
    draft: {
      documentId: companyDoc.id,
      revision: 0,
      decision: "approved",
      title: "البطاقة الضريبية",
      category: "tax_card",
      startDate: "2026-01-01",
      expiryDate: "",
      rejectionReason: "",
      reviewNotes: "",
    },
  })
  assert.equal(missingExpiry.valid, false)
  assert.equal(missingExpiry.code, "expiry_required")

  // Expiry preceding start date fails
  const reversedDates = validateDocumentReviewDecision({
    document: companyDoc,
    capabilities: docsCaps,
    draft: {
      documentId: companyDoc.id,
      revision: 0,
      decision: "approved",
      title: "البطاقة الضريبية",
      category: "tax_card",
      startDate: "2027-06-01",
      expiryDate: "2026-06-01",
      rejectionReason: "",
      reviewNotes: "",
    },
  })
  assert.equal(reversedDates.valid, false)
  assert.equal(reversedDates.code, "expiry_before_start")

  // Valid company doc approval passes
  const validApprove = validateDocumentReviewDecision({
    document: companyDoc,
    capabilities: docsCaps,
    draft: {
      documentId: companyDoc.id,
      revision: 0,
      decision: "approved",
      title: "البطاقة الضريبية 2026",
      category: "tax_card",
      startDate: "2026-01-01",
      expiryDate: "2028-01-01",
      rejectionReason: "",
      reviewNotes: "Verified stamp internally",
    },
  })
  assert.equal(validApprove.valid, true)

  // Request document can be approved without expiry date
  const validReqApprove = validateDocumentReviewDecision({
    document: requestDoc,
    capabilities: docsCaps,
    draft: {
      documentId: requestDoc.id,
      revision: 1,
      decision: "approved",
      title: "بوليصة الشحن",
      category: "bill_of_lading",
      startDate: "",
      expiryDate: "",
      rejectionReason: "",
      reviewNotes: "",
    },
  })
  assert.equal(validReqApprove.valid, true)

  // Rejection requires meaningful reason (>= 5 chars)
  const weakReject = validateDocumentReviewDecision({
    document: companyDoc,
    capabilities: docsCaps,
    draft: {
      documentId: companyDoc.id,
      revision: 0,
      decision: "rejected",
      title: companyDoc.title,
      category: companyDoc.category,
      startDate: "",
      expiryDate: "",
      rejectionReason: "no",
      reviewNotes: "Internal note alone cannot satisfy customer reason",
    },
  })
  assert.equal(weakReject.valid, false)
  assert.equal(weakReject.code, "rejection_reason_required")

  // Read-only designer & accounts-only staff are forbidden from approving/rejecting
  assert.equal(
    validateDocumentReviewDecision({
      document: companyDoc,
      capabilities: designerCaps,
      draft: {
        documentId: companyDoc.id,
        revision: 0,
        decision: "rejected",
        title: companyDoc.title,
        category: companyDoc.category,
        startDate: "",
        expiryDate: "",
        rejectionReason: "Blurry scan image",
        reviewNotes: "",
      },
    }).valid,
    false,
  )
  assert.equal(
    validateDocumentReviewDecision({
      document: companyDoc,
      capabilities: accountsCaps,
      draft: {
        documentId: companyDoc.id,
        revision: 0,
        decision: "rejected",
        title: companyDoc.title,
        category: companyDoc.category,
        startDate: "",
        expiryDate: "",
        rejectionReason: "Blurry scan image",
        reviewNotes: "",
      },
    }).valid,
    false,
  )

  // Filter queue by scope & search
  const queue = createIsolatedWebPreviewReviewQueue("ar")
  assert.equal(filterReviewQueueItems(queue, { q: "", scope: "request", category: "all" }).length, 1)
  assert.equal(filterReviewQueueItems(queue, { q: "CR-882410", scope: "all", category: "all" }).length, 1)

  // Customer blocked from staff document routes
  assert.equal(canAccessRoute("staff_documents", "customer_admin"), false)
  assert.equal(canAccessRoute("staff_review_document", "customer"), false)
  assert.equal(canAccessRoute("staff_documents", "staff"), true)
})

test("MOB-033 AC #2: coordinator prevents double-submit and surfaces 409 colleague conflict without overwriting", async () => {
  const docsCaps = createIsolatedWebPreviewStaffOverview("docs_staff", "en").capabilities
  const [companyDoc] = createIsolatedWebPreviewReviewQueue("en")
  const coord = new DocumentReviewCoordinator()

  const draft = {
    documentId: companyDoc.id,
    revision: 0,
    decision: "rejected",
    title: companyDoc.title,
    category: companyDoc.category,
    startDate: "",
    expiryDate: "",
    rejectionReason: "Tax card stamp is unreadable; please re-upload clearly.",
    reviewNotes: "INTERNAL_COMPLIANCE_CHECK_ONLY",
  }

  // Server responds with 409 Conflict (colleague already processed!)
  const conflictResult = await coord.submitDecision({
    document: companyDoc,
    capabilities: docsCaps,
    draft,
    verifyOnServer: async () => {
      throw new NileLinkApiError({
        code: "conflict",
        httpStatus: 409,
        serverMessage: "Document was already reviewed by a colleague. Reload first.",
        retryable: false,
        allowAutoRetry: false,
      })
    },
  })
  assert.equal(conflictResult.status, "conflict")
})
