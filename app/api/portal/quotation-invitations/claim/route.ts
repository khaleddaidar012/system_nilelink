import { handleInvitation } from '@/lib/quotation-invitations/server'
export const POST = (request: Request) => handleInvitation('claim', request)
export const DELETE = (request: Request) => handleInvitation('dismiss', request)
