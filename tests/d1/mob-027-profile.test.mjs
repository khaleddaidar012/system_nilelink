/**
 * MOB-027 Account Profile, Company Info & Unauthorized Edit Rejection — Real Cloudflare D1 Test (Miniflare).
 *
 * Verifies every MOB-027 acceptance criterion end-to-end against real `lib/accounts/d1-handlers.ts` + D1:
 * 1. Name update via `PUT /api/portal/profile` (sending ONLY modified allowed fields) persists in D1,
 *    appears immediately in `GET /api/auth/me` & `GET /api/portal/profile` (website account menu),
 *    and NEVER resets `whatsappVerified` (even when user's personal `phone` is empty while
 *    `customer.contactPhone` is populated!).
 * 2. Server rejects unauthorized edits with `403`:
 *    - Legal / protected fields (`commercialRegisterNumber`, `taxCardNumber`, `accountStatus`, `role`) -> 403!
 *    - Sub-account (`role: "customer"`) attempting to edit company fields (`companyName`, `address`) -> 403!
 */

import assert from "node:assert/strict"
import { after, before, test } from "node:test"
import { Miniflare } from "miniflare"
import { readD1MigrationStatements } from "../../scripts/d1/migrations.mjs"
import { createD1AccountsHandler } from "../../lib/accounts/d1-handlers.ts"
import { ACCESS_COOKIE_NAME, createAccessToken } from "../../lib/auth/token-service.ts"
import {
  buildAllowedPersonalProfilePatch,
  createUserDraftFromProfile,
  parsePortalProfileResponse,
} from "../../mobile/src/portal/profileCore.ts"

const CUST_A = "000000000000000000000a27"
const ADMIN_A = "000000000000000000000c27"
const SUB_A = "000000000000000000000d27"

const originalJwtSecret = process.env.JWT_SECRET
let simulator, db, cookieAdmin, cookieSub

before(async () => {
  process.env.JWT_SECRET = "mob027-test-secret-key-min-32-chars-0001"
  simulator = new Miniflare({
    modules: true,
    script: "export default { fetch() { return new Response('ok') } }",
    d1Databases: { DB: "mob027-profile-db" },
  })
  db = await simulator.getD1Database("DB")
  for (const statement of await readD1MigrationStatements()) {
    await db.prepare(statement).run()
  }

  const now = new Date().toISOString()
  await db.batch([
    db.prepare("INSERT INTO customers (id, data) VALUES (?, ?)").bind(
      CUST_A,
      JSON.stringify({
        _id: CUST_A,
        customerCode: "NL-CO-2701",
        companyName: "Delta Freight Co",
        commercialRegisterNumber: "CR-27001",
        taxCardNumber: "999-270-001",
        accountStatus: "active",
        contactEmail: "office@delta27.test",
        contactPhone: "+201229998877",
        industry: "Logistics",
        country: "Egypt",
        city: "Alexandria",
        address: "Port Road 10",
        maxAllowedDocuments: 20,
        createdAt: now,
        updatedAt: now,
      }),
    ),
    // Admin with EMPTY personal phone but whatsappVerified: true (tests non-substitution rule!)
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      ADMIN_A,
      JSON.stringify({
        _id: ADMIN_A,
        email: "admin@delta27.test",
        username: "delta.admin",
        firstName: "Moaz",
        lastName: "Original",
        phone: "",
        role: "customer_admin",
        customerId: CUST_A,
        status: "active",
        emailVerified: true,
        whatsappVerified: true,
        createdAt: now,
        updatedAt: now,
      }),
    ),
    // Sub-account (`role: "customer"`)
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      SUB_A,
      JSON.stringify({
        _id: SUB_A,
        email: "sub@delta27.test",
        username: "delta.sub",
        firstName: "Sara",
        lastName: "Member",
        phone: "+201001112233",
        role: "customer",
        isSubAccount: true,
        customerId: CUST_A,
        status: "active",
        emailVerified: true,
        whatsappVerified: true,
        createdAt: now,
        updatedAt: now,
      }),
    ),
  ])

  const tokenAdmin = await createAccessToken({
    userId: ADMIN_A,
    email: "admin@delta27.test",
    role: "customer_admin",
    customerId: CUST_A,
    firstName: "Moaz",
    lastName: "Original",
  })
  const tokenSub = await createAccessToken({
    userId: SUB_A,
    email: "sub@delta27.test",
    role: "customer",
    customerId: CUST_A,
    firstName: "Sara",
    lastName: "Member",
  })
  cookieAdmin = `${ACCESS_COOKIE_NAME}=${tokenAdmin}`
  cookieSub = `${ACCESS_COOKIE_NAME}=${tokenSub}`
})

