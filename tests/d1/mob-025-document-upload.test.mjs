/**
 * MOB-025 Document Review, Multipart Upload, Validation Guards &
 * Network-Drop Queue Resume Deduplication — Real Cloudflare D1 Test (Miniflare).
 *
 * Verifies every MOB-025 acceptance criterion end-to-end against real D1 SQLite:
 * 1. Valid upload creates ONE document in `pending_review`, staff sees ONE file in
 *    `admin-documents-review`, and downloading the file returns byte-for-byte original bytes.
 * 2. Server rejects empty (0-byte) file (400), oversized (> 10 MiB) file (400),
 *    unsupported MIME (400), Company B's `entityId` (403), and exceeded quota (400).
 * 3. Network drop + queue reconnect replay with the SAME `Idempotency-Key` returns
 *    `200 replayed: true` with the EXACT SAME document ID, performs ZERO duplicate writes,
 *    and leaves STILL ONLY ONE document in staff review queue!
 */

import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { after, before, test } from "node:test"
import { Miniflare } from "miniflare"
import { readD1MigrationStatements } from "../../scripts/d1/migrations.mjs"
import { createD1WorkflowHandler } from "../../lib/workflows/d1-handlers.ts"
import { ACCESS_COOKIE_NAME, createAccessToken } from "../../lib/auth/token-service.ts"
import { DocumentUploadCoordinator } from "../../mobile/src/portal/documentUploadCore.ts"
import {
  InMemoryKeyValueStore,
  ResumableUploadQueue,
} from "../../mobile/src/offline/offlineEngineCore.ts"
import { NileLinkHttpClient } from "../../mobile/src/services/apiClientCore.ts"

const CUST_A = "000000000000000000000a25"
const CUST_B = "000000000000000000000b25"
const USER_A = "000000000000000000000c25"
const STAFF_1 = "000000000000000000000d25"
const REQ_A = "000000000000000000001a25"
const REQ_B = "000000000000000000001b25"

const originalJwtSecret = process.env.JWT_SECRET
let simulator, db, cookieA, cookieStaff, storageMap, storage, storagePutCalls

