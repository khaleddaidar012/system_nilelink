import { getAccountsAccess, getMarkReadyAccess, getShipmentAccess, getStaffPermissionsSnapshot } from "@/lib/auth/shipment-access-server"
import { redirect } from "next/navigation"
import { getServerSession } from "@/lib/auth/token-service"
import { WorkspaceActivity } from "@/components/admin/WorkspaceActivity"
import { AdminSidebar } from "@/components/admin/AdminSidebar"
import { ChatDeliveryObserver } from "@/components/chat/ChatDeliveryObserver"
import { AdminExperienceProvider } from "@/components/admin/AdminExperienceContext"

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
    staffCategory: livePermissions?.staffCategory ?? session.staffPermissions?.staffCategory,
    readOnly: isDesigner,
    canSendAlerts: livePermissions?.canSendAlerts ?? session.staffPermissions?.canSendAlerts,
    canReviewDocuments: livePermissions?.canReviewDocuments ?? session.staffPermissions?.canReviewDocuments,
    canManageCustomers: livePermissions?.canManageCustomers ?? session.staffPermissions?.canManageCustomers,
    createInvoice: livePermissions?.createInvoice ?? session.staffPermissions?.createInvoice,
    viewCustomerStatements: livePermissions?.viewCustomerStatements ?? session.staffPermissions?.viewCustomerStatements,
  }
  const canManageBackups = session.role === "super_admin" || isDesigner || session.staffPermissions?.canManageBackups === true

  return (
    <WorkspaceActivity><div className="relative flex min-h-screen bg-slate-50 font-sans text-slate-900 transition-colors duration-200 dark:bg-[#0b0f19] dark:text-slate-100">
      <ChatDeliveryObserver />
      {/* Ambient Dark Mode Radial Lighting & Depth Effects */}
      <div className="pointer-events-none absolute inset-0 hidden overflow-hidden dark:block">
        <div className="absolute -top-40 -left-40 h-[600px] w-[600px] rounded-full bg-primary-500/10 blur-[130px]" />
        <div className="absolute top-1/2 -right-40 h-[500px] w-[500px] rounded-full bg-indigo-500/8 blur-[140px]" />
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
        {isDesigner && (
          <div className="border-b border-indigo-200 bg-indigo-50 px-4 py-2 text-center text-xs font-bold text-indigo-900 dark:border-indigo-900/60 dark:bg-indigo-950/60 dark:text-indigo-200">
            وضع المصمم (عرض فقط / UI/UX Read-Only) — يمكنك استعراض جميع صفحات النظام بحرية، مع منع الإضافة أو التعديل أو الحذف.
          </div>
        )}
        <AdminExperienceProvider simple={simpleStaffView} role={session.role} permissions={navPermissions} canManageBackups={canManageBackups} canViewShipmentData={canViewShipmentData} canAccessAccounts={canAccessAccounts} canMarkReadyForAccounts={canMarkReadyForAccounts}><main className="flex-1">{children}</main></AdminExperienceProvider>
      </div>
    </div></WorkspaceActivity>
  )
}
