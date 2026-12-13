import { NextResponse } from 'next/server'
import { getDatabaseProvider } from '../db/provider'
import { getD1, type D1Binding } from '../db/d1'
import { getSessionFromRequest } from '../auth/token-service'
import { isReadOnlyDesigner } from '../auth/staff-categories'
import { checkRateLimit } from '../auth/rate-limiter'
import { WorkflowStore, WorkflowError, actorFor, notification } from '../workflows/runtime'
import { newRequestNumber } from '../references/numbering'
import { invitationCookie, digest, randomToken, randomId, parseOffer, assertRecipient, offerRecords, safeInvitation, InvitationError, fail } from './core'
import type { Invitation } from './core'

type Action = 'create' | 'list' | 'link' | 'resume' | 'claim' | 'dismiss'
type User = { _id: string; role: string; status: string; email: string; customerId?: string; emailVerified?: boolean; staffPermissions?: any; [key: string]: any }
interface Backend {
  user(request: Request): Promise<User>
  byToken(hash: string): Promise<Invitation | null>
  byId(id: string): Promise<Invitation | null>
  list(user: User): Promise<Invitation[]>
  insert(invite: Invitation, user: User): Promise<void>
  rotate(invite: Invitation, hash: string, user: User): Promise<void>
  claim(invite: Invitation, user: User, request: Request): Promise<string>
}
const json = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' } })
function tokenFromCookie(request: Request) { return request.headers.get('cookie')?.split(';').map(p => p.trim()).find(p => p.startsWith(invitationCookie + '='))?.slice(invitationCookie.length + 1) }
function clearCookie(response: NextResponse) { response.cookies.set(invitationCookie, '', { path: '/', httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 0 }); return response }
function requireStaff(user: User) { if (!['staff', 'super_admin'].includes(user.role) || !['active'].includes(user.status) || isReadOnlyDesigner(user)) fail(403, 'Quotation staff access required') }
function manages(user: User, invite: Invitation) { requireStaff(user); if (user.role !== 'super_admin' && invite.createdBy !== user._id) fail(404, 'Invitation unavailable') }
function validToken(value: unknown): value is string { return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value) }
function usable(invite: Invitation | null): Invitation {
  if (!invite) return fail(410, 'Invitation unavailable or expired. Ask NileLink Logistics for a new link')
  if (invite.status !== 'claimed' && Date.parse(invite.validUntil) <= Date.now()) fail(410, 'Invitation unavailable or expired. Ask NileLink Logistics for a new link')
  return invite
}
async function input(request: Request) { try { const value = await request.json(); if (!value || typeof value !== 'object' || Array.isArray(value)) fail(400, 'Invalid input'); return value } catch { return fail(400, 'Invalid input') } }

export function d1InvitationBackend(db: D1Binding): Backend {
  const store = new WorkflowStore(db)
  return {
    async user(request) { return (await actorFor(store, request)).user as User },
    async byToken(hash) { return (await store.list('quotation_invitations', 'tokenHash = ?', [hash]))[0]?.data as Invitation ?? null },
    async byId(id) { return (await store.read('quotation_invitations', id))?.data as Invitation ?? null },
    async list(user) { return (await store.list('quotation_invitations', user.role === 'super_admin' ? '1=1' : 'createdBy=?', user.role === 'super_admin' ? [] : [user._id], "json_extract(data,'$.createdAt') DESC LIMIT 100")).map(row => row.data as Invitation) },
    async insert(invite, user) {
      const actor = await store.read('users', user._id)
      if (!actor) fail(401, 'Account unavailable')
      requireStaff(actor.data as User)
      await store.commit({ checks: [actor], inserts: [{ table: 'quotation_invitations', data: invite }] })
    },
    async rotate(invite, hash, user) {
      const row = await store.read('quotation_invitations', invite._id), actor = await store.read('users', user._id)
      if (!row || !actor) fail(404, 'Invitation unavailable')
      manages(actor.data as User, row.data as Invitation)
      if (row.data.status !== 'pending') fail(409, 'The invitation has already been claimed')
      await store.commit({ checks: [actor], updates: [{ before: row, patch: { tokenHash: hash } }] })
    },
    async claim(invite, _user, request) {
      const actor = await actorFor(store, request)
      const row = await store.read('quotation_invitations', invite._id)
      if (!row || row.data.tokenHash !== invite.tokenHash) fail(410, 'Invitation unavailable')
      const current = row.data as Invitation
      assertRecipient(current, actor.user)
      if (current.status === 'claimed') return current.quoteId
      if (!actor.customer || actor.customer.data.accountStatus === 'inactive') fail(403, 'Customer account unavailable')
      const numbering = await newRequestNumber(db, actor.customer)
      const records = offerRecords(current, actor.user, numbering.trackingNumber, await store.nextNumber('quote'))
      Object.assign(records.request, numbering)
      try {
        await store.commit({ checks: [actor.snapshot, actor.customer], updates: [{ before: row, patch: { status: 'claimed', claimedBy: actor.user._id, customerId: actor.customer.id, claimedAt: new Date().toISOString(), quoteNumber: records.quote.quoteNumber } }], inserts: [
          { table: 'customer_requests', data: records.request }, { table: 'quotes', data: records.quote },
          ...records.services.map(data => ({ table: 'request_services' as const, data })), ...records.items.map(data => ({ table: 'quote_items' as const, data })),
          { table: 'notifications', data: notification({ recipientCustomerId: actor.customer.id, recipientUserId: actor.user._id, title: 'عرض سعر جديد / New quotation', message: records.quote.quoteNumber, relatedRequestId: current.requestId, actionUrl: `/portal/quotes/${current.quoteId}` }) },
        ] })
      } catch (error) {
        // A simultaneous claim is successful only for this same verified user/customer.
        const retry = await store.read('quotation_invitations', current._id)
        if (retry?.data.status !== 'claimed') throw error
        assertRecipient(retry.data as Invitation, actor.user)
      }
      return current.quoteId
    },
  }
}

