import { handleInvitation } from '@/lib/quotation-invitations/server'
export const GET = (request: Request) => handleInvitation('list', request)
export const POST = (request: Request) => handleInvitation('create', request)
