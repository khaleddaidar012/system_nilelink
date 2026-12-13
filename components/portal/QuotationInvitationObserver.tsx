'use client'
import { useEffect, useState } from 'react'
import { useLocale } from 'next-intl'
import { usePortal } from './PortalContext'

export function QuotationInvitationObserver({ active }: { active: boolean }) {
  const locale = useLocale(), ar = locale === 'ar'
  const { user, logout } = usePortal()
  const customerUserId = user?.id, customerRole = user?.role
  const [error, setError] = useState(''), [hidden, setHidden] = useState(false), [retry, setRetry] = useState(0)
  useEffect(() => {
    if (!active || hidden || !customerUserId || !['customer', 'customer_admin'].includes(customerRole || '')) return
    let stopped = false, busy = false, finished = false
    async function resume() {
      if (busy || stopped || finished) return
      busy = true
      try {
        const check = await fetch('/api/auth/verification-status', { cache: 'no-store' })
        const status = await check.json()
        if (!check.ok || status.emailVerified !== true || stopped) return
        const response = await fetch('/api/portal/quotation-invitations/claim', { method: 'POST', cache: 'no-store' })
        const data = await response.json()
        if (stopped) return
        if (!response.ok) { finished = true; setError(data.error || 'Unable to link quotation'); return }
        finished = true
        if (typeof data.quotePath === 'string' && /^\/portal\/quotes\/[a-f0-9]{24}$/.test(data.quotePath)) {
          const refreshed = await fetch('/api/auth/refresh', { method: 'POST', cache: 'no-store' })
          if (!refreshed.ok) { setError(ar ? 'تم ربط العرض. سجّل الدخول مجددًا لفتحه.' : 'Quotation linked. Sign in again to open it.'); return }
          if (!stopped) window.location.assign(`/${locale}${data.quotePath}`)
        } else setHidden(true)
      } catch { if (!stopped) { finished = true; setError(ar ? 'تعذّر ربط عرض السعر. أعد المحاولة.' : 'Could not link the quotation. Please retry.') } }
      finally { busy = false }
    }
    void resume()
    const timer = window.setInterval(() => { void resume() }, 4000)
    window.addEventListener('focus', resume)
    return () => { stopped = true; window.clearInterval(timer); window.removeEventListener('focus', resume) }
  }, [active, hidden, customerUserId, customerRole, locale, ar, retry])
  if (!active || hidden || !error) return null
  return <aside role="alert" className="fixed bottom-5 inset-x-4 z-50 mx-auto max-w-xl rounded-2xl border border-amber-300 bg-white p-4 text-sm text-slate-900 shadow-xl dark:bg-slate-900 dark:text-white"><p className="font-bold">{ar ? 'عرض السعر المستلم' : 'Your quotation invitation'}</p><p className="my-2">{error}</p><div className="flex flex-wrap gap-3"><button type="button" className="underline" onClick={() => { setError(''); setRetry(r => r + 1) }}>{ar ? 'إعادة المحاولة' : 'Retry'}</button><button type="button" className="underline" onClick={() => void logout()}>{ar ? 'الدخول بحساب آخر' : 'Use another account'}</button><button type="button" className="underline" onClick={async () => { const res = await fetch('/api/portal/quotation-invitations/claim', { method: 'DELETE' }); if (res.ok) setHidden(true) }}>{ar ? 'تجاهل الرابط' : 'Dismiss invitation'}</button></div></aside>
}
