import assert from "node:assert/strict"
import { test } from "node:test"
import {
  InMemoryKeyValueStore,
  ResumableUploadQueue,
  ScopedOfflineCache,
  shouldTriggerLifecycleRefresh,
} from "../src/offline/offlineEngineCore.ts"
import { TRANSLATIONS } from "../src/i18n/translations.ts"

test("MOB-013: ScopedOfflineCache encrypts snapshots at rest, isolates accounts, stamps cachedAtIso, and never marks offline balances as live", async () => {
  const store = new InMemoryKeyValueStore()
  const cache = new ScopedOfflineCache(store, () => "2026-12-26T12:30:00.000Z")

  // First-launch offline => source === "none"
  const initial = await cache.read("user_a", "invoices")
  assert.equal(initial.source, "none")
  assert.equal(initial.snapshot, null)
  assert.equal(initial.isLiveData, false)

  await cache.write({
    userId: "user_a",
    resource: "invoices",
    data: { totalRemaining: 14500, currency: "EGP" },
  })

  // Stored payload MUST be encrypted (never plaintext JSON containing sensitive balance/currency)
  const rawStored = store.peekRaw("nilelink.mob013.cache.v1.user_a.invoices")
  assert.ok(rawStored && (rawStored.startsWith("v1:aesgcm:") || rawStored.startsWith("v1:stream:")))
  assert.equal(rawStored.includes("14500"), false)
  assert.equal(rawStored.includes("EGP"), false)

  // User A reads dated non-live snapshot
  const readA = await cache.read("user_a", "invoices")
  assert.equal(readA.source, "cache")
  assert.equal(readA.isLiveData, false)
  assert.equal(readA.snapshot?.containsFinancialBalances, true)
  assert.equal(readA.snapshot?.cachedAtIso, "2026-12-26T12:30:00.000Z")
  assert.equal(readA.snapshot?.data.totalRemaining, 14500)

  // User B CANNOT read User A's cached snapshot (even if raw ciphertext were copied under B's key)
  const readB = await cache.read("user_b", "invoices")
  assert.equal(readB.source, "none")
  assert.equal(readB.snapshot, null)

  await store.setItem("nilelink.mob013.cache.v1.user_b.invoices", rawStored)
  const readBCopied = await cache.read("user_b", "invoices")
  assert.equal(readBCopied.source, "none")
  assert.equal(readBCopied.snapshot, null)

  // Tampered ciphertext fails closed cleanly
  await store.setItem("nilelink.mob013.cache.v1.user_a.invoices", `${rawStored}ff`)
  const readATampered = await cache.read("user_a", "invoices")
  assert.equal(readATampered.source, "none")

  // Logout purge wipes User A's entries cleanly
  const purged = await cache.purgeAccount("user_a")
  assert.equal(purged, 1)
  assert.equal((await cache.read("user_a", "invoices")).source, "none")
})

