"use client"

import {ContainerCountPicker} from "@/components/portal/requests/ContainerCountPicker"
import React, { useState } from "react"
import { useSearchParams } from "next/navigation"
import { Link, useRouter } from "@/navigation"
import { useLocale, useTranslations } from "next-intl"
import { CONTAINER_TYPES, CONTAINER_SIZES } from "@/lib/container-options"
import { PortalHeader } from "@/components/portal/PortalHeader"
import { toast } from "sonner"
import { Loader2, ArrowLeft, FileText } from "lucide-react"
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
        if (shipmentInvoice) {
          try {
            const upload = new FormData()
            upload.append("files", shipmentInvoice)
            upload.append("categories", "other")
            upload.append("titles", t("portal.requests.details.shipment_invoice"))
            upload.append("entityId", data.request._id)
            const uploadRes = await fetch("/api/portal/documents/upload", { method: "POST", body: upload })
            const uploadData = await uploadRes.json()
            if (!uploadRes.ok || !uploadData.success) throw new Error("Invoice upload failed")
            toast.success(t("portal.requests.details.invoice_uploaded"))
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

      <form onSubmit={handleSubmit} className="nl-request-form mx-auto grid w-full min-w-0 max-w-[var(--nl-grid-content-max)] grid-cols-[minmax(0,1fr)] items-start gap-4 p-4 sm:p-8 xl:grid-cols-[minmax(0,2fr)_minmax(16rem,1fr)]">
        <div className="xl:col-span-2"><RequestWizardSteps current="details" /></div>
        <div className="min-w-0 space-y-4">
          {/* Global Details */}
          <div className="nl-card p-4 sm:p-6">
            <h2 className="text-xl font-bold mb-4 flex items-center gap-2">
              <FileText className="text-primary-600" />
              {t("portal.requests.details.general_info") || "General Information"}
            </h2>
            <div className="space-y-4">
              <div>
                <label htmlFor="request-subject" className="block text-sm font-medium mb-1">{t("portal.requests.details.subject") || "Subject *"}</label>
                <input
                  required
                  id="request-subject"
                    name="subject"
                  value={formData.subject}
                  onChange={handleGlobalChange}
                  className="w-full min-w-0 p-3 border rounded-lg dark:bg-app-subtle dark:border-app-border-strong focus:ring-2 focus:ring-primary-500"
                  placeholder={t("portal.requests.details.subject_placeholder") || "Brief title for your request"}
                />
              </div>
              <div>
                <label htmlFor="request-description" className="block text-sm font-medium mb-1">{t("portal.requests.details.description") || "Description *"}</label>
                <textarea
                  required
                  id="request-description"
                    name="description"
                  value={formData.description}
                  onChange={handleGlobalChange}
                  rows={4}
                  className="w-full p-3 border rounded-lg dark:bg-app-subtle dark:border-app-border-strong focus:ring-2 focus:ring-primary-500"
                  placeholder={t("portal.requests.details.description_placeholder") || "Detailed description of your overall requirements..."}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="request-origin" className="block text-sm font-medium mb-1">{t("portal.requests.details.origin") || "Origin / Pickup"}</label>
                  <input
                    id="request-origin"
                    name="origin"
                    value={formData.origin}
                    onChange={handleGlobalChange}
                    className="w-full p-3 border rounded-lg dark:bg-app-subtle dark:border-app-border-strong focus:ring-2 focus:ring-primary-500"
                    placeholder={t("portal.requests.details.origin_placeholder") || "E.g., Shanghai Port, CN"}
                  />
                </div>
                <div>
                  <label htmlFor="request-destination" className="block text-sm font-medium mb-1">{t("portal.requests.details.destination") || "Destination / Delivery"}</label>
                  <input
                    id="request-destination"
                    name="destination"
                    value={formData.destination}
                    onChange={handleGlobalChange}
                    className="w-full p-3 border rounded-lg dark:bg-app-subtle dark:border-app-border-strong focus:ring-2 focus:ring-primary-500"
                    placeholder={t("portal.requests.details.destination_placeholder") || "E.g., Alexandria, EG"}
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="request-operationType" className="block text-sm font-medium mb-1">{t("portal.requests.details.operation_type") || "Operation Type"}</label>
                  <select
                    id="request-operationType"
                    name="operationType"
                    required
                    value={formData.operationType}
                    onChange={handleGlobalChange}
                    className="w-full p-3 border rounded-lg dark:bg-app-subtle dark:border-app-border-strong focus:ring-2 focus:ring-primary-500"
                  >
                    <option value="" disabled>{t("portal.requests.details.options.choose_operation")}</option>
                    <option value="import">{t("portal.requests.details.options.import") || "Import"}</option>
                    <option value="export">{t("portal.requests.details.options.export") || "Export"}</option>
                    <option value="transit">{t("portal.requests.details.options.transit") || "Transit"}</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="request-containerType" className="block text-sm font-medium mb-1">{t("portal.requests.details.container_type")}</label>
                  <select
                    id="request-containerType"
                    name="containerType"
                    value={formData.containerType}
                    onChange={handleGlobalChange}
                    className="w-full p-3 border rounded-lg dark:bg-app-subtle dark:border-app-border-strong focus:ring-2 focus:ring-primary-500"
                  >
                    <option value="">{t("portal.requests.details.select_container_type")}</option>
                    {CONTAINER_TYPES.map(type => <option key={type} value={type}>{t(`portal.requests.details.container_types.${type}`)}</option>)}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="request-weight" className="block text-sm font-medium mb-1">{t("portal.requests.details.weight") || "Weight (kg)"}</label>
                  <input
                    type="number"
                    id="request-weight"
                    name="weight"
                    value={formData.weight}
                    onChange={handleGlobalChange}
                    className="w-full p-3 border rounded-lg dark:bg-app-subtle dark:border-app-border-strong focus:ring-2 focus:ring-primary-500"
                  />
                </div>
                <div>
                  <label htmlFor="request-containerSize" className="block text-sm font-medium mb-1">{t("portal.requests.details.container_size")}</label>
                  <select
                    id="request-containerSize"
                    name="containerSize"
                    value={formData.containerSize}
                    onChange={handleGlobalChange}
                    className="w-full p-3 border rounded-lg dark:bg-app-subtle dark:border-app-border-strong focus:ring-2 focus:ring-primary-500"
                  >
                    <option value="">{t("portal.requests.details.select_container_size")}</option>
                    {CONTAINER_SIZES.map(size => <option key={size} value={size}>{t(`portal.requests.details.container_sizes.${size}`)}</option>)}
                  </select>
                </div>
              </div>
            </div>
          </div>

          {hasContainers&&<div className="nl-card p-4 sm:p-6"><ContainerCountPicker value={containerCount} onChange={setContainerCount}/></div>}
          {/* Dynamic Details per selected service */}
          {services.map((serviceId) => (
            serviceId === "general_inquiry" ? null : (
            <div key={serviceId} className="nl-card p-4 sm:p-6">
              <h2 className="text-lg font-bold mb-4 capitalize">
                {t(`portal.requests.new.${serviceId}`) || serviceId.replace("_", " ")} {t("common.details") || "Details"}
              </h2>
              <div className="grid grid-cols-1 gap-4">
                <div>
                  <label className="block text-sm font-medium mb-1">{t("portal.requests.details.notes") || "Additional Notes"}</label>
                  <textarea
                    value={serviceDetails[serviceId]?.notes || ""}
                    onChange={(e) => handleServiceChange(serviceId, "notes", e.target.value)}
                    rows={2}
                    className="w-full p-3 border rounded-lg dark:bg-app-subtle dark:border-app-border-strong focus:ring-2 focus:ring-primary-500"
                    placeholder={t("portal.requests.details.notes_placeholder") || "Specific requirements for this service..."}
                  />
                </div>
              </div>
            </div>
            )
          ))}

          <div className="nl-card p-4 sm:p-6">
            <h2 className="text-lg font-bold mb-2">{t("portal.requests.details.shipment_invoice")}</h2>
            <p id="invoice-help" className="text-sm text-secondary-500 mb-4">{t("portal.requests.details.invoice_hint")}</p>
            <label className="nl-action inline-flex cursor-pointer items-center gap-2 px-5 py-3 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--nl-accent)]">
              {t("portal.requests.details.upload_invoice")}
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
            {shipmentInvoice && <div className="mt-3 flex flex-wrap items-center gap-3 text-sm" aria-live="polite">
              <bdi className="min-w-0 break-all">{shipmentInvoice.name}</bdi>
              <button type="button" disabled={loading} onClick={() => setShipmentInvoice(null)} className="p-2 text-red-600">{t("portal.requests.details.remove_invoice")}</button>
            </div>}
          </div>

        </div>

        <aside className="nl-card space-y-4 p-5">
          <h2 className="text-base font-semibold">{ar ? "الخدمات المختارة" : "Selected services"}</h2>
          <ul className="space-y-2 text-sm">
            {services.map(service => <li key={service}>{serviceLabels[service]?.[ar ? 0 : 1] ?? service}</li>)}
          </ul>
          {error && <p role="alert" className="nl-alert p-3 text-sm text-rose-700 dark:text-rose-300">{error}</p>}
          <Link
            href={`/portal/requests/new?${serviceQuery}`}
            className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--nl-accent)]"
          >
            <ArrowLeft className="mr-2 h-5 w-5 rtl:ml-2 rtl:mr-0 rtl:rotate-180" />
            {t("portal.requests.details.back") || "Back"}
          </Link>
          <button
            type="submit"
            disabled={loading}
            aria-busy={loading}
            className="nl-action flex min-h-11 w-full items-center justify-center gap-2 px-4 py-3 font-semibold"
          >
            {loading ? <Loader2 aria-hidden="true" className="h-5 w-5 motion-safe:animate-spin" /> : null}
            {loading ? (t("portal.requests.details.submitting") || "Submitting...") : (t("portal.requests.details.submit") || "Submit Request")}
          </button>
        </aside>
      </form>
    </div>
  )
}
