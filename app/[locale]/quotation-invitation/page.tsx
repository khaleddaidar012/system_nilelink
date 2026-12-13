import type { Metadata } from 'next'
import { PortalAccessLayout } from '@/components/auth/PortalAccessLayout'
import { QuotationInvitationLanding } from '@/components/auth/QuotationInvitationLanding'
export const metadata: Metadata = { title: 'Quotation invitation | NileLink Logistics', robots: { index: false, follow: false }, referrer: 'no-referrer' }
export default async function Page({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ token?: string }> }) {
  const [{ locale }, { token }] = await Promise.all([params, searchParams])
  return <PortalAccessLayout locale={locale}><QuotationInvitationLanding token={token || ''} /></PortalAccessLayout>
}
