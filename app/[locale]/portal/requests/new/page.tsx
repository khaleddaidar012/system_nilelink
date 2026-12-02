"use client"

import {serviceStyle} from "@/lib/requests/service-colors"
import { useSearchParams } from "next/navigation"
import { useTranslations } from "next-intl"
import { PortalHeader } from "@/components/portal/PortalHeader"
import { Ship, Plane, Truck, ShieldCheck, Factory, MessageSquare, ArrowRight, Check } from "lucide-react"
import { cn } from "@/lib/utils"
import { Link } from "@/navigation"
import { portalRequestServiceQuery, selectedPortalRequestServices } from "@/lib/requests/portal-request-services"
import { RequestWizardSteps } from "@/components/portal/requests/RequestWizardSteps"

const servicesList = [
  {
    id: "sea_freight",
    icon: Ship,
    titleKey: "portal.requests.new.sea_freight",
    defaultTitle: "Sea Freight",
    descKey: "portal.requests.new.sea_freight_desc",
    defaultDesc: "FCL and LCL shipping solutions across the globe.",
  },
  {
    id: "air_freight",
    icon: Plane,
    titleKey: "portal.requests.new.air_freight",
    defaultTitle: "Air Freight",
    descKey: "portal.requests.new.air_freight_desc",
    defaultDesc: "Fast and reliable air cargo transportation.",
  },
  {
    id: "land_freight",
    icon: Truck,
    titleKey: "portal.requests.new.land_freight",
    defaultTitle: "Land Freight",
    descKey: "portal.requests.new.land_freight_desc",
    defaultDesc: "Seamless overland transportation.",
  },
  {
    id: "customs_clearance",
    icon: ShieldCheck,
    titleKey: "portal.requests.new.customs",
    defaultTitle: "Customs Clearance",
    descKey: "portal.requests.new.customs_desc",
    defaultDesc: "Expert handling of customs procedures & ACID.",
  },
  {
    id: "warehousing",
    icon: Factory,
    titleKey: "portal.requests.new.warehousing",
    defaultTitle: "Warehousing",
    descKey: "portal.requests.new.warehousing_desc",
    defaultDesc: "Secure and efficient storage solutions.",
  },
  {
    id: "inland_transportation",
    icon: Truck,
    titleKey: "portal.requests.new.inland",
    defaultTitle: "Inland Transportation",
    descKey: "portal.requests.new.inland_desc",
    defaultDesc: "Local and regional cargo transport.",
  },
  {
    id: "general_inquiry",
    icon: MessageSquare,
    titleKey: "portal.requests.new.general",
    defaultTitle: "General Logistics Inquiry",
    descKey: "portal.requests.new.general_desc",
    defaultDesc: "Ask us anything about shipping or complex operations.",
  },
]

export default function NewRequestCardsPage() {
  const t = useTranslations()
  const params = useSearchParams()
  const selectedServices = selectedPortalRequestServices(params.getAll("services"))

  const toggleService = (id: string) => {
    const url = new URL(window.location.href)
    const current = selectedPortalRequestServices(url.searchParams.getAll("services"))
    const next = current.includes(id) ? current.filter(service => service !== id) : [...current, id]
    url.search = portalRequestServiceQuery(next)
    window.history.replaceState(null, "", url)
  }

  return (
    <div className="flex flex-col">
      <PortalHeader
        title={t("portal.requests.new.title") || "Select Required Services"}
        subtitle={t("portal.requests.new.subtitle") || "You can select one or multiple services for this request."}
      />

      <div className="mx-auto w-full max-w-[var(--nl-grid-content-max)] p-4 sm:p-8">
        <RequestWizardSteps current="services" />
        <div className="my-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-secondary-500">
            {selectedServices.length} {t("portal.requests.new.selected_count") || "service(s) selected"}
          </p>
          {selectedServices.length > 0 ? <Link
            href={`/portal/requests/new/details?${portalRequestServiceQuery(selectedServices)}`}
            className="nl-action inline-flex items-center gap-2 px-5 py-2.5 font-semibold"
          >
            {t("portal.requests.new.continue") || "Continue"}
            <ArrowRight className="ml-2 h-5 w-5 rtl:mr-2 rtl:ml-0 rtl:rotate-180" />
          </Link> : <button type="button" disabled className="nl-action px-5 py-2.5 font-semibold">
            {t("portal.requests.new.continue") || "Continue"}
          </button>}
        </div>

        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 mb-8">
          {servicesList.map((service) => {
            const isSelected = selectedServices.some(key => key === service.id)
            return (
              <button
                key={service.id}
                type="button"
                style={serviceStyle(service.id)}
                aria-pressed={isSelected}
                onClick={() => toggleService(service.id)}
                className={cn(
                  "service-skin service-panel service-choice group relative flex flex-col justify-between overflow-hidden rounded-2xl border p-6 shadow-sm transition-all text-start",
                  isSelected ? "shadow-md" : "hover:shadow-md hover:-translate-y-1",
                )}
              >
                {isSelected && (
                  <div className={cn("absolute top-4 right-4 rtl:left-4 rtl:right-auto rounded-full p-1")}>
                    <Check size={16} strokeWidth={3} />
                  </div>
                )}
                <div>
                  <div className={cn("mb-4 inline-flex h-12 w-12 items-center justify-center rounded-xl")}>
                    <service.icon className="h-6 w-6" />
                  </div>
                  <h3 className="mb-2 text-lg font-bold">
                    {t.has(service.titleKey) ? t(service.titleKey) : service.defaultTitle}
                  </h3>
                  <p className="text-sm">
                    {t.has(service.descKey) ? t(service.descKey) : service.defaultDesc}
                  </p>
                </div>
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