async function mongoInvitationBackend(): Promise<Backend> {
  const { connectDB } = await import('../mongodb')
  const mongoose = await connectDB()
  const { User: Users, Customer, Quote, QuoteItem, CustomerRequest, RequestService, Notification } = await import('../models')
  // A separate collection preserves pending offers without creating fake customers or orders.
  const collection = mongoose.connection.db!.collection<any>('quotation_invitations')
  async function freshUser(request: Request) {
    const session = await getSessionFromRequest(request)
    if (!session || session.tokenType !== 'access') return fail(401, 'Authentication required')
    const user = await Users.findById(session.userId).lean() as any
    if (!user || !['active', 'pending_verification'].includes(user.status)) fail(401, 'Account unavailable')
    return { ...user, _id: String(user._id), customerId: user.customerId ? String(user.customerId) : undefined } as User
  }
  return {
    user: freshUser,
    async byId(id) { return await collection.findOne({ _id: id }) as Invitation | null },
    async byToken(hash) { return await collection.findOne({ tokenHash: hash }) as Invitation | null },
    async list(user) { return await collection.find(user.role === 'super_admin' ? {} : { createdBy: user._id }).sort({ createdAt: -1 }).limit(100).toArray() as Invitation[] },
    async insert(invite) { await collection.createIndex({ tokenHash: 1 }, { unique: true }); await collection.insertOne(invite) },
    async rotate(invite, hash) { const result = await collection.updateOne({ _id: invite._id, tokenHash: invite.tokenHash, status: 'pending' }, { $set: { tokenHash: hash } }); if (result.modifiedCount !== 1) fail(409, 'Invitation changed. Reload before retrying') },
    async claim(invite, _user, request) {
      const transaction = await mongoose.startSession()
      try {
        await transaction.withTransaction(async () => {
          const authenticated = await getSessionFromRequest(request)
          const user = authenticated ? await Users.findById(authenticated.userId).session(transaction).lean() as any : null
          const current = await collection.findOne({ _id: invite._id, tokenHash: invite.tokenHash }, { session: transaction }) as Invitation | null
          if (!current || !user) fail(410, 'Invitation unavailable')
          assertRecipient(current, user)
          if (current.status === 'claimed') return
          const lockedUser = await Users.updateOne({ _id: user._id, email: user.email, emailVerified: true, customerId: user.customerId, status: { $in: ['active', 'pending_verification'] } }, { $inc: { __v: 1 } }, { session: transaction })
          if (lockedUser.modifiedCount !== 1) fail(409, 'Account changed. Retry after signing in')
          const customer = await Customer.findById(user.customerId).session(transaction).lean()
          if (!customer || customer.accountStatus === 'inactive') fail(403, 'Customer account unavailable')
          const reference = `EXT-${current._id.toUpperCase()}`
          const records = offerRecords(current, user, `NL-REQ-${reference}`, `NL-QT-${reference}`)
          await CustomerRequest.create([records.request], { session: transaction })
          await RequestService.create(records.services, { session: transaction })
          await Quote.create([records.quote], { session: transaction })
          await QuoteItem.create(records.items, { session: transaction })
          await Notification.create([{ recipientCustomerId: user.customerId, recipientUserId: user._id, targetAudience: 'customer', channel: 'in_app', type: 'request_update', severity: 'normal', title: 'عرض سعر جديد / New quotation', message: records.quote.quoteNumber, relatedRequestId: current.requestId, actionUrl: `/portal/quotes/${current.quoteId}` }], { session: transaction })
          const saved = await collection.updateOne({ _id: current._id, status: 'pending', tokenHash: current.tokenHash }, { $set: { status: 'claimed', claimedBy: String(user._id), customerId: String(user.customerId), claimedAt: new Date().toISOString(), quoteNumber: records.quote.quoteNumber } }, { session: transaction })
          if (saved.modifiedCount !== 1) fail(409, 'Invitation changed. Retry')
        })
        return invite.quoteId
      } finally { await transaction.endSession() }
    },
  }
}

