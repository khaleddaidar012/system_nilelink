"use client"

import {useEffect, useRef, useState, type FormEvent} from "react"
import {useTranslations} from "next-intl"
import {Link} from "@/navigation"
import {quickQuoteSchema, type QuickQuoteData} from "@/types/quick-quote"
import {BrandButton, BrandContainer, BrandHeading, BrandInput, BrandNotice, BrandScope, BrandSection} from "@/components/public-brand"
import {COUNTRY_DIAL_OPTIONS, combineDialAndPhone, detectDefaultDialCode} from "@/lib/phone/country-codes"
import styles from "./public-quick-quote.module.css"

const EXTERNAL_SERVICE_OPTIONS = [
  { id: "sea_freight", ar: "شحن بحري", en: "Sea Freight" },
  { id: "air_freight", ar: "شحن جوي", en: "Air Freight" },
  { id: "land_freight", ar: "شحن بري", en: "Land Freight" },
  { id: "customs_clearance", ar: "تخليص جمركي", en: "Customs Clearance" },
  { id: "inland_transportation", ar: "نقل داخلي", en: "Inland Transportation" },
  { id: "warehousing", ar: "تخزين", en: "Warehousing" },
] as const

export function PublicQuickQuote({locale}: {locale: "ar" | "en"}) {
  const t = useTranslations("publicQuickQuote")
  const ar = locale === "ar"
  const initial = (): QuickQuoteData => ({from: ar ? "دمياط" : "Damietta", to: "", shipmentType: "", phone: ""})
  const [values, setValues] = useState<QuickQuoteData>(initial)
  const [selectedServices, setSelectedServices] = useState<string[]>([])
  const [dialCode, setDialCode] = useState<string>("+20")
  const [errors, setErrors] = useState<Partial<Record<keyof QuickQuoteData, string>>>({})
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<"success" | "error" | null>(null)
  const pending = useRef(false), requestKey = useRef<string | null>(null), noticeRef = useRef<HTMLDivElement>(null)
  useEffect(() => { setDialCode(detectDefaultDialCode()) }, [])
  useEffect(() => { if (notice) noticeRef.current?.focus() }, [notice])

  const toggleService = (label: string) => {
    setSelectedServices((prev) => {
      const next = prev.includes(label) ? prev.filter((x) => x !== label) : [...prev, label]
      setValues((v) => ({ ...v, shipmentType: next.join(" + ") }))
      setErrors((e) => ({ ...e, shipmentType: undefined }))
      setNotice(null)
      requestKey.current = null
      return next
    })
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending.current) return
    setNotice(null)
    const combinedShipment =
      selectedServices.length > 0 && values.shipmentType.trim() && !selectedServices.every((s) => values.shipmentType.includes(s))
        ? `${selectedServices.join(" + ")} — ${values.shipmentType.trim()}`
        : values.shipmentType.trim() || selectedServices.join(" + ")
    const payloadToValidate: QuickQuoteData = {
      ...values,
      shipmentType: combinedShipment,
      phone: combineDialAndPhone(dialCode, values.phone),
    }
    const parsed = quickQuoteSchema.safeParse(payloadToValidate)
    if (!parsed.success) {
      const fields: typeof errors = {}
      for (const issue of parsed.error.issues) fields[issue.path[0] as keyof QuickQuoteData] = t("invalid")
      setErrors(fields)
      const form = event.currentTarget
      requestAnimationFrame(() => form.querySelector<HTMLInputElement>('[aria-invalid="true"]')?.focus())
      return
    }
    pending.current = true
    setBusy(true)
    setErrors({})
    try {
      requestKey.current ||= crypto.randomUUID()
      const response = await fetch("/api/quick-quote", {method: "POST", headers: {"Content-Type": "application/json", "Idempotency-Key": requestKey.current}, body: JSON.stringify(parsed.data), signal: AbortSignal.timeout(35000)})
      const result = await response.json()
      if (!response.ok || result.success !== true) throw new Error("Request not accepted")
      setValues(initial())
      setSelectedServices([])
      requestKey.current = null
      setNotice("success")
    } catch {
      setNotice("error")
    } finally {
      pending.current = false
      setBusy(false)
    }
  }

  return <BrandScope locale={locale}>
    <BrandSection id="quick-quote" tone="oxidation" className={styles.section} aria-labelledby="quick-quote-title">
      <BrandContainer className={styles.layout}>
        <div className={styles.copy}>
          <BrandHeading id="quick-quote-title">{t("title")}</BrandHeading>
          <p className={styles.description}>{t("description")}</p>
        </div>
        <form onSubmit={submit} noValidate className={styles.form} aria-label={t("title")} aria-busy={busy}>
          <div className={styles.fields}>
            {(["from", "to"] as const).map(key => <div key={key}>
              <BrandInput id={`quick-${key}`} name={key} label={t(key)} required maxLength={200}
                type="text" autoComplete="off"
                placeholder={key === "to" ? t("destinationExample") : undefined}
                disabled={busy} value={values[key]} error={errors[key]} onChange={event => {setValues({...values, [key]: event.target.value}); setErrors({...errors, [key]: undefined}); setNotice(null); requestKey.current = null}}/>
            </div>)}

            <div className="sm:col-span-2">
              <span className="mb-1.5 block text-xs font-bold">
                {ar ? "اختر الخدمات المطلوبة (يمكنك اختيار أكثر من خدمة):" : "Select Services (Multiple Allowed):"}
              </span>
              <div className="mb-2 flex flex-wrap gap-1.5">
                {EXTERNAL_SERVICE_OPTIONS.map((svc) => {
                  const lbl = ar ? svc.ar : svc.en
                  const active = selectedServices.includes(lbl)
                  return (
                    <button
                      key={svc.id}
                      type="button"
                      disabled={busy}
                      onClick={() => toggleService(lbl)}
                      className={`rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors ${
                        active
                          ? "border-[#D96B38] bg-[#D96B38] text-white"
                          : "border-white/25 bg-white/10 text-current hover:border-[#D96B38]"
                      }`}
                    >
                      {active ? "✓ " : "+ "}{lbl}
                    </button>
                  )
                })}
              </div>
              <BrandInput id="quick-shipmentType" name="shipmentType" label={t("shipmentType")} required maxLength={250}
                type="text" autoComplete="off"
                placeholder={ar ? "مثال: FCL 40' HC / تخليص جمركي + نقل داخلي" : "e.g. FCL 40' HC / Sea Freight + Customs Clearance"}
                disabled={busy} value={values.shipmentType} error={errors.shipmentType} onChange={event => {setValues({...values, shipmentType: event.target.value}); setErrors({...errors, shipmentType: undefined}); setNotice(null); requestKey.current = null}}/>
            </div>

            <div className={styles.phone}>
              <label htmlFor="quick-dial" className="mb-1 block text-xs font-bold">
                {ar ? "واتساب / الهاتف (مع رمز الدولة)" : "WhatsApp / Phone (With Country Code)"}
              </label>
              <div className="flex gap-2" dir="ltr">
                <select
                  id="quick-dial"
                  aria-label={ar ? "رمز الدولة" : "Country dial code"}
                  value={dialCode}
                  disabled={busy}
                  onChange={(e) => setDialCode(e.target.value)}
                  className="w-28 shrink-0 rounded-lg border border-black/15 bg-white px-2 py-2 text-xs font-bold text-slate-900"
                >
                  {COUNTRY_DIAL_OPTIONS.map((c) => (
                    <option key={c.code} value={c.dial}>
                      {c.code} {c.dial}
                    </option>
                  ))}
                </select>
                <div className="min-w-0 flex-1">
                  <BrandInput id="quick-phone" name="phone" label="" required maxLength={24}
                    type="tel" dir="ltr" autoComplete="tel-national"
                    placeholder="100 001 8549"
                    disabled={busy} value={values.phone} error={errors.phone} onChange={event => {setValues({...values, phone: event.target.value}); setErrors({...errors, phone: undefined}); setNotice(null); requestKey.current = null}}/>
                </div>
              </div>
            </div>
          </div>
          <p className={styles.hint}>{t("followUp")}</p>
          <BrandButton type="submit" variant="steel" disabled={busy} className={styles.submit}>{busy ? t("sending") : t("submit")}</BrandButton>
          {notice && <div ref={noticeRef} tabIndex={-1}><BrandNotice kind={notice}>{t(notice)}</BrandNotice></div>}
          <Link href="/request-quote" className={styles.fullForm}>{t("fullForm")}</Link>
        </form>
      </BrandContainer>
    </BrandSection>
  </BrandScope>
}
