import assert from 'node:assert/strict'
import { before, after, test } from 'node:test'
import { Miniflare } from 'miniflare'
import { readD1MigrationStatements } from '../../scripts/d1/migrations.mjs'
import { createInvitationHandler, d1InvitationBackend } from '../../lib/quotation-invitations/server.ts'
import { invitationCookie, digest, offerRecords } from '../../lib/quotation-invitations/core.ts'
import { createAccessToken, ACCESS_COOKIE_NAME } from '../../lib/auth/token-service.ts'
import { createD1AccountsHandler } from '../../lib/accounts/d1-handlers.ts'
import { createD1WorkflowHandler } from '../../lib/workflows/d1-handlers.ts'
import { WorkflowStore, timestamped } from '../../lib/workflows/runtime.ts'

let simulator, db, handle, accounts, workflow, store, manager, otherStaff, designer, recipient, stranger
const keys = ['DATABASE_PROVIDER', 'D1_MIGRATION_PREVIEW', 'NODE_ENV', 'JWT_SECRET']
const env = Object.fromEntries(keys.map(k => [k, process.env[k]]))
const oid = n => n.toString(16).padStart(24, '0')
async function insert(table, value) { await db.prepare(`INSERT INTO ${table}(id,data) VALUES(?,?)`).bind(value._id, JSON.stringify(value)).run() }
async function actor(n, role, extra = {}) {
  const user = timestamped({ _id: oid(n), email: `invitation-${n}@example.test`, firstName: 'Local', lastName: 'Fixture', status: 'active', role, emailVerified: true, ...extra })
  await insert('users', user)
  const cookie = `${ACCESS_COOKIE_NAME}=${await createAccessToken({ userId: user._id, email: user.email, role, firstName: user.firstName, lastName: user.lastName, customerId: user.customerId })}`
  return { user, cookie }
}
function request(actor, payload, token, method = 'POST', origin = 'http://localhost') {
  return new Request('http://localhost/api/fixture', { method, headers: { origin, 'content-type': 'application/json', cookie: [actor?.cookie, token ? `${invitationCookie}=${token}` : null].filter(Boolean).join('; ') }, ...(payload ? { body: JSON.stringify(payload) } : {}) })
}
const offer = overrides => ({ operationId: crypto.randomUUID(), email: recipient.user.email.toUpperCase(), companyName: 'Fixture company', subject: 'Fixture freight offer', currency: 'EGP', notes: 'Synthetic only', operationType: 'import', origin: 'Damietta', destination: 'Hamburg', validUntil: new Date(Date.now() + 5 * 86400000).toISOString(), items: [{ serviceKey: 'sea_freight', description: 'Freight', price: 1250.25 }, { serviceKey: 'customs_clearance', description: 'Clearance', price: 250 }], ...overrides })
async function create(input = offer(), actor = manager) {
  const response = await handle('create', request(actor, input)), data = await response.json()
  assert.equal(response.status, 201, JSON.stringify(data))
  return { ...data, token: new URL(data.path, 'http://localhost').searchParams.get('token') }
}
async function count(table) { return (await db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first()).n }

before(async () => {
  Object.assign(process.env, { DATABASE_PROVIDER: 'd1', D1_MIGRATION_PREVIEW: 'true', NODE_ENV: 'test', JWT_SECRET: 'quotation-invitation-local-fixture-only' })
  simulator = new Miniflare({ modules: true, script: 'export default { fetch() { return new Response("fixture"); } }', compatibilityDate: '2025-04-01', d1Databases: { DB: 'invitation-tests' }, d1Persist: false })
  db = await simulator.getD1Database('DB')
  await db.batch((await readD1MigrationStatements()).map(sql => db.prepare(sql)))
  store = new WorkflowStore(db); handle = createInvitationHandler(d1InvitationBackend(db)); workflow = createD1WorkflowHandler(db)
  accounts = createD1AccountsHandler(db, { sendOtp: async () => ({ success: true, channel: 'email' }) })
  manager = await actor(1, 'super_admin'); otherStaff = await actor(2, 'staff'); designer = await actor(3, 'staff', { staffPermissions: { readOnly: true } })
  for (const n of [11, 12]) await insert('customers', timestamped({ _id: oid(n), companyName: `Fixture ${n}`, taxCardNumber: `INV-${n}`, commercialRegisterNumber: `CR-INV-${n}`, contactEmail: `invitation-${n}@example.test`, accountStatus: 'unverified' }))
  recipient = await actor(4, 'customer_admin', { customerId: oid(11), emailVerified: false, emailVerificationToken: 'fixture-email-verification', emailVerificationExpires: new Date(Date.now() + 86400000).toISOString() })
  stranger = await actor(5, 'customer_admin', { customerId: oid(12) })
})
after(async () => { await simulator?.dispose(); for (const [k, v] of Object.entries(env)) { if (v === undefined) delete process.env[k]; else process.env[k] = v } })

