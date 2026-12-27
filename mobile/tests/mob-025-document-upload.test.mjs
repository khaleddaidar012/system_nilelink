/**
 * MOB-025 — Document Review, Client Validation, Multipart Contract,
 * Zero Premature Success & Resumable Upload Queue Deduplication Tests.
 */

import assert from "node:assert/strict"
import test from "node:test"
import {
  canDisplayUploadSuccess,
  DocumentUploadCoordinator,
  MAX_UPLOAD_DOCUMENT_BYTES,
  validateDocumentUploadDraft,
} from "../src/portal/documentUploadCore.ts"
import {
  InMemoryKeyValueStore,
  ResumableUploadQueue,
} from "../src/offline/offlineEngineCore.ts"
import { NileLinkHttpClient } from "../src/services/apiClientCore.ts"

const baseDraft = {
  userId: "user_company_a",
  tempUri: "file:///tmp/nilelink_tax_card.pdf",
  fileName: "tax_card_2026.pdf",
  mimeType: "application/pdf",
  sizeBytes: 512_000,
  title: "Tax Card 2026",
  category: "tax_card",
  scope: "account",
  entityId: null,
  source: "camera_scan",
}

test("MOB-025: pre-flight validation rejects 0-byte, >10MiB, invalid MIME, missing request entityId & exceeded quota before network", async () => {
  // Empty file
  const emptyIssues = validateDocumentUploadDraft({ ...baseDraft, sizeBytes: 0 })
  assert.ok(emptyIssues.some((i) => i.code === "empty_file"))

  // Oversized > 10 MiB
  const bigIssues = validateDocumentUploadDraft({
    ...baseDraft,
    sizeBytes: MAX_UPLOAD_DOCUMENT_BYTES + 1,
  })
  assert.ok(bigIssues.some((i) => i.code === "file_too_large"))

  // Unsupported MIME
  const mimeIssues = validateDocumentUploadDraft({
    ...baseDraft,
    mimeType: "application/zip",
  })
  assert.ok(mimeIssues.some((i) => i.code === "unsupported_mime"))

  // Missing entityId for request scope
  const reqIssues = validateDocumentUploadDraft({
    ...baseDraft,
    scope: "request",
    entityId: null,
  })
  assert.ok(reqIssues.some((i) => i.code === "missing_request_entity"))

  // Quota exceeded for account scope (but allowed for request scope)
  const fullQuota = { used: 20, max: 20, remaining: 0, isFull: true }
  const quotaIssues = validateDocumentUploadDraft(baseDraft, fullQuota)
  assert.ok(quotaIssues.some((i) => i.code === "quota_exceeded"))

  const reqWithFullAcctQuota = validateDocumentUploadDraft(
    { ...baseDraft, scope: "request", entityId: "req_123" },
    fullQuota,
  )
  assert.equal(reqWithFullAcctQuota.length, 0)

  // Coordinator MUST reject locally without calling uploader
  let networkCalls = 0
  const coord = new DocumentUploadCoordinator({
    queue: new ResumableUploadQueue({ store: new InMemoryKeyValueStore() }),
    uploader: async () => {
      networkCalls += 1
      return { success: true, replayed: false, message: "ok", documents: [{ id: "d1" }] }
    },
  })
  const rejected = await coord.submitDraft({
    draft: { ...baseDraft, sizeBytes: 0 },
  })
  assert.equal(rejected.status, "failed")
  assert.equal(rejected.serverAcknowledged, false)
  assert.equal(networkCalls, 0)
})

