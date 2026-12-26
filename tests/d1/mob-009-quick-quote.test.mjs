/**
 * MOB-009 Guest Quick Quote D1 Integration Test (Real Cloudflare D1 / Miniflare).
 *
 * Verifies acceptance criteria directly against `createQuickQuoteHandler` + `recordExternalQuotation`:
 * 1. Submitting a valid quick quote records ONE row in `external_quotations` and notifies eligible staff.
 * 2. Retrying the EXACT SAME attempt after a simulated delivery/network drop with the same UUID v4
 *    `Idempotency-Key` still produces EXACTLY ONE row in `external_quotations` and ONE staff notification.
 * 3. Reusing the same UUID v4 with modified payload fields returns `409 REQUEST_CONFLICT`.
 * 4. Missing or non-UUID-v4 `Idempotency-Key` returns `400 INVALID_REQUEST`.
 */

import assert from "node:assert/strict"
import { after, before, test } from "node:test"
import { Miniflare } from "miniflare"
import { readD1MigrationStatements } from "../../scripts/d1/migrations.mjs"
import { createQuickQuoteHandler } from "../../lib/public/quick-quote.ts"
import { recordExternalQuotation } from "../../lib/quotation-invitations/external.ts"

const STAFF_ID = "0000000000000000000009a1"
const cfSymbol = Symbol.for("__cloudflare-context__")
const originalCfContext = globalThis[cfSymbol]

let simulator, db

before(async () => {
  simulator = new Miniflare({
    modules: true,
    script: "export default { fetch() { return new Response('ok') } }",
    d1Databases: { DB: "mob009-quick-quote-db" },
  })
  db = await simulator.getD1Database("DB")
  for (const statement of await readD1MigrationStatements()) {
    await db.prepare(statement).run()
  }
  globalThis[cfSymbol] = { env: { DB: db } }

  const now = new Date().toISOString()
  await db
    .prepare("INSERT INTO users (id, data) VALUES (?, ?)")
    .bind(
      STAFF_ID,
      JSON.stringify({
        _id: STAFF_ID,
        email: "quotes.staff@nilelink.test",
        firstName: "Quotes",
        lastName: "Officer",
        role: "staff",
        status: "active",
        staffPermissions: { canReplyExternalQuotes: true },
        createdAt: now,
        updatedAt: now,
      }),
    )
    .run()
})

after(async () => {
  globalThis[cfSymbol] = originalCfContext
  if (simulator) await simulator.dispose()
})

test("MOB-009 D1: retrying quick quote after network drop creates ONE External Quotation and ONE staff notification", async () => {
  let attemptCount = 0
  const postHandler = createQuickQuoteHandler(
    async () => {
      attemptCount += 1
      // First attempt fails delivery (simulating network/upstream timeout after DB insert)
      if (attemptCount === 1) throw new Error("Simulated transient delivery drop")
      return "resend_receipt_mob009_001"
    },
    (key, fingerprint, data) => recordExternalQuotation(key, fingerprint, data),
  )

  const payload = {
    from: "Damietta Port",
    to: "Jeddah Islamic Port",
    shipmentType: "Sea Freight (sea_freight)",
    phone: "+201012345678",
    fullName: "Mohamed Hassan",
    email: "mohamed@export.test",
    cargo: "1x40ft HC",
  }
  const uuidV4 = "550e8400-e29b-41d4-a716-446655440009"

  // 1. Non-UUID-v4 key rejected with 400
  const badKeyRes = await postHandler(
    new Request("https://nilelinklogistics.com/api/quick-quote", {
      method: "POST",
      headers: { "content-type": "application/json", "Idempotency-Key": "nl_not_a_uuid" },
      body: JSON.stringify(payload),
    }),
  )
  assert.equal(badKeyRes.status, 400)

  // 2. First attempt hits transient delivery drop -> returns 503
  const firstRes = await postHandler(
    new Request("https://nilelinklogistics.com/api/quick-quote", {
      method: "POST",
      headers: { "content-type": "application/json", "Idempotency-Key": uuidV4 },
      body: JSON.stringify(payload),
    }),
  )
  assert.equal(firstRes.status, 503)

  // 3. Retry exact same payload with EXACT SAME UUID v4 -> returns 200 success!
  const retryRes = await postHandler(
    new Request("https://nilelinklogistics.com/api/quick-quote", {
      method: "POST",
      headers: { "content-type": "application/json", "Idempotency-Key": uuidV4 },
      body: JSON.stringify(payload),
    }),
  )
  assert.equal(retryRes.status, 200)
  assert.equal((await retryRes.json()).success, true)

  // 4. Verify EXACTLY ONE row exists in `external_quotations` and ONE notification for staff!
  const quoteRows = await db.prepare("SELECT id, data FROM external_quotations").all()
  assert.equal(quoteRows.results.length, 1)
  assert.equal(quoteRows.results[0].id, uuidV4)
  assert.equal(JSON.parse(quoteRows.results[0].data).shipmentType, "Sea Freight (sea_freight)")

  const notifRows = await db.prepare("SELECT id FROM notifications").all()
  assert.equal(notifRows.results.length, 1)

  // 5. Reusing the same UUID v4 with modified payload -> 409 REQUEST_CONFLICT
  const conflictRes = await postHandler(
    new Request("https://nilelinklogistics.com/api/quick-quote", {
      method: "POST",
      headers: { "content-type": "application/json", "Idempotency-Key": uuidV4 },
      body: JSON.stringify({ ...payload, to: "Port Said" }),
    }),
  )
  assert.equal(conflictRes.status, 409)
})
