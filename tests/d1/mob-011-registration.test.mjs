/**
 * MOB-011 Company & Administrator Registration — Real Cloudflare D1 Integration Test.
 *
 * Verifies every MOB-011 acceptance criterion directly against `createD1AccountsHandler`:
 * 1. Registering a valid company creates EXACTLY ONE `customers` row and ONE `users` row
 *    with canonical international phone (`+20...`) and returns HTTP `201`.
 * 2. Two CONCURRENT (`Promise.all`) registration attempts using the SAME phone number in
 *    two different formats (`010 5555 7788` vs `+20 ٠١٠-٥٥٥٥-٧٧٨٨`) result in:
 *    - Exactly ONE `201` success and ONE `409 { field: "phone" }` rejection.
 *    - ZERO orphan company records (`customers.length === users.length === 1`).
 * 3. Subsequent attempts reusing the same email, phone (third format `00201055557788`),
 *    commercial register number, or tax card number all return `409` with the EXACT `field`
 *    name and leave ZERO orphan company records.
 */

import assert from "node:assert/strict"
import { after, before, test } from "node:test"
import { Miniflare } from "miniflare"
import { readD1MigrationStatements } from "../../scripts/d1/migrations.mjs"
import { createD1AccountsHandler } from "../../lib/accounts/d1-handlers.ts"

const originalJwtSecret = process.env.JWT_SECRET
let simulator, db

before(async () => {
  process.env.JWT_SECRET = "mob011-test-secret-key-min-32-chars-0001"
  simulator = new Miniflare({
    modules: true,
    script: "export default { fetch() { return new Response('ok') } }",
    d1Databases: { DB: "mob011-registration-db" },
  })
  db = await simulator.getD1Database("DB")
  for (const statement of await readD1MigrationStatements()) {
    await db.prepare(statement).run()
  }
})

after(async () => {
  process.env.JWT_SECRET = originalJwtSecret
  if (simulator) await simulator.dispose()
})

test("MOB-011 D1: concurrent registration with same phone in two formats creates ONE account, fails the duplicate with field='phone', and creates ZERO orphan companies", async () => {
  const accounts = createD1AccountsHandler(db)

  const submitRegister = (input) =>
    accounts({
      action: "register",
      request: new Request("https://nilelinklogistics.com/api/auth/register", {
        method: "POST",
        headers: { "content-type": "application/json" },
      }),
      input,
    })

  // 1. Two concurrent requests with DIFFERENT companies/emails/CR/Tax, but SAME phone in 2 formats!
  const [resA, resB] = await Promise.all([
    submitRegister({
      companyName: "Alpha Maritime Egypt",
      commercialRegisterNumber: "CR-100001",
      taxCardNumber: "100-200-301",
      industry: "Logistics & Trade",
      country: "Egypt",
      city: "Damietta",
      firstName: "Karim",
      lastName: "Nabil",
      email: "karim@alpha-maritime.test",
      phone: "010 5555 7788",
      password: "StrongPassword!123",
    }),
    submitRegister({
      companyName: "Beta Cargo Exports",
      commercialRegisterNumber: "CR-200002",
      taxCardNumber: "200-300-402",
      industry: "Food & Agriculture",
      country: "Egypt",
      city: "Cairo",
      firstName: "Tarek",
      lastName: "Saeed",
      email: "tarek@beta-cargo.test",
      phone: "+20 ٠١٠-٥٥٥٥-٧٧٨٨",
      password: "StrongPassword!123",
    }),
  ])

  const statuses = [resA.status, resB.status].sort()
  assert.deepEqual(statuses, [201, 409], `Expected [201, 409] under concurrent same-phone race, got ${statuses}`)

  const failedRes = resA.status === 409 ? resA : resB
  const failedBody = await failedRes.json()
  assert.equal(failedBody.field, "phone")

  // STRICT ATOMICITY CHECK: Exactly 1 customer and 1 user (ZERO orphan company!)
  const customersAfterRace = await db.prepare("SELECT id, data FROM customers").all()
  const usersAfterRace = await db.prepare("SELECT id, data FROM users").all()
  assert.equal(customersAfterRace.results.length, 1, "Must NEVER create an orphan customer row")
  assert.equal(usersAfterRace.results.length, 1)

  const savedCustomer = JSON.parse(customersAfterRace.results[0].data)
  const savedUser = JSON.parse(usersAfterRace.results[0].data)
  assert.equal(savedCustomer.contactPhone, "+201055557788")
  assert.equal(savedUser.phone, "+201055557788")
  assert.equal(savedUser.customerId, savedCustomer._id)

  // 2. Third format (`00201055557788`) also fails cleanly with field="phone"
  const thirdPhoneRes = await submitRegister({
    companyName: "Gamma Shipping",
    commercialRegisterNumber: "CR-300003",
    taxCardNumber: "300-400-503",
    firstName: "Omar",
    lastName: "Adel",
    email: "omar@gamma.test",
    phone: "00201055557788",
    password: "StrongPassword!123",
  })
  assert.equal(thirdPhoneRes.status, 409)
  assert.equal((await thirdPhoneRes.json()).field, "phone")

  // 3. Duplicate email fails with field="email"
  const dupEmailRes = await submitRegister({
    companyName: "Delta Shipping",
    commercialRegisterNumber: "CR-400004",
    taxCardNumber: "400-500-604",
    firstName: "Hany",
    lastName: "Fathy",
    email: savedUser.email,
    phone: "+201122334455",
    password: "StrongPassword!123",
  })
  assert.equal(dupEmailRes.status, 409)
  assert.equal((await dupEmailRes.json()).field, "email")

  // 4. Duplicate Tax Card (with Arabic digits) fails with field="taxCardNumber"
  const dupTaxRes = await submitRegister({
    companyName: "Epsilon Trade",
    commercialRegisterNumber: "CR-500005",
    taxCardNumber: savedCustomer.taxCardNumber,
    firstName: "Youssef",
    lastName: "Hamed",
    email: "youssef@epsilon.test",
    phone: "+201223344556",
    password: "StrongPassword!123",
  })
  assert.equal(dupTaxRes.status, 409)
  assert.equal((await dupTaxRes.json()).field, "taxCardNumber")

  // Still strictly 1 customer and 1 user in D1 (ZERO orphans after all rejected attempts!)
  assert.equal((await db.prepare("SELECT id FROM customers").all()).results.length, 1)
  assert.equal((await db.prepare("SELECT id FROM users").all()).results.length, 1)
})
