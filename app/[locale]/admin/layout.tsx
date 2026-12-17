import {DriveUploadProvider} from "@/components/admin/drive/DriveUploadProvider"
import {canDrive} from "@/lib/drive/permissions"
import { getAccountsAccess, getMarkReadyAccess, getShipmentAccess, getStaffPermissionsSnapshot } from "@/lib/auth/shipment-access-server"
import { redirect } from "next/navigation"
import "@/components/admin/admin-responsive.css"
import { internalArabicFont } from "@/components/internal-brand/foundations"
import { getServerSession } from "@/lib/auth/token-service"
import { WorkspaceActivity } from "@/components/admin/WorkspaceActivity"
import { AdminSidebar } from "@/components/admin/AdminSidebar"
import { ChatDeliveryObserver } from "@/components/chat/ChatDeliveryObserver"
import { AdminExperienceProvider } from "@/components/admin/AdminExperienceContext"
import { SilentAutoRefreshRunner } from "@/components/shared/SilentAutoRefreshRunner"

type Props = {
  children: React.ReactNode
}

export default async function AdminLayout({ children }: Props) {
  const session = await getServerSession()

  if (!session) {
    redirect("/login?callbackUrl=/admin")
  }

  if (session.role !== "staff" && session.role !== "super_admin") {
    redirect("/portal")
  }

  const technicalOverviewEmails = new Set([
    "admin@nilelinklogistics.com",
    "khaled@nilelinklogistics.com",
    "khaledhesham012@gmail.com",
  ])
  const simpleStaffView = !technicalOverviewEmails.has(session.email.toLowerCase())
  const canViewShipmentData = await getShipmentAccess(session.userId)
  const canAccessAccounts = await getAccountsAccess(session.userId)
  const canMarkReadyForAccounts = await getMarkReadyAccess(session.userId)
  const livePermissions = await getStaffPermissionsSnapshot(session.userId)
  const isDesigner =
    livePermissions?.staffCategory === "designer" ||
    livePermissions?.readOnly === true ||
    session.staffPermissions?.staffCategory === "designer" ||
    session.staffPermissions?.readOnly === true
  const navPermissions = {
    drive: livePermissions?.drive,
    staffCategory: livePermissions?.staffCategory ?? session.staffPermissions?.staffCategory,
    readOnly: isDesigner,
    canSendAlerts: livePermissions?.canSendAlerts ?? session.staffPermissions?.canSendAlerts,
    canReviewDocuments: livePermissions?.canReviewDocuments ?? session.staffPermissions?.canReviewDocuments,
    canReplyExternalQuotes: livePermissions?.canReplyExternalQuotes === true,
    canManageCustomers: livePermissions?.canManageCustomers ?? session.staffPermissions?.canManageCustomers,
    createInvoice: livePermissions?.createInvoice ?? session.staffPermissions?.createInvoice,
    viewCustomerStatements: livePermissions?.viewCustomerStatements ?? session.staffPermissions?.viewCustomerStatements,
    exportCustomerStatements: livePermissions?.exportCustomerStatements ?? session.staffPermissions?.exportCustomerStatements,
    sendFinancialDocuments: livePermissions?.sendFinancialDocuments ?? session.staffPermissions?.sendFinancialDocuments,
  }
  const canManageBackups = session.role === "super_admin" || isDesigner || session.staffPermissions?.canManageBackups === true

  return (
    <WorkspaceActivity><div className={`nl-internal ${internalArabicFont.variable} relative flex min-h-screen transition-colors duration-200`}>
      <ChatDeliveryObserver />
      <SilentAutoRefreshRunner intervalMs={15000} />
      {/* Ambient Dark Mode Radial Lighting & Depth Effects */}
      <div className="pointer-events-none absolute inset-0 hidden overflow-hidden dark:block">
        <div className="absolute -top-40 -left-40 h-[600px] w-[600px] rounded-full bg-app-accent/10 blur-[130px]" />
        <div className="absolute top-1/2 -right-40 h-[500px] w-[500px] rounded-full bg-app-accent/8 blur-[140px]" />
      </div>

      <AdminSidebar
        role={session.role}
        permissions={navPermissions}
        canManageBackups={canManageBackups}
        canViewShipmentData={canViewShipmentData}
        canAccessAccounts={canAccessAccounts}
        canMarkReadyForAccounts={canMarkReadyForAccounts}
        userId={session.userId}
      />
      <div className="relative z-10 flex min-w-0 flex-1 flex-col">
        <AdminExperienceProvider simple={simpleStaffView} role={session.role} permissions={navPermissions} canManageBackups={canManageBackups} canViewShipmentData={canViewShipmentData} canAccessAccounts={canAccessAccounts} canMarkReadyForAccounts={canMarkReadyForAccounts}><DriveUploadProvider enabled={canDrive({role:session.role,staffPermissions:navPermissions},"access")} ownerId={session.userId}><main className="min-w-0 flex-1">{children}</main></DriveUploadProvider></AdminExperienceProvider>
      </div>
    </div></WorkspaceActivity>
  )
}