test("MOB-025: never shows success before server acknowledgement; network drop + resume reuses identical Idempotency-Key & cancel cleans temp file", async () => {
  assert.equal(canDisplayUploadSuccess("uploading", null), false)
  assert.equal(canDisplayUploadSuccess("queued_offline", null), false)
  assert.equal(canDisplayUploadSuccess("failed", null), false)
  assert.equal(canDisplayUploadSuccess("cancelled", null), false)

  const removedTempUris = []
  const seenKeys = []
  let failOnce = true

  const queue = new ResumableUploadQueue({
    store: new InMemoryKeyValueStore(),
    removeTempFile: (uri) => {
      removedTempUris.push(uri)
    },
  })

  const coord = new DocumentUploadCoordinator({
    queue,
    removeTempFile: (uri) => {
      removedTempUris.push(uri)
    },
    uploader: async ({ files, entityId, idempotencyKey }) => {
      seenKeys.push(idempotencyKey)
      assert.equal(entityId, null, "Account upload MUST NOT send entityId")
      assert.equal(files.length, 1)
      if (failOnce) {
        failOnce = false
        throw new Error("Network connection lost")
      }
      return {
        success: true,
        replayed: true,
        message: "Replayed cleanly",
        documents: [
          {
            id: "doc_server_001",
            title: files[0].title,
            category: files[0].category,
            fileName: files[0].name,
            fileSize: files[0].sizeBytes,
            mimeType: files[0].mimeType,
            status: "pending_review",
            entityType: "Customer",
            entityId: "cust_a",
          },
        ],
      }
    },
  })

  // 1st attempt drops mid-network -> MUST queue offline and NEVER claim success!
  const firstOutcome = await coord.submitDraft({ draft: baseDraft })
  assert.equal(firstOutcome.status, "queued_offline")
  assert.equal(firstOutcome.serverAcknowledged, false)
  assert.equal(canDisplayUploadSuccess(firstOutcome.status, firstOutcome.receipt), false)
  assert.ok(firstOutcome.idempotencyKey)
  assert.equal(removedTempUris.length, 0, "Temp file retained until uploaded or cancelled")

  // Reconnect resume -> MUST send exact same fixed Idempotency-Key!
  const resumed = await coord.resumeAccountQueue(baseDraft.userId)
  assert.equal(resumed.uploaded, 1)
  assert.equal(resumed.receipts.length, 1)
  assert.equal(seenKeys.length, 2)
  assert.equal(seenKeys[0], seenKeys[1], "Retry MUST reuse the exact fixed Idempotency-Key")
  assert.equal(canDisplayUploadSuccess("server_confirmed", resumed.receipts[0]), true)
  assert.ok(removedTempUris.includes(baseDraft.tempUri), "Temp file cleaned after server ack")

  // Running resume again skips already-uploaded item -> zero extra calls
  const secondResume = await coord.resumeAccountQueue(baseDraft.userId)
  assert.equal(secondResume.uploaded, 0)
  assert.equal(secondResume.skippedAlreadyUploaded, 1)
  assert.equal(seenKeys.length, 2)

  // Offline queue + explicit user cancel deletes temp file and skips future flushes
  const cancelDraft = {
    ...baseDraft,
    tempUri: "file:///tmp/to_cancel.pdf",
    fileName: "cancel_me.pdf",
  }
  const queuedCancel = await coord.submitDraft({ draft: cancelDraft, isOffline: true })
  assert.equal(queuedCancel.status, "queued_offline")
  const cancelled = await coord.cancelUpload(
    cancelDraft.userId,
    queuedCancel.attemptId,
    cancelDraft.tempUri,
  )
  assert.equal(cancelled, true)
  assert.ok(removedTempUris.includes("file:///tmp/to_cancel.pdf"))
  const afterCancelFlush = await coord.resumeAccountQueue(cancelDraft.userId)
  assert.equal(afterCancelFlush.uploaded, 0)
  assert.equal(seenKeys.length, 2)
})

test("MOB-025: NileLinkHttpClient.uploadPortalDocuments sends multipart FormData with Idempotency-Key and entityId strictly for request docs", async () => {
  const captured = []
  const client = new NileLinkHttpClient({
    baseUrl: "https://nilelinklogistics.com",
    fetchImpl: async (url, init) => {
      const form = init.body
      assert.ok(form instanceof FormData, "Body must be multipart FormData")
      const headers = init.headers
      assert.equal(headers["content-type"], undefined, "Must NOT force application/json on FormData")
      captured.push({
        url: String(url),
        idemKey: headers["idempotency-key"],
        filesCount: form.getAll("files").length,
        categories: form.getAll("categories"),
        titles: form.getAll("titles"),
        entityId: form.get("entityId"),
      })
      return new Response(
        JSON.stringify({
          success: true,
          replayed: false,
          message: "ok",
          documents: [{ id: "doc_1", status: "pending_review" }],
        }),
        { status: 201, headers: { "content-type": "application/json" } },
      )
    },
  })

  // Account upload -> NO entityId
  const acctRes = await client.uploadPortalDocuments({
    files: [
      {
        uri: "file:///tmp/cr.pdf",
        name: "cr.pdf",
        mimeType: "application/pdf",
        sizeBytes: 12,
        title: "Commercial Register",
        category: "commercial_register",
        blob: new Uint8Array([37, 80, 68, 70, 45, 49, 46, 52]),
      },
    ],
    entityId: null,
    idempotencyKey: "mob025-fixed-key-account-0001",
  })
  assert.equal(acctRes.success, true)
  assert.equal(captured[0].entityId, null)
  assert.equal(captured[0].idemKey, "mob025-fixed-key-account-0001")
  assert.deepEqual(captured[0].categories, ["commercial_register"])
  assert.deepEqual(captured[0].titles, ["Commercial Register"])

  // Request upload -> exact entityId attached
  await client.uploadPortalDocuments({
    files: [
      {
        uri: "file:///tmp/bl.pdf",
        name: "bl.pdf",
        mimeType: "application/pdf",
        sizeBytes: 12,
        title: "Master B/L",
        category: "bill_of_lading",
        blob: new Uint8Array([37, 80, 68, 70, 45, 49, 46, 52]),
      },
    ],
    entityId: "req_company_a_001",
    idempotencyKey: "mob025-fixed-key-request-0002",
  })
  assert.equal(captured[1].entityId, "req_company_a_001")
  assert.equal(captured[1].idemKey, "mob025-fixed-key-request-0002")
})
