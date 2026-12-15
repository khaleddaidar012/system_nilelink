"use client"

import { useLocale } from "next-intl"
import {
  Ship,
  Plane,
  FileCheck2,
  Warehouse,
  Truck,
  ArrowUpRight,
  Package,
  Activity,
  CheckCircle2,
} from "lucide-react"
import { Link } from "@/navigation"

export interface OperationsStats {
  totalShipments: number
  activeShipments: number
  deliveredShipments: number
  activeServices: string[]
}

interface ShipmentServicesSummaryProps {
  operations: OperationsStats
}

export function ShipmentServicesSummary({ operations }: ShipmentServicesSummaryProps) {
  const locale = useLocale()

  const serviceIcons: Record<string, any> = {
    "Sea Freight (FCL / LCL)": Ship,
    "Air Cargo Express": Plane,
    "Customs Clearance Alexandria & Sokhna": FileCheck2,
    "Bonded Warehousing": Warehouse,
  }

  return (
    <div className="space-y-6">
      {/* 3 Operations Metric Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {/* Card 1: Total Operations */}
        <div className="nl-card p-5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--nl-text-muted)]">
              {locale === "ar" ? "إجمالي العمليات والشحنات" : "Total Operations / Shipments"}
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#35587a]/10 text-[#35587a] dark:bg-[#93b4d4]/15 dark:text-[#93b4d4]">
              <Package className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3">
            <h3 className="text-2xl font-bold tabular-nums text-[var(--nl-text)]">
              {operations.totalShipments}
            </h3>
            <p className="mt-1 text-xs text-[var(--nl-text-muted)]">
              {locale === "ar" ? "كافة الشحنات والتخليص الجمركي" : "All registered shipping requests"}
            </p>
          </div>
        </div>

        {/* Card 2: Active Shipments */}
        <div className="nl-card p-5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--nl-text-muted)]">
              {locale === "ar" ? "شحنات جارية ونشطة" : "Active Operations in Transit"}
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/10 text-[#9a6412] dark:text-[#e3ad55]">
              <Activity className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3">
            <h3 className="text-2xl font-bold tabular-nums text-[var(--nl-text)]">
              {operations.activeShipments}
            </h3>
            <p className="mt-1 text-xs text-[var(--nl-text-muted)]">
              {locale === "ar" ? "قيد الإبحار والتخليص بالموانئ" : "Active logistics & customs clearance"}
            </p>
          </div>
        </div>

        {/* Card 3: Delivered & Completed */}
        <div className="nl-card p-5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--nl-text-muted)]">
              {locale === "ar" ? "شحنات مسلمة بنجاح" : "Completed Deliveries"}
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/10 text-[#2f6b45] dark:text-[#7fc79a]">
              <CheckCircle2 className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3">
            <h3 className="text-2xl font-bold tabular-nums text-[var(--nl-text)]">
              {operations.deliveredShipments}
            </h3>
            <p className="mt-1 text-xs text-[var(--nl-text-muted)]">
              {locale === "ar" ? "تم تفريغها وتسليمها للمستودعات" : "Successfully cleared & delivered"}
            </p>
          </div>
        </div>
      </div>

      {/* Active Contracted Logistics Services */}
      <div className="nl-card p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-[var(--nl-text)]">
              {locale === "ar" ? "الخدمات اللوجستية المفعلة للشركة" : "Subscribed Logistics Services"}
            </h3>
            <p className="mt-0.5 text-xs text-[var(--nl-text-muted)]">
              {locale === "ar"
                ? "باقات الشحن والتخليص الجمركي المعتمدة في عقد NileLink Logistics"
                : "Active enterprise shipping & supply chain solutions under contract"}
            </p>
          </div>
          <Link
            href="/services"
            className="flex items-center gap-1 text-xs font-bold text-[var(--nl-accent)] hover:underline"
          >
            <span>{locale === "ar" ? "استعراض كافة الخدمات" : "View All Services"}</span>
            <ArrowUpRight className="h-3.5 w-3.5 rtl:-rotate-90" />
          </Link>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {operations.activeServices.map((serviceName, idx) => {
            const Icon = serviceIcons[serviceName] || Truck
            return (
              <div
                key={idx}
                className="flex items-center gap-3 rounded-xl border border-[var(--nl-border)] bg-[var(--nl-bg-surface)] p-3.5 transition-colors hover:border-[var(--nl-border-strong)]"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#35587a]/15 text-[#35587a] dark:bg-[#93b4d4]/15 dark:text-[#93b4d4]">
                  <Icon className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h4 className="text-xs font-bold text-[var(--nl-text)] truncate">
                    {serviceName}
                  </h4>
                  <span className="mt-0.5 inline-block text-[11px] font-semibold text-[#2f6b45] dark:text-[#7fc79a]">
                    {locale === "ar" ? "نشط ومفعل" : "Active Service"}
                  </span>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