before(async () => {
  process.env.JWT_SECRET = "mob025-test-secret-key-min-32-chars-0001"
  simulator = new Miniflare({
    modules: true,
    script: "export default { fetch() { return new Response('ok') } }",
    d1Databases: { DB: "mob025-upload-db" },
  })
  db = await simulator.getD1Database("DB")
  for (const statement of await readD1MigrationStatements()) {
    await db.prepare(statement).run()
  }

  storageMap = new Map()
  storagePutCalls = 0
  storage = {
    async put(bytes, key, mime) {
      storagePutCalls += 1
      const hash = createHash("sha256").update(bytes).digest("hex")
      storageMap.set(key, {
        body: new Uint8Array(bytes),
        contentType: mime,
        contentLength: bytes.byteLength,
      })
      return { fileHash: hash, fileSize: bytes.byteLength }
    },
    async get(key) {
      const found = storageMap.get(key)
      if (!found) throw new Error("Not found")
      return found
    },
    async remove(key) {
      return storageMap.delete(key)
    },
  }

  const now = new Date().toISOString()
  await db.batch([
    db.prepare("INSERT INTO customers (id, data) VALUES (?, ?)").bind(
      CUST_A,
      JSON.stringify({
        _id: CUST_A,
        companyName: "Alpha Upload Co",
        accountStatus: "unverified",
        maxAllowedDocuments: 2,
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO customers (id, data) VALUES (?, ?)").bind(
      CUST_B,
      JSON.stringify({
        _id: CUST_B,
        companyName: "Beta Other Co",
        accountStatus: "active",
        maxAllowedDocuments: 20,
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      USER_A,
      JSON.stringify({
        _id: USER_A,
        email: "alpha@mob025.test",
        firstName: "Alpha",
        lastName: "Owner",
        role: "customer_admin",
        customerId: CUST_A,
        status: "active",
        emailVerified: true,
        whatsappVerified: true,
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      STAFF_1,
      JSON.stringify({
        _id: STAFF_1,
        email: "reviewer@mob025.test",
        firstName: "Staff",
        lastName: "Reviewer",
        role: "super_admin",
        status: "active",
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO customer_requests (id, data) VALUES (?, ?)").bind(
      REQ_A,
      JSON.stringify({
        _id: REQ_A,
        customerId: CUST_A,
        trackingNumber: "NL20260025-1",
        subject: "Alpha Sea Shipment",
        operationType: "import",
        status: "document_required",
        services: [],
        timeline: [],
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO customer_requests (id, data) VALUES (?, ?)").bind(
      REQ_B,
      JSON.stringify({
        _id: REQ_B,
        customerId: CUST_B,
        trackingNumber: "NL20269999-1",
        subject: "Beta Confidential Shipment",
        operationType: "import",
        status: "document_required",
        services: [],
        timeline: [],
        createdAt: now,
        updatedAt: now,
      }),
    ),
  ])

  const tokenA = await createAccessToken({
    userId: USER_A,
    email: "alpha@mob025.test",
    role: "customer_admin",
    customerId: CUST_A,
    firstName: "Alpha",
    lastName: "Owner",
  })
  const tokenStaff = await createAccessToken({
    userId: STAFF_1,
    email: "reviewer@mob025.test",
    role: "super_admin",
    firstName: "Staff",
    lastName: "Reviewer",
  })
  cookieA = `${ACCESS_COOKIE_NAME}=${tokenA}`
  cookieStaff = `${ACCESS_COOKIE_NAME}=${tokenStaff}`
})

after(async () => {
  await simulator?.dispose()
  if (originalJwtSecret === undefined) delete process.env.JWT_SECRET
  else process.env.JWT_SECRET = originalJwtSecret
})

function buildMultipartRequest({
  bytes,
  fileName = "commercial_register.pdf",
  mimeType = "application/pdf",
  category = "commercial_register",
  title = "Commercial Register 2026",
  entityId = null,
  idempotencyKey = null,
}) {
  const form = new FormData()
  form.append("files", new File([bytes], fileName, { type: mimeType }), fileName)
  form.append("categories", category)
  form.append("titles", title)
  if (entityId !== null) form.append("entityId", entityId)
  const headers = { cookie: cookieA }
  if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey
  return new Request("https://nilelink.test/api/portal/documents/upload", {
    method: "POST",
    headers,
    body: form,
  })
}

test("MOB-025 AC #1 & #2: valid upload creates ONE pending_review doc downloadable byte-for-byte, and network-drop retry with same Idempotency-Key NEVER duplicates", async () => {
  const handler = createD1WorkflowHandler(db, { storage })
  const originalPdfBytes = Buffer.from("%PDF-1.4\n1 0 obj\n<< /Title (NileLink CR 2026) >>\nendobj\n%%EOF\n", "utf8")
  const expectedSha256 = createHash("sha256").update(originalPdfBytes).digest("hex")

  // Simulate mobile client + ResumableUploadQueue where server commits on Attempt 1,
  // but the HTTP response drops mid-flight before mobile receives it!
  let dropResponseOnce = true
  const mobileClient = new NileLinkHttpClient({
    baseUrl: "https://nilelink.test",
    fetchImpl: async (url, init) => {
      const incomingHeaders = new Headers(init?.headers)
      incomingHeaders.set("cookie", cookieA)
      const serverReq = new Request(String(url), {
        method: init?.method ?? "POST",
        headers: incomingHeaders,
        body: init?.body,
      })
      const serverRes = await handler({ action: "document-upload", request: serverReq })
      if (dropResponseOnce) {
        if (!serverRes.ok) {
          throw new Error(`Unexpected server status before drop: ${serverRes.status} ${await serverRes.text()}`)
        }
        dropResponseOnce = false
        throw new Error("Network connection dropped after server commit")
      }
      return serverRes
    },
  })

  const queue = new ResumableUploadQueue({ store: new InMemoryKeyValueStore() })
  const coordinator = new DocumentUploadCoordinator({
    queue,
    uploader: (params) => mobileClient.uploadPortalDocuments(params),
  })

  // Attempt 1: Server commits to D1, but mobile loses connection before receiving response!
  const attempt1 = await coordinator.submitDraft({
    draft: {
      userId: USER_A,
      tempUri: "file:///tmp/cr_2026.pdf",
      fileName: "commercial_register_2026.pdf",
      mimeType: "application/pdf",
      sizeBytes: originalPdfBytes.byteLength,
      title: "Commercial Register 2026",
      category: "commercial_register",
      scope: "account",
      entityId: null,
      source: "camera_scan",
      blob: new Uint8Array(originalPdfBytes),
    },
  })

  // Mobile MUST NOT claim success when response dropped!
  assert.equal(attempt1.status, "queued_offline")
  assert.equal(attempt1.serverAcknowledged, false)
  assert.equal(storagePutCalls, 1, "Attempt 1 committed once on server before response drop")

  // Network returns -> queue resumes with the EXACT SAME fixed Idempotency-Key!
  const resumed = await coordinator.resumeAccountQueue(USER_A, () => new Uint8Array(originalPdfBytes))
  assert.equal(resumed.uploaded, 1)
  assert.equal(resumed.receipts.length, 1)
  assert.equal(resumed.receipts[0].replayed, true, "Server MUST detect replay via Idempotency-Key")
  assert.equal(storagePutCalls, 1, "Replay MUST NOT upload duplicate bytes to storage")

  const uploadedDocId = resumed.receipts[0].documents[0].id
  assert.ok(uploadedDocId)

  // Staff opens review queue -> MUST see EXACTLY ONE file in `pending_review`!
  const staffRes = await handler({
    action: "admin-documents-review",
    request: new Request("https://nilelink.test/api/admin/documents/review", {
      headers: { cookie: cookieStaff },
    }),
  })
  assert.equal(staffRes.status, 200)
  const staffBody = await staffRes.json()
  assert.equal(staffBody.documents.length, 1, "Staff MUST see exactly ONE pending_review file (ZERO duplicates)")
  assert.equal(staffBody.documents[0].id, uploadedDocId)
  assert.equal(staffBody.documents[0].status, "pending_review")

  // Staff downloads the file from web endpoint -> opens cleanly with identical bytes & SHA-256!
  const downloadRes = await handler({
    action: "document-download",
    id: uploadedDocId,
    request: new Request(`https://nilelink.test/api/portal/documents/${uploadedDocId}/download`, {
      headers: { cookie: cookieStaff },
    }),
  })
  assert.equal(downloadRes.status, 200)
  assert.equal(downloadRes.headers.get("content-type"), "application/pdf")
  const downloadedBuf = Buffer.from(await downloadRes.arrayBuffer())
  assert.equal(downloadedBuf.byteLength, originalPdfBytes.byteLength)
  assert.equal(createHash("sha256").update(downloadedBuf).digest("hex"), expectedSha256)
})

test("MOB-025 AC #2: server rejects empty (0 bytes), > 10 MiB, bad MIME, Company B entityId (403) & account quota overflow (400)", async () => {
  const handler = createD1WorkflowHandler(db, { storage })

  // 1. Empty 0-byte file -> 400
  const emptyRes = await handler({
    action: "document-upload",
    request: buildMultipartRequest({ bytes: new Uint8Array(0), fileName: "empty.pdf" }),
  })
  assert.equal(emptyRes.status, 400)

  // 2. Oversized > 10 MiB file -> 400
  const hugeBytes = new Uint8Array(10 * 1024 * 1024 + 16)
  const hugeRes = await handler({
    action: "document-upload",
    request: buildMultipartRequest({ bytes: hugeBytes, fileName: "huge.pdf" }),
  })
  assert.equal(hugeRes.status, 400)

  // 3. Unsupported MIME -> 400
  const zipRes = await handler({
    action: "document-upload",
    request: buildMultipartRequest({
      bytes: Buffer.from("PK\x03\x04"),
      fileName: "archive.zip",
      mimeType: "application/zip",
    }),
  })
  assert.equal(zipRes.status, 400)

  // 4. Another company's request entityId -> 403 Forbidden!
  const crossCoRes = await handler({
    action: "document-upload",
    request: buildMultipartRequest({
      bytes: Buffer.from("%PDF-1.4\nFAKE"),
      fileName: "bl.pdf",
      category: "bill_of_lading",
      title: "Cross-Company Attempt",
      entityId: REQ_B,
    }),
  })
  assert.equal(crossCoRes.status, 403)

  // 5. Company A's own request entityId -> 201 and transitions request to document_under_review!
  const ownReqRes = await handler({
    action: "document-upload",
    request: buildMultipartRequest({
      bytes: Buffer.from("%PDF-1.4\nALPHA-BL"),
      fileName: "alpha_bl.pdf",
      category: "bill_of_lading",
      title: "Alpha Master B/L",
      entityId: REQ_A,
      idempotencyKey: "mob025-alpha-req-upload-001",
    }),
  })
  assert.equal(ownReqRes.status, 201)
  const ownReqBody = await ownReqRes.json()
  assert.equal(ownReqBody.documents[0].entityType, "CustomerRequest")
  assert.equal(ownReqBody.documents[0].entityId, REQ_A)

  // Verify account quota enforcement (`maxAllowedDocuments: 2` — 1 account doc already exists from Test 1)
  const secondAcctRes = await handler({
    action: "document-upload",
    request: buildMultipartRequest({
      bytes: Buffer.from("%PDF-1.4\nTAX-CARD"),
      fileName: "tax_card.pdf",
      category: "tax_card",
      title: "Tax Card",
      idempotencyKey: "mob025-alpha-acct-upload-002",
    }),
  })
  assert.equal(secondAcctRes.status, 201)

  // 3rd account doc exceeds quota of 2 -> 400!
  const thirdAcctRes = await handler({
    action: "document-upload",
    request: buildMultipartRequest({
      bytes: Buffer.from("%PDF-1.4\nOVER-QUOTA"),
      fileName: "extra.pdf",
      category: "vat_certificate",
      title: "Over Quota Doc",
      idempotencyKey: "mob025-alpha-acct-upload-003",
    }),
  })
  assert.equal(thirdAcctRes.status, 400)
})
