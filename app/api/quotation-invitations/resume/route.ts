import { handleInvitation } from '@/lib/quotation-invitations/server'
export const POST = (request: Request) => handleInvitation('resume', request)
