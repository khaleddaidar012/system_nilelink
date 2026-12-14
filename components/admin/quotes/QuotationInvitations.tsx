'use client'
import { useEffect, useState } from 'react'
import { useLocale } from 'next-intl'
import { services } from '@/lib/quotation-invitations/core'

const labels: Record<string, [string, string]> = { sea_freight: ['شحن بحري', 'Sea freight'], air_freight: ['شحن جوي', 'Air freight'], land_freight: ['شحن بري', 'Land freight'], customs_clearance: ['تخليص جمركي', 'Customs clearance'], warehousing: ['تخزين', 'Warehousing'], inland_transportation: ['نقل داخلي', 'Inland transportation'], general_inquiry: ['خدمة أخرى', 'Other service'] }
type Row = { serviceKey: typeof services[number]; description: string; price: string }
type Saved = { _id: string; companyName: string; email: string; subject: string; status: string; totalAmount: number; currency: string; validUntil: string; quoteId: string | null }
const field = 'w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 dark:border-slate-600 dark:bg-slate-900 dark:text-white'
const blankRow = (): Row => ({ serviceKey: 'general_inquiry', description: '', price: '' })

export function QuotationInvitations({ reply }: { reply?: { email: string; subject: string; companyName?: string; insert: (url: string) => void } } = {}) {
  const locale = useLocale(), ar = locale === 'ar', tr = (a: string, e: string) => ar ? a : e
  const [rows, setRows] = useState<Saved[]>([]), [open, setOpen] = useState(false), [busy, setBusy] = useState(false)
  const [error, setError] = useState(''), [listError, setListError] = useState(false), [loaded, setLoaded] = useState(false), [share, setShare] = useState(''), [copied, setCopied] = useState(false), [saved, setSaved] = useState(false)
  const [operationId, setOperationId] = useState('')
  const [items, setItems] = useState<Row[]>([blankRow()])
  const [form, setForm] = useState({ email: '', companyName: '', subject: '', notes: '', currency: 'EGP', validUntil: '', operationType: 'none', origin: '', destination: '' })
  async function load() {
    setListError(false)
    try {
      const res = await fetch('/api/admin/quotation-invitations', { cache: 'no-store' }), data = await res.json()
      if (!res.ok) throw Error()
      setRows(data.invitations); setLoaded(true)
    } catch { setListError(true) }
  }
  const replyMode = Boolean(reply)
  useEffect(() => { if (!replyMode) void load() }, [replyMode])
  const change = (name: keyof typeof form, value: string) => setForm(f => ({ ...f, [name]: value }))
  function start() {
    setOperationId(crypto.randomUUID()); setSaved(false); setError(''); setShare(''); setCopied(false)
    setItems([blankRow()]); setForm({ email: reply?.email || '', companyName: reply?.companyName || '', subject: reply?.subject.slice(0, 200) || '', notes: '', currency: 'EGP', validUntil: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10), operationType: 'none', origin: '', destination: '' }); setOpen(true)
  }
  function showLink(path: string) {
    const url = `${window.location.origin}/${locale}${path}`
    if (reply) { reply.insert(url); return }
    setShare(url); setCopied(false)
  }
  async function save(event: React.FormEvent) {
    event.preventDefault(); if (busy || saved) return
    setBusy(true); setError('')
    try {
      const res = await fetch('/api/admin/quotation-invitations', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...form, operationId, validUntil: new Date(form.validUntil + 'T23:59:59').toISOString(), items: items.map(i => ({ ...i, price: Number(i.price) })) }) })
      const data = await res.json()
      if (!res.ok) throw Error(data.error)
      setSaved(true)
      if (data.path) showLink(data.path)
      else setError(tr('العرض محفوظ بالفعل. استخدم «رابط بديل» من القائمة لاستعادته.', 'Offer already saved. Use “Replacement link” in the list to obtain a new link.'))
      if (!replyMode) await load()
    } catch (e) { setError(e instanceof Error ? e.message : tr('تعذّر الحفظ', 'Could not save')) }
    finally { setBusy(false) }
  }
  async function replaceLink(id: string) {
    setBusy(true); setError('')
    try {
      const res = await fetch(`/api/admin/quotation-invitations/${id}/link`, { method: 'POST' }), data = await res.json()
      if (!res.ok) throw Error(data.error)
      showLink(data.path)
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to create link') }
    finally { setBusy(false) }
  }
  async function copy() {
    try { await navigator.clipboard.writeText(share); setCopied(true) }
    catch { setError(tr('تعذّر النسخ التلقائي؛ حدّد الرابط وانسخه يدويًا.', 'Clipboard unavailable; select and copy the link manually.')) }
  }
  return <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 dark:border-slate-700 dark:bg-slate-900" aria-label={tr('دعوات عروض الأسعار', 'Quotation invitations')}>
    <div className="flex flex-wrap items-start justify-between gap-4"><div><h2 className="text-lg font-black">{tr('عروض أسعار لعملاء بدون حساب', 'Quotations for new customers')}</h2><p className="mt-1 max-w-2xl text-xs leading-6 text-slate-500">{tr('جهّز العرض وانسخ رابط التسجيل في رد الإيميل. يظهر العرض بعد توثيق نفس البريد، دون إنشاء حساب وهمي أو إرسال رسالة تلقائية.', 'Prepare the offer and paste its registration link into your email reply. It appears after the same email is verified. No placeholder account or automatic email is created.')}</p></div><button type="button" onClick={start} disabled={busy} className="rounded-xl bg-primary-600 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">{tr('عرض سعر لعميل جديد', 'Quote for a new customer')}</button></div>
    {error && <p role="alert" className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">{error}</p>}
    {share && <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-slate-900"><p className="mb-2 text-sm font-bold">{tr('الرابط جاهز لإضافته في رد الإيميل', 'Link ready for your email reply')}</p><label className="text-xs">{tr('رابط التسجيل واستلام العرض', 'Registration & quotation link')}<input className={`${field} mt-2`} dir="ltr" readOnly value={share} onFocus={e => e.currentTarget.select()} /></label><button type="button" className="mt-3 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-bold text-white" onClick={() => void copy()}>{copied ? tr('تم نسخ الرابط', 'Link copied') : tr('نسخ الرابط', 'Copy link')}</button></div>}
    {open && <form onSubmit={save} className="mt-5 space-y-4 rounded-2xl border border-slate-200 p-4 dark:border-slate-700"><fieldset disabled={busy || saved} className="space-y-4 disabled:opacity-70">
      <div className="grid gap-4 sm:grid-cols-2">{(['email', 'companyName', 'subject'] as const).map(name => <label key={name} className="space-y-2 text-sm font-semibold"><span>{name === 'email' ? tr('بريد المستلم', 'Recipient email') : name === 'companyName' ? tr('الشركة / العميل', 'Company / customer') : tr('عنوان العرض', 'Offer title')}</span><input required type={name === 'email' ? 'email' : 'text'} maxLength={name === 'email' ? 254 : 200} className={field} value={form[name]} onChange={e => change(name, e.target.value)} /></label>)}<label className="space-y-2 text-sm font-semibold"><span>{tr('ساري حتى', 'Valid until')}</span><input required type="date" className={field} value={form.validUntil} onChange={e => change('validUntil', e.target.value)} /></label><label className="space-y-2 text-sm font-semibold"><span>{tr('العملة', 'Currency')}</span><select className={field} value={form.currency} onChange={e => change('currency', e.target.value)}>{['EGP', 'USD', 'EUR'].map(c => <option key={c}>{c}</option>)}</select></label><label className="space-y-2 text-sm font-semibold"><span>{tr('نوع العملية', 'Operation')}</span><select className={field} value={form.operationType} onChange={e => change('operationType', e.target.value)}>{[['none', 'غير متعلق بالشحن', 'Not shipping'], ['import', 'استيراد', 'Import'], ['export', 'تصدير', 'Export'], ['transit', 'ترانزيت', 'Transit']].map(([value, a, e]) => <option key={value} value={value}>{tr(a, e)}</option>)}</select></label>{(['origin', 'destination'] as const).map(name => <label key={name} className="space-y-2 text-sm font-semibold"><span>{name === 'origin' ? tr('من — اختياري', 'Origin — optional') : tr('إلى — اختياري', 'Destination — optional')}</span><input className={field} maxLength={200} value={form[name]} onChange={e => change(name, e.target.value)} /></label>)}</div>
      <div className="space-y-3">{items.map((item, index) => <div key={index} className="grid gap-3 rounded-xl bg-slate-50 p-3 sm:grid-cols-[1fr_1.5fr_1fr_auto] dark:bg-slate-800"><label className="text-xs">{tr('الخدمة', 'Service')}<select className={`${field} mt-2`} value={item.serviceKey} onChange={e => setItems(all => all.map((i, n) => n === index ? { ...i, serviceKey: e.target.value as Row['serviceKey'] } : i))}>{services.map(s => <option key={s} value={s}>{labels[s][ar ? 0 : 1]}</option>)}</select></label><label className="text-xs">{tr('وصف البند', 'Description')}<input required maxLength={300} className={`${field} mt-2`} value={item.description} onChange={e => setItems(all => all.map((i, n) => n === index ? { ...i, description: e.target.value } : i))} /></label><label className="text-xs">{tr('السعر', 'Price')}<input required type="number" min="0.01" max="999999999" step="0.01" className={`${field} mt-2`} value={item.price} onChange={e => setItems(all => all.map((i, n) => n === index ? { ...i, price: e.target.value } : i))} /></label><button type="button" disabled={items.length === 1} className="self-end rounded-lg border p-2.5 text-xs disabled:opacity-30" aria-label={tr(`حذف البند ${index + 1}`, `Remove line ${index + 1}`)} onClick={() => setItems(all => all.filter((_, n) => n !== index))}>{tr('حذف', 'Remove')}</button></div>)}</div>
      <button type="button" disabled={items.length >= services.length} className="text-sm font-bold text-primary-600" onClick={() => setItems(all => [...all, blankRow()])}>{tr('إضافة خدمة', 'Add service')}</button><label className="block space-y-2 text-sm"><span>{tr('الشروط والملاحظات', 'Terms and notes')}</span><textarea rows={3} maxLength={3000} className={field} value={form.notes} onChange={e => change('notes', e.target.value)} /></label>
      <p className="text-sm font-bold">{tr('الإجمالي:', 'Total:')} <bdi>{(items.reduce((s, i) => s + Math.round(Number(i.price || 0) * 100), 0) / 100).toLocaleString(locale)} {form.currency}</bdi></p><p className="text-xs text-slate-500">{tr('مدة صلاحية العرض بحد أقصى 30 يومًا. الحساب النهائي يحسبه الخادم.', 'Offers are valid for up to 30 days. The server calculates the final total.')}</p>
    </fieldset><div className="flex gap-3"><button type="submit" disabled={busy || saved} className="rounded-xl bg-primary-600 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">{busy ? tr('جارٍ الحفظ…', 'Saving…') : saved ? tr('تم الحفظ', 'Saved') : tr('حفظ وتجهيز رابط التسجيل', 'Save & prepare registration link')}</button><button type="button" className="text-sm underline" onClick={() => setOpen(false)}>{tr('إغلاق النموذج', 'Close form')}</button></div></form>}
    {!replyMode && <div className="mt-5">{listError ? <button type="button" onClick={() => void load()} className="text-sm underline">{tr('تعذّر تحميل الدعوات — إعادة المحاولة', 'Invitations unavailable — retry')}</button> : !loaded ? <p role="status" className="text-xs text-slate-500">{tr('جارٍ التحميل…', 'Loading…')}</p> : rows.length ? <div className="overflow-x-auto"><table className="w-full min-w-[650px] text-start text-xs"><thead><tr>{[tr('المستلم', 'Recipient'), tr('العرض', 'Offer'), tr('الإجمالي', 'Total'), tr('الحالة', 'Status'), tr('الإجراء', 'Action')].map(h => <th key={h} className="p-3 text-start">{h}</th>)}</tr></thead><tbody>{rows.map(row => <tr key={row._id} className="border-t border-slate-100 dark:border-slate-700"><td className="p-3"><strong>{row.companyName}</strong><bdi className="mt-1 block">{row.email}</bdi></td><td className="p-3">{row.subject}<small className="mt-1 block text-slate-500">{tr('ساري حتى', 'Valid until')} {new Date(row.validUntil).toLocaleDateString(locale)}</small></td><td className="p-3"><bdi>{row.totalAmount.toLocaleString(locale)} {row.currency}</bdi></td><td className="p-3">{row.status === 'claimed' ? tr('مرتبط بحساب العميل', 'Linked to customer') : Date.parse(row.validUntil) <= Date.now() ? tr('منتهي', 'Expired') : tr('بانتظار التسجيل والتفعيل', 'Awaiting verified account')}</td><td className="p-3">{row.status === 'pending' && Date.parse(row.validUntil) > Date.now() && <><button disabled={busy} type="button" className="font-bold text-primary-600 underline" onClick={() => void replaceLink(row._id)}>{tr('إنشاء رابط بديل', 'Replacement link')}</button><small className="mt-1 block text-slate-500">{tr('يلغي الرابط السابق', 'Invalidates the previous link')}</small></>}</td></tr>)}</tbody></table></div> : <p className="text-xs text-slate-500">{tr('لا توجد دعوات عروض أسعار بعد.', 'No quotation invitations yet.')}</p>}</div>}
  </section>
}
