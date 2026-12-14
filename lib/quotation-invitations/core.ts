import { z } from 'zod'
import { priceQuoteRows, progressivePricingSchema } from '../finance/progressive-pricing'

export const invitationCookie = 'nilelink_quote_invitation'
export const services = ['sea_freight', 'air_freight', 'land_freight', 'customs_clearance', 'warehousing', 'inland_transportation', 'general_inquiry'] as const
const money = z.number().finite().min(0).max(999999999).refine(value => Math.abs(value * 100 - Math.round(value * 100)) < 0.00001)
const pricingRow = z.object({
  description: z.string().trim().max(300),
  basePrice: money,
  additionalCharges: money,
  progressivePricing: progressivePricingSchema.optional(),
}).strict()
export const invitationSchema = z.object({
  operationId: z.string().uuid(), email: z.string().trim().toLowerCase().email().max(254),
  companyName: z.string().trim().min(2).max(200), subject: z.string().trim().min(3).max(200),
  notes: z.string().trim().max(3000).default(''), currency: z.enum(['EGP', 'USD', 'EUR']),
  validUntil: z.string().datetime(), operationType: z.enum(['import', 'export', 'transit', 'none']).default('none'),
  origin: z.string().trim().max(200).default(''), destination: z.string().trim().max(200).default(''),
  items: z.array(z.object({ serviceKey: z.enum(services), description: z.string().trim().min(1).max(300),
    price: z.number().finite().positive().max(999999999).refine(n => Number.isSafeInteger(Math.round(n * 100)) && Math.abs(n * 100 - Math.round(n * 100)) < 0.00001, 'Use at most two decimal places'),
    breakdown: z.array(pricingRow).min(1).max(30).optional(),
  }).strict()).min(1).max(20),
}).strict()
export type Offer = z.infer<typeof invitationSchema>
export type Invitation = Offer & { _id: string; tokenHash: string; createdBy: string; createdAt: string; status: 'pending' | 'claimed'; claimedBy?: string; customerId?: string; quoteId: string; requestId: string; quoteNumber?: string; fingerprint: string }
export class InvitationError extends Error { status: number; constructor(status: number, message: string) { super(message); this.status = status } }
export function fail(status: number, message: string): never { throw new InvitationError(status, message) }
export const randomId = () => [...crypto.getRandomValues(new Uint8Array(12))].map(n => n.toString(16).padStart(2, '0')).join('')
export const randomToken = () => [...crypto.getRandomValues(new Uint8Array(32))].map(n => n.toString(16).padStart(2, '0')).join('')
export async function digest(value: string) { return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)))].map(n => n.toString(16).padStart(2, '0')).join('') }
export function parseOffer(input: unknown): Offer {
  const result = invitationSchema.safeParse(input)
  if (!result.success) fail(400, 'Review the recipient, validity and quotation items')
  const offer = result.data, remaining = Date.parse(offer.validUntil) - Date.now()
  if (remaining <= 0 || remaining > 30 * 86400000) fail(400, 'Validity must be in the next 30 days')
  if (new Set(offer.items.map(i => i.serviceKey)).size !== offer.items.length) fail(400, 'Use one line per service')
  if (offer.items.some(i => ['sea_freight', 'air_freight', 'land_freight', 'customs_clearance', 'inland_transportation'].includes(i.serviceKey)) && offer.operationType === 'none') fail(400, 'Choose import, export or transit')
  for (const item of offer.items) {
    if (!item.breakdown) continue
    try {
      const pricing = priceQuoteRows(item.breakdown.map(row => ({ ...row, description: row.description || item.description })))
      if (pricing.finalPrice <= 0 || pricing.finalPrice > 999999999) throw new Error('Invalid total')
      item.price = pricing.finalPrice
      item.breakdown = pricing.breakdown
    } catch {
      fail(400, 'Review the quotation line prices and pricing tiers')
    }
  }
  return offer
}
export function assertRecipient(invite: Invitation, user: any) {
  if (!['customer', 'customer_admin'].includes(user.role) || !user.customerId || !['active', 'pending_verification'].includes(user.status)) fail(403, 'A customer account is required')
  if (user.emailVerified !== true) fail(403, 'Verify your email before opening this quotation')
  if (String(user.email).trim().toLowerCase() !== invite.email) fail(403, 'Sign in using the verified email that received this invitation')
  if (invite.status === 'claimed') {
    if (invite.claimedBy !== String(user._id) || invite.customerId !== String(user.customerId)) fail(403, 'This invitation belongs to another account')
    return
  }
  if (Date.parse(invite.validUntil) <= Date.now()) fail(410, 'This quotation invitation has expired. Contact NileLink Logistics for a new offer')
}
export function offerRecords(invite: Invitation, user: any, trackingNumber: string, quoteNumber: string) {
  const stamp = new Date().toISOString(), customerId = String(user.customerId)
  const lineRecords = invite.items.map(item => ({ _id: randomId(), requestId: invite.requestId, serviceKey: item.serviceKey, details: { origin: invite.origin, destination: invite.destination }, status: 'pending', timeline: [] }))
  const totalAmount = invite.items.reduce((sum, i) => sum + Math.round(i.price * 100), 0) / 100
  return {
    request: { _id: invite.requestId, customerId, requestedBy: String(user._id), assignedStaffId: invite.createdBy, trackingNumber,
      subject: invite.subject, description: invite.subject, operationType: invite.operationType, origin: invite.origin, destination: invite.destination,
      priority: 'medium' as const, quoteRequired: true, status: 'quote_provided' as const, services: lineRecords.map(s => s._id), details: { origin: invite.origin, destination: invite.destination },
      timeline: [{ status: 'quote_provided', title: 'Quotation linked after email verification', comment: quoteNumber, updatedBy: invite.createdBy, createdAt: stamp }], attachments: [], createdAt: stamp, updatedAt: stamp },
    services: lineRecords.map(s => ({ ...s, createdAt: stamp, updatedAt: stamp })),
    quote: { _id: invite.quoteId, customerId, requestId: invite.requestId, quoteNumber, status: 'sent' as const, totalAmount, currency: invite.currency, validUntil: invite.validUntil, notes: invite.notes, createdBy: invite.createdBy, createdAt: stamp, updatedAt: stamp },
    items: invite.items.map((item, i) => {
      const pricing = priceQuoteRows(item.breakdown ?? [{ description: item.description, basePrice: item.price, additionalCharges: 0 }])
      const isTiered = pricing.breakdown.some(row => row.progressivePricing)
      return { _id: randomId(), quoteId: invite.quoteId, requestServiceId: lineRecords[i]._id, serviceKey: item.serviceKey,
        ...pricing, isTiered, tiers: isTiered ? pricing.tiers : [], discount: 0, currency: invite.currency,
        note: item.description, auditTrail: [], createdAt: stamp, updatedAt: stamp }
    }),
  }
}
export function safeInvitation(invite: Invitation) { return { _id: invite._id, email: invite.email, companyName: invite.companyName, subject: invite.subject, status: invite.status, validUntil: invite.validUntil, currency: invite.currency, totalAmount: invite.items.reduce((s, i) => s + Math.round(i.price * 100), 0) / 100, quoteId: invite.status === 'claimed' ? invite.quoteId : null } }
