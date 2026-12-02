import { useTranslations } from "next-intl"
import { PortalHeader } from "@/components/portal/PortalHeader"
import { AccountHealthAlertBanner } from "@/components/portal/AccountHealthAlertBanner"
import { DashboardMetricsCards } from "@/components/portal/DashboardMetricsCards"
import { QuickUploadWidget } from "@/components/portal/QuickUploadWidget"
import { RecentActivityFeed } from "@/components/portal/RecentActivityFeed"
import { MyShipmentsCard } from "@/components/portal/MyShipmentsCard"
import { PortalCompanyFile, PortalOverviewActions } from "@/components/portal/PortalOverviewPanels"

export default function PortalDashboardPage() {
  const t = useTranslations()
  
  return (
    <div className="flex flex-col">
      <PortalHeader 
        title={t("portal.sidebar.dashboard") || "Client Dashboard"} 
        subtitle={t("portal.dashboard.subtitle") || "Corporate legal files, shipping operations & compliance status"} 
      />

      <div className="mx-auto w-full max-w-[var(--nl-grid-content-max)] space-y-4 p-4 sm:space-y-6 sm:p-6 lg:p-8">
        <AccountHealthAlertBanner />
        <PortalOverviewActions />
        <DashboardMetricsCards />

        <div className="grid min-w-0 gap-4 sm:gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <div className="min-w-0 space-y-4 sm:space-y-6">
            <MyShipmentsCard />
            <RecentActivityFeed />
          </div>
          <div className="min-w-0 space-y-4 sm:space-y-6">
            <QuickUploadWidget />
            <PortalCompanyFile />
          </div>
        </div>
      </div>
    </div>
  )
}
