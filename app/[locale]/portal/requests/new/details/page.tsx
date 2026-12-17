"use client"

import {ContainerCountPicker} from "@/components/portal/requests/ContainerCountPicker"
import React, { useState } from "react"
import { useSearchParams } from "next/navigation"
import { Link, useRouter } from "@/navigation"
import { useLocale, useTranslations } from "next-intl"
import { CONTAINER_TYPES, CONTAINER_SIZES } from "@/lib/container-options"
import { PortalHeader } from "@/components/portal/PortalHeader"
import { toast } from "sonner"
import { Loader2, ArrowLeft, FileText, Send, UploadCloud } from "lucide-react"
import { portalRequestServiceQuery, selectedPortalRequestServices } from "@/lib/requests/portal-request-services"
import { serviceLabels } from "@/lib/requests/progress"
import { RequestWizardSteps } from "@/components/portal/requests/RequestWizardSteps"

export default function RequestDetailsPage() {
  const searchParams = useSearchParams()
  const router = useRouter()
  const t = useTranslations()
  const ar = useLocale() === "ar"

  const services = selectedPortalRequestServices(searchParams.getAll("services"))
  const serviceQuery = portalRequestServiceQuery(services)
  const [containerCount,setContainerCount]=useState<number|undefined>(undefined)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [shipmentInvoice, setShipmentInvoice] = useState<File | null>(null)
  const [invoiceNumber, setInvoiceNumber] = useState("")
  const [bookingFile, setBookingFile] = useState<File | null>(null)
  const [otherDocs, setOtherDocs] = useState<File[]>([])

  const [formData, setFormData] = useState({
    subject: "",
    description: "",
    operationType: "",
    containerType: "",
    origin: "",
    destination: "",
    weight: "",
    containerSize: "",
  })

  // Dynamic details per service. Keyed by service ID.
  const [serviceDetails, setServiceDetails] = useState<Record<string, any>>({})

  if (services.length === 0) {
    return (
      <div className="flex flex-col">
        <PortalHeader title={t("portal.requests.details.title")} />
        <div className="p-4 sm:p-8">
          <Link className="nl-action inline-flex items-center px-4 py-2 font-semibold" href="/portal/requests/new">
            {t("portal.requests.new.title")}
          </Link>
        </div>
      </div>
    )
  }

  const handleGlobalChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    setFormData({ ...formData, [e.target.name]: e.target.value })
  }

  const handleServiceChange = (serviceId: string, field: string, value: string) => {
    setServiceDetails((prev) => ({
      ...prev,
      [serviceId]: {
        ...(prev[serviceId] || {}),
        [field]: value,
      },
    }))
  }

  const hasContainers=services.includes("sea_freight")||!!formData.containerType

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (loading) return
    setError("")
    if (hasContainers && !containerCount) {
      setError(t.has("portal.requests.details.select_container_count") ? t("portal.requests.details.select_container_count") : "Choose a valid container count")
      return
    }
    setLoading(true)

    try {
      const payload = {
        ...formData,
        ...(hasContainers?{containerCount}:{}),
        services: services.map((s) => ({
          serviceKey: s,
          details: { ...serviceDetails[s], origin: formData.origin, destination: formData.destination, weight: formData.weight, containerType: formData.containerType, containerSize: formData.containerSize,...(hasContainers?{containerCount}:{}) },
        })),
      }

      const res = await fetch("/api/portal/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })

      const data = await res.json()
      if (res.ok && data.success) {
        const docsToUpload: Array<{ file: File; title: string }> = []
        if (shipmentInvoice) {
          const invTitle = invoiceNumber.trim()
            ? `${t("portal.requests.details.shipment_invoice")} #${invoiceNumber.trim()}`
            : t("portal.requests.details.shipment_invoice")
          docsToUpload.push({ file: shipmentInvoice, title: invTitle })
        }
        if (bookingFile) {
          docsToUpload.push({ file: bookingFile, title: ar ? "ملف Booking (PDF)" : "Booking Confirmation (PDF)" })
        }
        for (const extra of otherDocs) {
          docsToUpload.push({ file: extra, title: extra.name })
        }
        if (docsToUpload.length > 0) {
          try {
            const upload = new FormData()
            for (const item of docsToUpload) {
              upload.append("files", item.file)
              upload.append("categories", "other")
              upload.append("titles", item.title)
            }
            upload.append("entityId", data.request._id)
            const uploadRes = await fetch("/api/portal/documents/upload", { method: "POST", body: upload })
            const uploadData = await uploadRes.json()
            if (!uploadRes.ok || !uploadData.success) throw new Error("Documents upload failed")
            toast.success(ar ? "تم إرسال الطلب ورفع المستندات بنجاح." : "Request submitted and documents uploaded.")
          } catch {
            toast.error(t("portal.requests.details.invoice_upload_failed"))
          }
        } else {
          toast.success(t("portal.requests.details.success"))
        }
        // Go to document upload or dashboard
        router.push(`/portal/requests/${data.request._id}`)
      } else {
        setError(data.error || (ar ? "تعذّر إرسال الطلب." : "Failed to submit request"))
      }
    } catch (err) {
      setError(ar ? "تعذّر الاتصال. حاول مرة أخرى." : "Connection failed. Try again.")
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex flex-col pb-20">
      <PortalHeader
        title={t("portal.requests.details.title") || "Request Details"}
        subtitle={t("portal.requests.details.subtitle") || "Provide the necessary details for your selected services."}
      />

      <form onSubmit={handleSubmit} className="nl-request-form mx-auto w-full min-w-0 max-w-[var(--nl-grid-content-max)] space-y-4 p-4 sm:p-8">
        <RequestWizardSteps current="details" />
        <div className="min-w-0 space-y-4">
          {/* Global Details */}
          <div className="nl-card p-5 sm:p-6">
            <h2 className="mb-4 flex items-center gap-2 text-base font-bold text-[var(--nl-text)]">
              <FileText className="h-4 w-4 text-[var(--nl-accent)]" />
              {t("portal.requests.details.general_info") || "General Information"}
            </h2>
            <div className="space-y-4">
              <div>
                <label htmlFor="request-subject" className="block text-xs font-semibold mb-1.5 text-[var(--nl-text-muted)]">{t("portal.requests.details.subject") || "Subject *"}</label>
                <input
                  required
                  id="request-subject"
                  name="subject"
                  value={formData.subject}
                  onChange={handleGlobalChange}
                  className="w-full min-w-0 px-3 py-2.5 text-sm"
                  placeholder={t("portal.requests.details.subject_placeholder") || "Brief title for your request"}
                />
              </div>
              <div>
                <label htmlFor="request-description" className="block text-xs font-semibold mb-1.5 text-[var(--nl-text-muted)]">{t("portal.requests.details.description") || "Description *"}</label>
                <textarea
                  required
                  id="request-description"
                  name="description"
                  value={formData.description}
                  onChange={handleGlobalChange}
                  rows={4}
                  className="w-full px-3 py-2.5 text-sm"
                  placeholder={t("portal.requests.details.description_placeholder") || "Detailed description of your overall requirements..."}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="request-origin" className="block text-xs font-semibold mb-1.5 text-[var(--nl-text-muted)]">{t("portal.requests.details.origin") || "Origin / Pickup"}</label>
                  <input
                    id="request-origin"
                    name="origin"
                    value={formData.origin}
                    onChange={handleGlobalChange}
                    className="w-full px-3 py-2.5 text-sm"
                    placeholder={t("portal.requests.details.origin_placeholder") || "E.g., Shanghai Port, CN"}
                  />
                </div>
                <div>
                  <label htmlFor="request-destination" className="block text-xs font-semibold mb-1.5 text-[var(--nl-text-muted)]">{t("portal.requests.details.destination") || "Destination / Delivery"}</label>
                  <input
                    id="request-destination"
                    name="destination"
                    value={formData.destination}
                    onChange={handleGlobalChange}
                    className="w-full px-3 py-2.5 text-sm"
                    placeholder={t("portal.requests.details.destination_placeholder") || "E.g., Alexandria, EG"}
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="request-operationType" className="block text-xs font-semibold mb-1.5 text-[var(--nl-text-muted)]">{t("portal.requests.details.operation_type") || "Operation Type"}</label>
                  <select
                    id="request-operationType"
                    name="operationType"
                    required
                    value={formData.operationType}
                    onChange={handleGlobalChange}
                    className="w-full px-3 py-2.5 text-sm"
                  >
                    <option value="" disabled>{t("portal.requests.details.options.choose_operation")}</option>
                    <option value="import">{t("portal.requests.details.options.import") || "Import"}</option>
                    <option value="export">{t("portal.requests.details.options.export") || "Export"}</option>
                    <option value="transit">{t("portal.requests.details.options.transit") || "Transit"}</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="request-containerType" className="block text-xs font-semibold mb-1.5 text-[var(--nl-text-muted)]">{t("portal.requests.details.container_type")}</label>
                  <select
                    id="request-containerType"
                    name="containerType"
                    value={formData.containerType}
                    onChange={handleGlobalChange}
                    className="w-full px-3 py-2.5 text-sm"
                  >
                    <option value="">{t("portal.requests.details.select_container_type")}</option>
                    {CONTAINER_TYPES.map(type => <option key={type} value={type}>{t(`portal.requests.details.container_types.${type}`)}</option>)}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="request-weight" className="block text-xs font-semibold mb-1.5 text-[var(--nl-text-muted)]">{t("portal.requests.details.weight") || "Weight (kg)"}</label>
                  <input
                    type="number"
                    id="request-weight"
                    name="weight"
                    value={formData.weight}
                    onChange={handleGlobalChange}
                    className="w-full px-3 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="request-containerSize" className="block text-xs font-semibold mb-1.5 text-[var(--nl-text-muted)]">{t("portal.requests.details.container_size")}</label>
                  <select
                    id="request-containerSize"
                    name="containerSize"
                    value={formData.containerSize}
                    onChange={handleGlobalChange}
                    className="w-full px-3 py-2.5 text-sm"
                  >
                    <option value="">{t("portal.requests.details.select_container_size")}</option>
                    {CONTAINER_SIZES.map(size => <option key={size} value={size}>{t(`portal.requests.details.container_sizes.${size}`)}</option>)}
                  </select>
                </div>
              </div>
              {hasContainers && <div className="pt-1"><ContainerCountPicker value={containerCount} onChange={setContainerCount} /></div>}
            </div>
          </div>

          {/* Dynamic Details per selected service */}
          {services.map((serviceId) => (
            serviceId === "general_inquiry" ? null : (
            <div key={serviceId} className="nl-card p-5 sm:p-6">
              <h2 className="text-base font-bold mb-3 capitalize text-[var(--nl-text)]">
                {t(`portal.requests.new.${serviceId}`) || serviceId.replace("_", " ")} {t("common.details") || "Details"}
              </h2>
              <div className="grid grid-cols-1 gap-4">
                <div>
                  <label className="block text-xs font-semibold mb-1.5 text-[var(--nl-text-muted)]">{t("portal.requests.details.notes") || "Additional Notes"}</label>
                  <textarea
                    value={serviceDetails[serviceId]?.notes || ""}
                    onChange={(e) => handleServiceChange(serviceId, "notes", e.target.value)}
                    rows={2}
                    className="w-full px-3 py-2.5 text-sm"
                    placeholder={t("portal.requests.details.notes_placeholder") || "Specific requirements for this service..."}
                  />
                </div>
              </div>
            </div>
            )
          ))}

          <div className="nl-card space-y-5 p-5 sm:p-6">
            <div>
              <h2 className="text-base font-bold mb-1 text-[var(--nl-text)]">
                {ar ? "مستندات الشحنة (اختياري): الفاتورة، Booking، ومستندات أخرى" : "Shipment Documents (Optional): Invoice, Booking & Others"}
              </h2>
              <p id="invoice-help" className="text-xs text-[var(--nl-text-muted)]">
                {ar ? "يمكنك رفع الفاتورة (مع رقمها اختياريًا) وملف الـ Booking وأي مستندات أخرى الآن أو لاحقًا." : "Upload commercial invoice (optional invoice #), booking PDF, and any other supporting files now or later."}
              </p>
            </div>

            {/* 1. Invoice + Optional Invoice Number */}
            <div className="grid gap-3 sm:grid-cols-2 items-end">
              <div>
                <label htmlFor="request-invoice-number" className="block text-xs font-semibold mb-1.5 text-[var(--nl-text-muted)]">
                  {ar ? "رقم الفاتورة (اختياري)" : "Invoice Number (Optional)"}
                </label>
                <input
                  id="request-invoice-number"
                  type="text"
                  maxLength={80}
                  dir="ltr"
                  value={invoiceNumber}
                  onChange={(e) => setInvoiceNumber(e.target.value)}
                  placeholder="INV-2026-..."
                  disabled={loading}
                  className="w-full px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="nl-action inline-flex cursor-pointer items-center gap-2 px-4 py-2.5 text-xs font-semibold">
                  <UploadCloud className="h-4 w-4" />
                  <span>{t("portal.requests.details.upload_invoice")}</span>
                  <input type="file" className="sr-only" accept="application/pdf,image/jpeg,image/png,image/webp" disabled={loading} aria-describedby="invoice-help" onChange={(e) => {
                    const file = e.target.files?.[0]
                    e.target.value = ""
                    if (!file) return
                    if (!["application/pdf", "image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size === 0 || file.size > 10 * 1024 * 1024) {
                      toast.error(t("portal.requests.details.invoice_invalid"))
                      return
                    }
                    setShipmentInvoice(file)
                  }} />
                </label>
              </div>
            </div>
            {shipmentInvoice && <div className="flex flex-wrap items-center gap-3 text-xs" aria-live="polite">
              <FileText className="h-4 w-4 text-primary-600" />
              <bdi className="min-w-0 break-all font-semibold">{shipmentInvoice.name}</bdi>
              <button type="button" disabled={loading} onClick={() => setShipmentInvoice(null)} className="text-rose-600 font-bold">{t("portal.requests.details.remove_invoice")}</button>
            </div>}

            {/* 2. Booking PDF */}
            <div className="border-t border-slate-200/70 pt-4 dark:border-slate-800">
              <label className="nl-control inline-flex cursor-pointer items-center gap-2 px-4 py-2.5 text-xs font-semibold">
                <UploadCloud className="h-4 w-4" />
                <span>{ar ? "رفع ملف Booking (PDF)" : "Upload Booking (PDF)"}</span>
                <input type="file" className="sr-only" accept="application/pdf" disabled={loading} onChange={(e) => {
                  const file = e.target.files?.[0]
                  e.target.value = ""
                  if (!file) return
                  if (file.type !== "application/pdf" || file.size === 0 || file.size > 10 * 1024 * 1024) {
                    toast.error(ar ? "يرجى اختيار ملف PDF صالح للـ Booking (حد أقصى 10MB)." : "Please select a valid PDF for Booking (max 10MB).")
                    return
                  }
                  setBookingFile(file)
                }} />
              </label>
              {bookingFile && <div className="mt-2 flex flex-wrap items-center gap-3 text-xs">
                <FileText className="h-4 w-4 text-sky-600" />
                <bdi className="min-w-0 break-all font-semibold">{bookingFile.name}</bdi>
                <button type="button" disabled={loading} onClick={() => setBookingFile(null)} className="text-rose-600 font-bold">{ar ? "حذف" : "Remove"}</button>
              </div>}
            </div>

            {/* 3. Other Documents */}
            <div className="border-t border-slate-200/70 pt-4 dark:border-slate-800">
              <label className="nl-control inline-flex cursor-pointer items-center gap-2 px-4 py-2.5 text-xs font-semibold">
                <UploadCloud className="h-4 w-4" />
                <span>{ar ? "إضافة مستندات أخرى (Packing List, B/L...)" : "Attach Other Documents (Packing List, B/L...)"}</span>
                <input type="file" multiple className="sr-only" accept="application/pdf,image/jpeg,image/png,image/webp" disabled={loading} onChange={(e) => {
                  const list = Array.from(e.target.files || [])
                  e.target.value = ""
                  const valid = list.filter((f) => ["application/pdf", "image/jpeg", "image/png", "image/webp"].includes(f.type) && f.size > 0 && f.size <= 10 * 1024 * 1024)
                  if (valid.length !== list.length) toast.error(ar ? "تم تجاهل بعض الملفات غير المدعومة أو الأكبر من 10MB." : "Some unsupported or >10MB files were skipped.")
                  if (valid.length) setOtherDocs((prev) => [...prev, ...valid].slice(0, 8))
                }} />
              </label>
              {otherDocs.length > 0 && (
                <ul className="mt-2 space-y-1.5 text-xs">
                  {otherDocs.map((f, idx) => (
                    <li key={`${f.name}-${idx}`} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-1.5 dark:border-slate-700">
                      <bdi className="truncate font-semibold">{f.name}</bdi>
                      <button type="button" disabled={loading} onClick={() => setOtherDocs((prev) => prev.filter((_, i) => i !== idx))} className="text-rose-600 font-bold">{ar ? "حذف" : "Remove"}</button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <section className="nl-card space-y-4 p-5 sm:p-6">
            <div>
              <h2 className="text-xs font-semibold text-[var(--nl-text-muted)]">{ar ? "الخدمات المختارة" : "Selected services"}</h2>
              <ul className="mt-2 flex flex-wrap gap-2">
                {services.map(service => (
                  <li key={service} className="inline-flex items-center rounded-full border border-[var(--nl-accent)]/25 bg-[var(--nl-accent-soft)] px-3 py-1 text-xs font-semibold text-[var(--nl-accent)]">
                    {serviceLabels[service]?.[ar ? 0 : 1] ?? service}
                  </li>
                ))}
              </ul>
            </div>
            {error && <p role="alert" className="nl-alert p-3 text-sm text-rose-700 dark:text-rose-300">{error}</p>}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--nl-border)] pt-4">
              <Link
                href={`/portal/requests/new?${serviceQuery}`}
                className="nl-control inline-flex items-center gap-1.5 px-4 text-xs font-semibold hover:bg-[var(--nl-bg-surface)]"
              >
                <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
                <span>{t("portal.requests.details.back") || "Back"}</span>
              </Link>
              <button
                type="submit"
                disabled={loading}
                aria-busy={loading}
                className="nl-action inline-flex min-h-11 items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold"
              >
                {loading ? <Loader2 aria-hidden="true" className="h-4 w-4 motion-safe:animate-spin" /> : <Send aria-hidden="true" className="h-4 w-4" />}
                {loading ? (t("portal.requests.details.submitting") || "Submitting...") : (t("portal.requests.details.submit") || "Submit Request")}
              </button>
            </div>
          </section>
        </div>
      </form>
    </div>
  )
}
