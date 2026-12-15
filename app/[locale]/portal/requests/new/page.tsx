"use client"

import { useSearchParams } from "next/navigation"
import { useLocale, useTranslations } from "next-intl"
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
  const ar = useLocale() === "ar"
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
        title={t("portal.requests.new.title") || "Select a Service"}
        subtitle={t("portal.requests.new.subtitle") || "Choose the type of logistics operation you need."}
      />

      <div className="mx-auto w-full max-w-[var(--nl-grid-content-max)] space-y-5 p-4 sm:p-8">
        <RequestWizardSteps current="services" />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm font-medium text-[var(--nl-text-muted)]">
            {selectedServices.length} {t("portal.requests.new.selected_count") || "service(s) selected"}
          </p>
          {selectedServices.length > 0 ? <Link
            href={`/portal/requests/new/details?${portalRequestServiceQuery(selectedServices)}`}
            className="nl-action inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold"
          >
            <ArrowRight className="h-4 w-4 rtl:rotate-180" />
            <span>{t("portal.requests.new.continue") || "Continue to Details"}</span>
          </Link> : <button type="button" disabled className="nl-action inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold">
            <ArrowRight className="h-4 w-4 rtl:rotate-180" />
            <span>{t("portal.requests.new.continue") || "Continue to Details"}</span>
          </button>}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 mb-8">
          {servicesList.map((service) => {
            const isSelected = selectedServices.some(key => key === service.id)
            return (
              <button
                key={service.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => toggleService(service.id)}
                className={cn(
                  "service-choice group relative flex flex-col justify-between overflow-hidden rounded-2xl border p-6 text-start transition-all",
                  isSelected
                    ? "border-[var(--nl-accent)] bg-[var(--nl-accent-soft)] shadow-sm"
                    : "border-[var(--nl-border)] bg-[var(--nl-bg-card)] hover:border-[var(--nl-border-strong)] hover:shadow-sm",
                )}
              >
                {isSelected && (
                  <span className="absolute top-4 end-4 inline-flex items-center gap-1 rounded-full bg-[var(--nl-accent)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--nl-on-accent)]">
                    <Check size={12} strokeWidth={3} />
                    <span>{ar ? "مختار" : "Selected"}</span>
                  </span>
                )}
                <div>
                  <div className={cn(
                    "mb-4 inline-flex h-10 w-10 items-center justify-center rounded-xl",
                    isSelected
                      ? "bg-[var(--nl-accent)]/15 text-[var(--nl-accent)]"
                      : "bg-[#35587a]/10 text-[#35587a] dark:bg-[#93b4d4]/15 dark:text-[#93b4d4]"
                  )}>
                    <service.icon className="h-5 w-5" />
                  </div>
                  <h3 className="mb-1.5 text-base font-bold text-[var(--nl-text)]">
                    {t.has(service.titleKey) ? t(service.titleKey) : service.defaultTitle}
                  </h3>
                  <p className="text-xs leading-relaxed text-[var(--nl-text-muted)]">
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