test('staff authentication, designer denial, CSRF and creator-scoped lists', async () => {
  assert.equal((await handle('create', request(null, offer()))).status, 401)
  assert.equal((await handle('create', request(stranger, offer()))).status, 403)
  assert.equal((await handle('create', request(designer, offer()))).status, 403)
  assert.equal((await handle('create', request(manager, offer(), null, 'POST', 'https://evil.test'))).status, 403)
  await create()
  assert.equal((await (await handle('list', request(otherStaff, null, null, 'GET'))).json()).invitations.length, 0)
})
test('pending offer stores only token hash; public resume never exposes price or recipient', async () => {
  const quotes = await count('quotes'), requests = await count('customer_requests'), invited = await create()
  const saved = await store.read('quotation_invitations', invited.invitation._id)
  assert.equal(saved.data.tokenHash, await digest(invited.token)); assert.ok(!JSON.stringify(saved.data).includes(invited.token))
  assert.equal(await count('quotes'), quotes); assert.equal(await count('customer_requests'), requests)
  const res = await handle('resume', request(null, { token: invited.token }))
  assert.deepEqual(await res.json(), { success: true }); assert.match(res.headers.get('set-cookie'), /HttpOnly/i); assert.match(res.headers.get('set-cookie'), /SameSite=lax/i)
  assert.equal(res.headers.get('cache-control'), 'private, no-store')
})
test('same create operation is idempotent; changing a retry payload conflicts', async () => {
  const input = offer(), saved = await create(input), before = await count('quotation_invitations')
  const again = await handle('create', request(manager, input)), data = await again.json()
  assert.equal(again.status, 200); assert.equal(data.invitation._id, saved.invitation._id); assert.equal(data.path, null); assert.equal(await count('quotation_invitations'), before)
  assert.equal((await handle('create', request(manager, { ...input, subject: 'Different offer' }))).status, 409)
})
test('link alone, unverified email and a different verified email cannot claim', async () => {
  const invited = await create(), before = await count('quotes')
  assert.equal((await handle('claim', request(null, null, invited.token))).status, 401)
  assert.equal((await handle('claim', request(recipient, null, invited.token))).status, 403)
  assert.equal((await handle('claim', request(stranger, null, invited.token))).status, 403)
  assert.equal(await count('quotes'), before)
})
test('actual email verification links the quote atomically, preserves company status, and survives retries', async () => {
  const invited = await create()
  const verified = await accounts({ action: 'verify-email', request: request(recipient), input: { token: 'fixture-email-verification' } })
  assert.equal(verified.status, 200)
  const before = await count('quotes'), customerBefore = (await store.read('customers', oid(11))).data.accountStatus
  const result = await handle('claim', request(recipient, null, invited.token)), data = await result.json()
  assert.equal(result.status, 200, JSON.stringify(data)); assert.match(data.quotePath, /^\/portal\/quotes\/[a-f0-9]{24}$/)
  const id = data.quotePath.split('/').pop(), quote = (await store.read('quotes', id)).data
  assert.equal(quote.totalAmount, 1500.25); assert.equal(quote.status, 'sent'); assert.equal(quote.customerId, oid(11)); assert.equal(await count('quotes'), before + 1)
  const parent = (await store.read('customer_requests', quote.requestId)).data
  assert.equal(parent.status, 'quote_provided'); assert.equal(parent.services.length, 2)
  assert.equal((await store.read('customers', oid(11))).data.accountStatus, customerBefore)
  assert.equal((await handle('claim', request(recipient, null, invited.token))).status, 200); assert.equal(await count('quotes'), before + 1)
  assert.equal((await handle('claim', request(stranger, null, invited.token))).status, 403)
  const visible = await workflow({ action: 'quote-get', request: request(recipient, null, null, 'GET'), id })
  assert.equal(visible.status, 200); assert.equal((await visible.json()).quote.totalAmount, 1500.25)
  assert.equal((await workflow({ action: 'quote-get', request: request(stranger, null, null, 'GET'), id })).status, 404)
})
test('rotating a link invalidates the old token and respects staff ownership', async () => {
  const invited = await create()
  assert.equal((await handle('link', request(otherStaff), invited.invitation._id)).status, 404)
  const result = await handle('link', request(manager), invited.invitation._id), data = await result.json()
  assert.equal(result.status, 200)
  assert.equal((await handle('resume', request(null, { token: invited.token }))).status, 410)
  assert.equal((await handle('resume', request(null, { token: new URL(data.path, 'http://localhost').searchParams.get('token') }))).status, 200)
})
test('expiry and malformed tokens reveal no records; failed claim clears stale continuation', async () => {
  const invited = await create(), row = await store.read('quotation_invitations', invited.invitation._id)
  await store.commit({ updates: [{ before: row, patch: { validUntil: new Date(Date.now() - 1000).toISOString() } }] })
  assert.equal((await handle('resume', request(null, { token: invited.token }))).status, 410)
  const claim = await handle('claim', request(recipient, null, invited.token))
  assert.equal(claim.status, 410); assert.match(claim.headers.get('set-cookie'), /Max-Age=0/i)
  assert.equal((await handle('resume', request(null, { token: 'invalid' }))).status, 410)
  assert.deepEqual(await (await handle('claim', request(recipient))).json(), { success: true, pending: false })
})
test('concurrent claims create one offer, request and notification only', async () => {
  const invited = await create(), before = await count('quotes'), notices = await count('notifications')
  const results = await Promise.all([handle('claim', request(recipient, null, invited.token)), handle('claim', request(recipient, null, invited.token))])
  assert.ok(results.every(res => res.status === 200), await Promise.all(results.map(res => res.clone().text())))
  assert.equal(await count('quotes'), before + 1); assert.equal(await count('notifications'), notices + 1)
})
test('failed atomic storage creates no partial request, items or quote; normal retry succeeds', async () => {
  const invited = await create(), counts = await Promise.all(['quotes', 'quote_items', 'customer_requests', 'notifications'].map(count))
  const broken = createInvitationHandler(d1InvitationBackend({ prepare: db.prepare.bind(db), batch: async () => { throw Error('Synthetic storage failure') } }))
  assert.equal((await broken('claim', request(recipient, null, invited.token))).status, 503)
  assert.equal((await store.read('quotation_invitations', invited.invitation._id)).data.status, 'pending')
  assert.deepEqual(await Promise.all(['quotes', 'quote_items', 'customer_requests', 'notifications'].map(count)), counts)
  assert.equal((await handle('claim', request(recipient, null, invited.token))).status, 200)
})
test('a genuinely new registration receives the invitation only after email verification', async () => {
  const email = 'new-quotation-registration@example.test'
  const invited = await create(offer({ email }))
  const registered = await accounts({ action: 'register', request: request(null), input: { email, firstName: 'New', lastName: 'Customer', password: 'FixtureQuote2026!Only', companyName: 'New quotation fixture', commercialRegisterNumber: 'CR-NEW-INVITATION', taxCardNumber: '901234567891', phone: '+201000000099', country: 'Egypt', city: 'Cairo' } })
  assert.equal(registered.status, 201, await registered.clone().text())
  const created = (await registered.json()).user
  const row = (await store.list('users', 'email=?', [email]))[0].data
  const customerActor = { user: row, cookie: `${ACCESS_COOKIE_NAME}=${await createAccessToken({ userId: row._id, email, role: row.role, customerId: row.customerId, firstName: row.firstName, lastName: row.lastName, emailVerified: false })}` }
  assert.equal((await handle('claim', request(customerActor, null, invited.token))).status, 403)
  const verified = await accounts({ action: 'verify-email', request: request(customerActor), input: { token: row.emailVerificationToken } })
  assert.equal(verified.status, 200)
  const claimed = await handle('claim', request(customerActor, null, invited.token))
  assert.equal(claimed.status, 200, await claimed.clone().text())
  const quote = (await store.read('quotes', (await claimed.json()).quotePath.split('/').pop())).data
  assert.equal(quote.customerId, created.customerId)
})
test('server validates prices and validity, ignoring no client totals; records validate with Mongo models', async () => {
  for (const change of [{ validUntil: new Date(Date.now() - 1000).toISOString() }, { validUntil: new Date(Date.now() + 31 * 86400000).toISOString() }, { totalAmount: 1 }, { items: [{ serviceKey: 'sea_freight', description: 'Bad', price: 1.234 }] }]) assert.equal((await handle('create', request(manager, offer(change)))).status, 400)
  const saved = await create(), invite = (await store.read('quotation_invitations', saved.invitation._id)).data
  const records = offerRecords(invite, { ...recipient.user, emailVerified: true }, 'NL-REQ-EXT-FIXTURE', 'NL-QT-EXT-FIXTURE')
  const models = await import('../../lib/models/index.ts')
  await new models.CustomerRequest(records.request).validate(); await new models.Quote(records.quote).validate()
  for (const service of records.services) await new models.RequestService(service).validate()
  for (const item of records.items) await new models.QuoteItem(item).validate()
})
