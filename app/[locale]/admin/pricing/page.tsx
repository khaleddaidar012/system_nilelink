"use client"

import { useCallback, useEffect, useState, type FormEvent } from "react"
import { useLocale } from "next-intl"
import { AdminHeader } from "@/components/admin/AdminHeader"
import { useAdminNavPermissions } from "@/components/admin/AdminExperienceContext"
import { serviceLabels } from "@/lib/requests/progress"

type PriceType = "fixed" | "route_based" | "manual"
interface PricingRule {
  _id: string
  serviceKey: string
  pricingType: PriceType
  defaultPrice: number
  currency: string
  routeInfo?: { origin?: string; destination?: string }
  notes?: string
  isActive: boolean
}
const emptyRule: PricingRule = { _id: "", serviceKey: "", pricingType: "fixed", defaultPrice: 0, currency: "EGP", isActive: true }

export default function AdminPricingPage() {
  const ar = useLocale() === "ar"
  const locale = ar ? "ar-EG" : "en-GB"
  const text = (arabic: string, english: string) => ar ? arabic : english
  const { readOnly } = useAdminNavPermissions()
  const [rules, setRules] = useState<PricingRule[]>([])
  const [draft, setDraft] = useState<PricingRule | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [loadError, setLoadError] = useState(false)
  const [error, setError] = useState(false)
  const [saved, setSaved] = useState(false)

  const refresh = useCallback(async (signal?: AbortSignal) => {
    setLoading(true)
    setLoadError(false)
    try {
      const response = await fetch("/api/admin/pricing-rules", { signal, cache: "no-store" })
      const result = await response.json()
      if (!response.ok || !Array.isArray(result.data)) throw Error("Pricing rules unavailable")
      if (!signal?.aborted) setRules(result.data)
    } catch {
      if (!signal?.aborted) setLoadError(true)
    } finally {
      if (!signal?.aborted) setLoading(false)
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    void refresh(controller.signal)
    return () => controller.abort()
  }, [refresh])

  function edit(rule: PricingRule) {
    setSaved(false)
    setError(false)
    setDraft(rule)
  }

  async function mutate(id: string, method: "POST" | "PUT" | "DELETE", payload?: Omit<PricingRule, "_id">) {
    if (busy || readOnly) return
    setBusy(true)
    setError(false)
    setSaved(false)
    try {
      const response = await fetch("/api/admin/pricing-rules" + (id ? "/" + encodeURIComponent(id) : ""), {
        method,
        ...(payload && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) }),
      })
      const result = await response.json()
      if (!response.ok || !result.success) throw Error("Pricing rule update failed")
      setDraft(null)
      setSaved(true)
      await refresh()
    } catch {
      setError(true)
    } finally {
      setBusy(false)
    }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!draft) return
    const { _id, ...payload } = draft
    void mutate(_id, _id ? "PUT" : "POST", { ...payload, currency: payload.currency.trim().toUpperCase() })
  }

  const types = { fixed: text("ثابت", "Fixed"), route_based: text("حسب المسار", "Route based"), manual: text("يدوي", "Manual") }
  const label = (key: string) => serviceLabels[key]?.[ar ? 0 : 1] ?? key
  const services = [...new Set([...Object.keys(serviceLabels), ...rules.map(rule => rule.serviceKey)])]
  const fieldClass = "nl-control mt-1 block w-full px-3 text-sm"

  return <>
    <AdminHeader title={text("قواعد التسعير", "Pricing rules")} />
    <div className="mx-auto w-full max-w-[var(--nl-grid-content-max)] space-y-4 p-4 sm:p-8">
      <div className="flex flex-wrap gap-2">
        {!readOnly && <button type="button" className="nl-action px-4 font-semibold" onClick={() => edit(emptyRule)} disabled={busy}>{text("إضافة قاعدة", "Add rule")}</button>}
        <button type="button" className="nl-control px-4" onClick={() => void refresh()} disabled={loading || busy}>{text("تحديث", "Refresh")}</button>
      </div>
      {error && <p className="nl-alert p-3 text-sm" role="alert">{text("تعذر حفظ التغيير. راجع البيانات أو الصلاحيات.", "Could not save the change. Check the values or permissions.")}</p>}
      {saved && <p className="nl-alert p-3 text-sm" role="status">{text("تم حفظ التغيير.", "Change saved.")}</p>}
      {draft && !readOnly && <form onSubmit={save} className="nl-card space-y-4 p-4">
        <h2 className="font-bold">{draft._id ? text("تعديل القاعدة", "Edit rule") : text("قاعدة جديدة", "New rule")}</h2>
        <fieldset disabled={busy} className="grid min-w-0 gap-3 sm:grid-cols-2">
          <label>{text("الخدمة", "Service")}<select required className={fieldClass} value={draft.serviceKey} onChange={event => setDraft({ ...draft, serviceKey: event.target.value })}><option value="">{text("اختر خدمة", "Choose a service")}</option>{services.map(key => <option key={key} value={key}>{label(key)}</option>)}</select></label>
          <label>{text("نوع التسعير", "Pricing type")}<select className={fieldClass} value={draft.pricingType} onChange={event => setDraft({ ...draft, pricingType: event.target.value as PriceType })}>{Object.entries(types).map(([key, value]) => <option key={key} value={key}>{value}</option>)}</select></label>
          <label>{text("السعر الافتراضي", "Default price")}<input type="number" min="0" step="any" required className={fieldClass} value={draft.defaultPrice} onChange={event => setDraft({ ...draft, defaultPrice: Number(event.target.value) })} /></label>
          <label>{text("العملة", "Currency")}<input required pattern="[A-Za-z]{3}" maxLength={3} dir="ltr" className={fieldClass} value={draft.currency} onChange={event => setDraft({ ...draft, currency: event.target.value })} /></label>
          {draft.pricingType === "route_based" && <>
            <label>{text("المنشأ", "Origin")}<input className={fieldClass} value={draft.routeInfo?.origin ?? ""} onChange={event => setDraft({ ...draft, routeInfo: { ...draft.routeInfo, origin: event.target.value } })} /></label>
            <label>{text("الوجهة", "Destination")}<input className={fieldClass} value={draft.routeInfo?.destination ?? ""} onChange={event => setDraft({ ...draft, routeInfo: { ...draft.routeInfo, destination: event.target.value } })} /></label>
          </>}
          <label className="sm:col-span-2">{text("ملاحظات", "Notes")}<textarea className={fieldClass} rows={2} value={draft.notes ?? ""} onChange={event => setDraft({ ...draft, notes: event.target.value })} /></label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={draft.isActive} onChange={event => setDraft({ ...draft, isActive: event.target.checked })} />{text("قاعدة نشطة", "Active rule")}</label>
        </fieldset>
        <div className="flex flex-wrap gap-2">
          <button className="nl-action px-4 font-semibold" disabled={busy}>{busy ? text("جاري الحفظ", "Saving") : text("حفظ", "Save")}</button>
          <button className="nl-control px-4" type="button" disabled={busy} onClick={() => setDraft(null)}>{text("إلغاء", "Cancel")}</button>
        </div>
      </form>}
      <section className="nl-table-panel min-w-0 overflow-hidden">
        {loading || loadError || rules.length === 0 ? (
          <p role={loadError ? "alert" : "status"} className="p-6 text-sm">{loading ? text("جاري تحميل القواعد", "Loading rules") : loadError ? text("تعذر تحميل القواعد. حاول التحديث.", "Could not load rules. Try refreshing.") : text("لا توجد قواعد تسعير.", "No pricing rules found.")}</p>
        ) : (
          <div role="region" tabIndex={0} aria-label={text("قواعد التسعير", "Pricing rules")} className="overflow-x-auto">
            <table className="w-full min-w-[34rem] text-start text-sm">
              <thead className="nl-table-head"><tr>{[text("الخدمة", "Service"), text("النوع", "Type"), text("السعر", "Price"), text("الحالة", "Status"), ...(!readOnly ? [text("الإجراءات", "Actions")] : [])].map(heading => <th key={heading} scope="col" className="p-3 text-start">{heading}</th>)}</tr></thead>
              <tbody className="divide-y divide-[var(--nl-border)]">{rules.map(rule => <tr key={rule._id}>
                <td className="p-3 font-semibold">{label(rule.serviceKey)}</td>
                <td className="p-3">{types[rule.pricingType] ?? rule.pricingType}</td>
                <td className="p-3"><bdi>{rule.pricingType === "manual" ? "—" : rule.defaultPrice.toLocaleString(locale) + " " + rule.currency}</bdi></td>
                <td className="p-3">{rule.isActive ? text("نشطة", "Active") : text("غير نشطة", "Inactive")}</td>
                {!readOnly && <td className="p-3"><div className="flex flex-wrap gap-2">
                  <button type="button" className="nl-control px-3" disabled={busy} onClick={() => edit(rule)}>{text("تعديل", "Edit")}</button>
                  <button type="button" className="nl-control px-3 text-rose-700" disabled={busy} onClick={() => { if (window.confirm(text("حذف قاعدة التسعير؟", "Delete this pricing rule?"))) void mutate(rule._id, "DELETE") }}>{text("حذف", "Delete")}</button>
                </div></td>}
              </tr>)}</tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  </>
}
