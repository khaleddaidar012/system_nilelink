"use client"

import { useLocale } from "next-intl"
import { PortalHeader } from "@/components/portal/PortalHeader"
import { MyShipmentsCard } from "@/components/portal/MyShipmentsCard"

export default function PortalShipmentsPage() {
  const ar = useLocale() === "ar"
  return (
    <div className="flex flex-col">
      <PortalHeader
        title={ar ? "الشحنات" : "My Shipments"}
        subtitle={ar ? "استعرض شحنات شركتك باختصار مع البحث والطباعة والدخول على تفاصيل كل شحنة." : "Browse your shipments with quick search, A4 printing, and full shipment details."}
      />
      <div className="mx-auto w-full max-w-[var(--nl-grid-content-max)] p-4 sm:p-6 lg:p-8">
        <MyShipmentsCard />
      </div>
    </div>
  )
}