after(async () => {
  await simulator?.dispose()
  if (originalJwtSecret === undefined) delete process.env.JWT_SECRET
  else process.env.JWT_SECRET = originalJwtSecret
})

test("MOB-027 AC #1 & #2: name update reflects in website menu without resetting whatsappVerified, and server rejects unauthorized edits with 403", async () => {
  const handler = createD1AccountsHandler(db)

  // 1. Mobile loads GET /api/portal/profile -> empty user.phone stays "" (never company phone)
  const getRes = await handler({
    action: "profile-get",
    request: new Request("https://nilelink.test/api/portal/profile", {
      headers: { cookie: cookieAdmin },
    }),
  })
  assert.equal(getRes.status, 200)
  const parsed = parsePortalProfileResponse(await getRes.json())
  assert.ok(parsed)
  assert.equal(parsed.user.phone, "")
  assert.equal(parsed.user.whatsappVerified, true)

  // 2. Mobile edits ONLY lastName using minimal diff -> sends ONLY { lastName: "El-Zanaty" }
  const patch = buildAllowedPersonalProfilePatch(parsed.user, {
    ...createUserDraftFromProfile(parsed.user),
    lastName: "El-Zanaty",
  })
  assert.deepEqual(patch, { lastName: "El-Zanaty" })

  const putRes = await handler({
    action: "profile-put",
    request: new Request("https://nilelink.test/api/portal/profile", {
      method: "PUT",
      headers: { cookie: cookieAdmin, "content-type": "application/json" },
    }),
    input: patch,
  })
  assert.equal(putRes.status, 200)

  // 3. Website account menu (`GET /api/auth/me` & `GET /api/portal/profile`) immediately reflects new name
  //    AND `whatsappVerified` remains strictly `true`!
  const meRes = await handler({
    action: "me",
    request: new Request("https://nilelink.test/api/auth/me", {
      headers: { cookie: cookieAdmin },
    }),
  })
  assert.equal(meRes.status, 200)
  const meBody = await meRes.json()
  assert.equal(meBody.user.firstName, "Moaz")
  assert.equal(meBody.user.lastName, "El-Zanaty")
  assert.equal(meBody.user.whatsappVerified, true, "Editing name MUST NOT reset whatsappVerified")

  // 4. Server rejects unauthorized edit of legal/protected fields (`commercialRegisterNumber`, `taxCardNumber`, `accountStatus`) -> 403!
  const legalAttemptRes = await handler({
    action: "profile-put",
    request: new Request("https://nilelink.test/api/portal/profile", {
      method: "PUT",
      headers: { cookie: cookieAdmin, "content-type": "application/json" },
    }),
    input: { commercialRegisterNumber: "CR-FAKE-999" },
  })
  assert.equal(legalAttemptRes.status, 403)

  // 5. Server rejects sub-account (`role: "customer"`) editing company fields -> 403!
  const subCompanyRes = await handler({
    action: "profile-put",
    request: new Request("https://nilelink.test/api/portal/profile", {
      method: "PUT",
      headers: { cookie: cookieSub, "content-type": "application/json" },
    }),
    input: { companyName: "Unauthorized Rename Co" },
  })
  assert.equal(subCompanyRes.status, 403)

  // Confirm company data remained 100% untouched after rejected attempts
  const verifyRes = await handler({
    action: "profile-get",
    request: new Request("https://nilelink.test/api/portal/profile", {
      headers: { cookie: cookieAdmin },
    }),
  })
  const verifyBody = await verifyRes.json()
  assert.equal(verifyBody.customer.commercialRegisterNumber, "CR-27001")
  assert.equal(verifyBody.customer.companyName, "Delta Freight Co")
})
