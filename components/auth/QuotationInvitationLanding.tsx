'use client'
import { useEffect, useState } from 'react'
import { useLocale } from 'next-intl'
import { Link } from '@/navigation'

export function QuotationInvitationLanding({ token }: { token: string }) {
  const locale = useLocale(), ar = locale === 'ar'
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading'), [error, setError] = useState('')
  useEffect(() => {
    let cancelled = false
    async function run() {
      try {
        const res = await fetch('/api/quotation-invitations/resume', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }), cache: 'no-store' })
        const result = await res.json()
        if (!res.ok) throw Error(result.error || 'Invitation unavailable')
        if (cancelled) return
        // Remove the secret from browser history after storing the HttpOnly continuation cookie.
        window.history.replaceState(null, '', window.location.pathname)
        const me = await fetch('/api/auth/me', { cache: 'no-store' })
        const session = await me.json()
        if (session.authenticated && session.user?.emailVerified && ['customer', 'customer_admin'].includes(session.user.role)) {
          const claimed = await fetch('/api/portal/quotation-invitations/claim', { method: 'POST', cache: 'no-store' })
          const data = await claimed.json()
          if (!claimed.ok) throw Error(data.error || 'Unable to open quotation')
          if (!cancelled && /^\/portal\/quotes\/[a-f0-9]{24}$/.test(data.quotePath || '')) { window.location.assign(`/${locale}${data.quotePath}`); return }
        }
        if (!cancelled) setState('ready')
      } catch (e) { if (!cancelled) { setError(e instanceof Error ? e.message : 'Invitation unavailable'); setState('error') } }
    }
    void run()
    return () => { cancelled = true }
  }, [token, locale])
  return <section className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-6 shadow-xl sm:p-9 dark:border-slate-700 dark:bg-slate-900"><p className="text-xs font-bold tracking-widest text-primary-600">NILELINK LOGISTICS</p><h1 className="mt-3 text-2xl font-black text-slate-900 dark:text-white">{ar ? 'عرض السعر في انتظارك' : 'Your quotation is waiting'}</h1>{state === 'loading' ? <p role="status" className="mt-5">{ar ? 'جارٍ تجهيز رابطك الآمن…' : 'Preparing your secure link…'}</p> : state === 'error' ? <div role="alert" className="mt-5 space-y-3"><p>{error}</p><p className="text-sm text-slate-500">{ar ? 'استخدم البريد الذي استلم الدعوة. لو انتهى الرابط، اطلب رابطًا جديدًا من فريق نايل لينك لوجستكس.' : 'Use the email that received the invitation. Ask NileLink Logistics for a new link if it has expired.'}</p><Link href="/login" className="font-bold underline">{ar ? 'تسجيل الدخول' : 'Sign in'}</Link></div> : <><p className="mt-4 text-sm leading-7 text-slate-600 dark:text-slate-300">{ar ? 'سجّل حسابك وفعّل نفس البريد الذي وصلك عليه الرد. سيظهر عرض السعر تلقائيًا داخل حسابك، دون إعادة إدخال الطلب.' : 'Create your account and verify the email that received our reply. Your quotation will appear automatically in your account.'}</p><div className="mt-6 grid gap-3"><Link className="rounded-xl bg-primary-600 px-4 py-3 text-center font-bold text-white" href="/login?tab=register&callbackUrl=%2Fportal%2Fquotes">{ar ? 'إنشاء حساب واستلام العرض' : 'Create account & receive quotation'}</Link><Link className="rounded-xl border border-slate-200 px-4 py-3 text-center font-bold" href="/login?callbackUrl=%2Fportal%2Fquotes">{ar ? 'لدي حساب بالفعل' : 'I already have an account'}</Link><Link className="text-center text-sm underline" href="/portal/verification">{ar ? 'استكمال تفعيل البريد' : 'Continue email verification'}</Link></div><p className="mt-5 text-xs leading-6 text-slate-500">{ar ? 'الرابط وحده لا يتيح الاطلاع على الأسعار. توثيق البريد لا يغيّر حالة اعتماد الشركة.' : 'The link alone does not reveal prices. Email verification does not approve the company account.'}</p></>}</section>
}