export function createInvitationHandler(backend: Backend) {
  return async (action: Action, request: Request, id?: string): Promise<NextResponse> => {
    try {
      const url = new URL(request.url)
      if (request.method !== 'GET' && request.headers.get('origin') !== url.origin) fail(403, 'Invalid request origin')
      if (action === 'dismiss') return clearCookie(json({ success: true }))
      if (action === 'resume') {
        const limiter = checkRateLimit(`quote-invite:${request.headers.get('x-forwarded-for')?.split(',')[0] || 'unknown'}`, { windowMs: 900000, maxAttempts: 30 })
        if (!limiter.allowed) fail(429, 'Too many attempts. Try again later')
        const incoming = await input(request)
        const token = incoming.token || tokenFromCookie(request)
        if (!validToken(token)) fail(410, 'Invitation unavailable or expired')
        const invite = usable(await backend.byToken(await digest(token)))
        const result = json({ success: true })
        result.cookies.set(invitationCookie, token, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: Math.max(60, Math.min(7 * 86400, Math.floor((Date.parse(invite.validUntil) - Date.now()) / 1000))) })
        return result
      }
      if (action === 'claim' && !tokenFromCookie(request)) return json({ success: true, pending: false })
      const user = await backend.user(request)
      if (action === 'claim') {
        const token = tokenFromCookie(request)
        if (!validToken(token)) return clearCookie(json({ error: 'Invitation unavailable' }, 410))
        const invite = usable(await backend.byToken(await digest(token)))
        assertRecipient(invite, user)
        const quoteId = await backend.claim(invite, user, request)
        return clearCookie(json({ success: true, pending: false, quotePath: `/portal/quotes/${quoteId}` }))
      }
      requireStaff(user)
      if (action === 'list') return json({ success: true, invitations: (await backend.list(user)).map(safeInvitation) })
      if (action === 'link') {
        const invite = id ? await backend.byId(id) : null
        if (!invite) fail(404, 'Invitation unavailable')
        manages(user, invite); usable(invite)
        if (invite.status !== 'pending') fail(409, 'The quotation is already linked')
        const token = randomToken()
        await backend.rotate(invite, await digest(token), user)
        return json({ success: true, path: `/quotation-invitation?token=${token}` })
      }
      if (action === 'create') {
        const offer = parseOffer(await input(request))
        const fingerprint = await digest(JSON.stringify(offer))
        const inviteId = (await digest(user._id + ':' + offer.operationId)).slice(0, 24)
        const existing = await backend.byId(inviteId)
        if (existing) {
          manages(user, existing)
          if (existing.fingerprint !== fingerprint) fail(409, 'This operation was already saved with different details')
          return json({ success: true, invitation: safeInvitation(existing), path: null, existing: true })
        }
        const token = randomToken()
        const invite: Invitation = { ...offer, _id: inviteId, tokenHash: await digest(token), createdBy: user._id, createdAt: new Date().toISOString(), status: 'pending', quoteId: randomId(), requestId: randomId(), fingerprint }
        await backend.insert(invite, user)
        return json({ success: true, invitation: safeInvitation(invite), path: `/quotation-invitation?token=${token}` }, 201)
      }
      return json({ error: 'Unsupported action' }, 404)
    } catch (error) {
      if (error instanceof InvitationError || error instanceof WorkflowError) {
        const result = json({ error: error.message }, error.status)
        return action === 'claim' && error.status === 410 ? clearCookie(result) : result
      }
      return json({ error: 'Quotation operation unavailable. Nothing was sent. Retry or contact your administrator.' }, 503)
    }
  }
}

export async function handleInvitation(action: Action, request: Request, id?: string) {
  try {
    const backend = getDatabaseProvider() === 'd1' ? d1InvitationBackend(await getD1()) : await mongoInvitationBackend()
    return await createInvitationHandler(backend)(action, request, id)
  } catch { return json({ error: 'Quotation invitations are unavailable. Check the database migration.' }, 503) }
}
