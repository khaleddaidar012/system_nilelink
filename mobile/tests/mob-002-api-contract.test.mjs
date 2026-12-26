import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import path from "node:path"
import { test } from "node:test"
import {
  AccountScopeGuard,
  buildDeterministicIdempotencyKey,
  classifyHttpError,
  classifyTransportError,
  MOBILE_API_CONTRACT_CATALOG,
  NileLinkApiError,
} from "../src/services/apiContract.ts"
import { NileLinkHttpClient } from "../src/services/apiClientCore.ts"
import { TRANSLATIONS } from "../src/i18n/translations.ts"

const MOBILE_ROOT = path.resolve(import.meta.dirname, "..")

test("MOB-002: HTTP and transport error taxonomy distinguishes 401/403/404/409/422/429/500/offline and blocks financial auto-retry", () => {
  const err401 = classifyHttpError(401, { error: "Unauthorized" })
  assert.equal(err401.code, "session_expired")
  assert.equal(err401.allowAutoRetry, true)

  const err401Financial = classifyHttpError(401, { error: "Unauthorized" }, null, {
    isFinancialDecision: true,
  })
  assert.equal(err401Financial.code, "session_expired")
  assert.equal(err401Financial.allowAutoRetry, false)

  assert.equal(classifyHttpError(403, { error: "Forbidden" }).code, "forbidden")
  assert.equal(classifyHttpError(404, { error: "Not found" }).code, "not_found")
  assert.equal(classifyHttpError(409, { error: "Concurrent modification" }).code, "conflict")

  const err422 = classifyHttpError(422, {
    error: "Invalid",
    fieldErrors: { subject: "Too short" },
  })
  assert.equal(err422.code, "validation")
  assert.equal(err422.fieldErrors?.subject, "Too short")

  const err429 = classifyHttpError(429, { error: "Too many requests" }, "45")
  assert.equal(err429.code, "rate_limited")
  assert.equal(err429.retryAfterSeconds, 45)
  assert.equal(err429.allowAutoRetry, false)

  const offlineFinancial = classifyTransportError(new TypeError("Failed to fetch"), {
    isFinancialDecision: true,
    isIdempotent: true,
  })
  assert.equal(offlineFinancial.code, "network_offline")
  assert.equal(offlineFinancial.allowAutoRetry, false)
})

test("MOB-002: deterministic Idempotency-Key depends on userId, operation, and canonical payload", () => {
  const k1 = buildDeterministicIdempotencyKey({
    userId: "user_a",
    operation: "portal.requests.create",
    payload: { b: 2, a: 1 },
  })
  const k2 = buildDeterministicIdempotencyKey({
    userId: "user_a",
    operation: "portal.requests.create",
    payload: { a: 1, b: 2 },
  })
  const kOtherUser = buildDeterministicIdempotencyKey({
    userId: "user_b",
    operation: "portal.requests.create",
    payload: { a: 1, b: 2 },
  })
  const kOtherPayload = buildDeterministicIdempotencyKey({
    userId: "user_a",
    operation: "portal.requests.create",
    payload: { a: 1, b: 3 },
  })

  assert.equal(k1, k2)
  assert.notEqual(k1, kOtherUser)
  assert.notEqual(k1, kOtherPayload)
})

test("MOB-002: three concurrent 401 requests trigger exactly ONE refresh, while financial decisions never auto-retry", async () => {
  let refreshCount = 0
  let refreshed = false
  let quoteActionCalls = 0
  let capturedIdempotencyKey = ""

  const client = new NileLinkHttpClient({
    baseUrl: "https://nilelinklogistics.com",
    fetchImpl: async (input, init) => {
      const url = String(input)
      const headers = new Headers(init?.headers)

      if (url.endsWith("/api/auth/refresh")) {
        refreshCount += 1
        await new Promise((r) => setTimeout(r, 15))
        refreshed = true
        return new Response(JSON.stringify({ success: true }), { status: 200 })
      }

      if (url.includes("/api/portal/quotes/") && url.endsWith("/action")) {
        quoteActionCalls += 1
        capturedIdempotencyKey = headers.get("idempotency-key") ?? ""
        return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 })
      }

      if (!refreshed) {
        return new Response(JSON.stringify({ error: "Expired" }), { status: 401 })
      }
      return new Response(JSON.stringify({ ok: true, requests: [], quotes: [], invoices: [] }), { status: 200 })
    },
  })

  client.scopeGuard.setScope({ userId: "u_a", customerId: "c_a", role: "customer_admin" })

  // 3 concurrent calls hitting expired session => exactly 1 POST /api/auth/refresh
  await Promise.all([
    client.listPortalRequests(),
    client.listPortalQuotes(),
    client.listPortalFinancials(),
  ])
  assert.equal(refreshCount, 1)

  // Financial quote decision on 401 => attaches Idempotency-Key and NEVER auto-retries or refreshes
  await assert.rejects(
    () => client.submitQuoteDecision("qt_99", { action: "accept" }),
    (err) => err instanceof NileLinkApiError && err.code === "session_expired" && err.allowAutoRetry === false,
  )
  assert.equal(quoteActionCalls, 1)
  assert.match(capturedIdempotencyKey, /^nl_portal\.quotes\.action_[a-f0-9]{16}$/)
})

test("MOB-002: switching account from A to B aborts in-flight requests and wipes scoped cache", async () => {
  const guard = new AccountScopeGuard()
  guard.setScope({ userId: "user_a", customerId: "cust_a", role: "customer_admin" })
  guard.setCached("requests", [{ id: "req_a" }])
  assert.equal(guard.getCacheSize(), 1)

  const signalA = guard.getSignal()
  assert.equal(signalA.aborted, false)

  const switchResult = guard.setScope({ userId: "user_b", customerId: "cust_b", role: "customer_admin" })
  assert.equal(switchResult.switched, true)
  assert.equal(switchResult.clearedCacheEntries, 1)
  assert.equal(signalA.aborted, true)
  assert.equal(guard.getCached("requests"), undefined)
  assert.equal(guard.getCacheSize(), 0)

  const doc = await readFile(path.join(MOBILE_ROOT, "docs/MOB-002-api-contract-and-tenant-isolation.md"), "utf8")
  assert.match(doc, /Idempotency-Key/)
  assert.ok(MOBILE_API_CONTRACT_CATALOG.length >= 15)
  assert.deepEqual(Object.keys(TRANSLATIONS.ar).sort(), Object.keys(TRANSLATIONS.en).sort())
})