test("MOB-013: ResumableUploadQueue encrypts queue, uploads once with fixed Idempotency-Key, supports cancel, blocks financial deferral, and wipes temp files on logout", async () => {
  const store = new InMemoryKeyValueStore()
  const deletedTempFiles = []
  const queue = new ResumableUploadQueue({
    store,
    removeTempFile: (uri) => {
      deletedTempFiles.push(uri)
    },
  })

  // 1. Financial decisions & sensitive approvals MUST NOT be queued offline
  await assert.rejects(
    () =>
      queue.enqueueDocumentUpload({
        operationKind: "financial_decision",
        userId: "user_a",
        category: "quote_accept",
        fileName: "quote.json",
        tempFileUri: "file:///tmp/q.json",
        sizeBytes: 100,
      }),
    /cannot be deferred offline/,
  )

  // 2. Enqueue 2 document uploads offline; re-enqueueing identical file deduplicates with same attemptId & key
  const doc1 = await queue.enqueueDocumentUpload({
    operationKind: "document_upload",
    userId: "user_a",
    category: "commercial_register",
    fileName: "CR_2026.pdf",
    tempFileUri: "file:///tmp/cr_2026.pdf",
    sizeBytes: 120_000,
  })
  const doc1Dup = await queue.enqueueDocumentUpload({
    operationKind: "document_upload",
    userId: "user_a",
    category: "commercial_register",
    fileName: "CR_2026.pdf",
    tempFileUri: "file:///tmp/cr_2026.pdf",
    sizeBytes: 120_000,
  })
  assert.equal(doc1.attemptId, doc1Dup.attemptId)
  assert.equal(doc1.idempotencyKey, doc1Dup.idempotencyKey)

  // Persisted upload queue MUST be encrypted at rest (no plaintext file names)
  const rawQueue = store.peekRaw("nilelink.mob013.upload_queue.v1")
  assert.ok(rawQueue && (rawQueue.startsWith("v1:aesgcm:") || rawQueue.startsWith("v1:stream:")))
  assert.equal(rawQueue.includes("CR_2026.pdf"), false)

  const doc2 = await queue.enqueueDocumentUpload({
    operationKind: "document_upload",
    userId: "user_a",
    category: "tax_card",
    fileName: "Tax_2026.pdf",
    tempFileUri: "file:///tmp/tax_2026.pdf",
    sizeBytes: 98_000,
  })

  // 3. User cancels doc2 -> temp file deleted and never uploaded
  const cancelled = await queue.cancelItem("user_a", doc2.attemptId)
  assert.equal(cancelled, true)
  assert.ok(deletedTempFiles.includes("file:///tmp/tax_2026.pdf"))

  // 4. Network returns -> doc1 uploads ONCE; running flush again does NOT duplicate upload
  const uploadedKeys = []
  const firstFlush = await queue.flushForAccount("user_a", async (item) => {
    uploadedKeys.push(item.idempotencyKey)
    return { ok: true }
  })
  assert.equal(firstFlush.uploaded, 1)
  assert.deepEqual(uploadedKeys, [doc1.idempotencyKey])

  const secondFlush = await queue.flushForAccount("user_a", async (item) => {
    uploadedKeys.push(item.idempotencyKey)
    return { ok: true }
  })
  assert.equal(secondFlush.uploaded, 0)
  assert.equal(secondFlush.skippedAlreadyUploaded, 1)
  assert.equal(uploadedKeys.length, 1)

  // 5. Pending upload for user_b + logout cleanup deletes temp file & clears user_b queue without affecting others
  await queue.enqueueDocumentUpload({
    operationKind: "document_upload",
    userId: "user_b",
    category: "invoice",
    fileName: "Inv_B.pdf",
    tempFileUri: "file:///tmp/inv_b.pdf",
    sizeBytes: 50_000,
  })
  const purge = await queue.purgeAccountOnLogout("user_b")
  assert.equal(purge.removedItems, 1)
  assert.equal(purge.removedTempFiles, 1)
  assert.ok(deletedTempFiles.includes("file:///tmp/inv_b.pdf"))
  assert.equal((await queue.listForAccount("user_b")).length, 0)

  // 6. Lifecycle foreground & network recovery refetch rules
  assert.equal(
    shouldTriggerLifecycleRefresh({
      previousAppState: "background",
      nextAppState: "active",
      wasOffline: false,
      isNowOffline: false,
    }),
    true,
  )
  assert.equal(
    shouldTriggerLifecycleRefresh({
      previousAppState: "active",
      nextAppState: "active",
      wasOffline: true,
      isNowOffline: false,
    }),
    true,
  )
  assert.equal(
    shouldTriggerLifecycleRefresh({
      previousAppState: "background",
      nextAppState: "active",
      wasOffline: true,
      isNowOffline: true,
    }),
    false,
  )

  assert.deepEqual(Object.keys(TRANSLATIONS.ar).sort(), Object.keys(TRANSLATIONS.en).sort())
})
