import { handleInvitation } from '@/lib/quotation-invitations/server'
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleInvitation('link', request, (await params).id)
}
