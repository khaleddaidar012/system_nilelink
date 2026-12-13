import { cookies } from "next/headers"
import { QuotationInvitationObserver } from "@/components/portal/QuotationInvitationObserver"
import { redirect } from "next/navigation"
import { getServerSession } from "@/lib/auth/token-service"
import { PortalProvider } from "@/components/portal/PortalContext"
import { PortalSidebar } from "@/components/portal/PortalSidebar"
import { MobileBottomNav } from "@/components/portal/MobileBottomNav"
import { PortalGlobalLoader } from "@/components/portal/PortalGlobalLoader"
import { ChatDeliveryObserver } from "@/components/chat/ChatDeliveryObserver"
import { OnboardingTour } from "@/components/onboarding/OnboardingTour"
import { internalArabicFont } from "@/components/internal-brand/foundations"
import "@/components/portal/customer-workspace.css"

type Props = {
  children: React.ReactNode
}

export default async function PortalLayout({ children }: Props) {
  const session = await getServerSession()

  if (!session) {
    redirect("/login?callbackUrl=/portal")
  }

  return (
    <PortalProvider initialSession={session}>
      <QuotationInvitationObserver active={!!(await cookies()).get("nilelink_quote_invitation")?.value} />
      <ChatDeliveryObserver />
      <OnboardingTour />
      <PortalGlobalLoader />
      <div className={`nl-internal ${internalArabicFont.variable} relative flex min-h-screen dark:text-app-text`}>
        {/* Ambient Dark Mode Radial Lighting & Depth Effects */}
        <div className="pointer-events-none absolute inset-0 hidden overflow-hidden dark:block">
          <div className="absolute -top-40 -left-40 h-[600px] w-[600px] rounded-full bg-primary-500/10 blur-[130px]" />
          <div className="absolute top-1/3 -right-40 h-[500px] w-[500px] rounded-full bg-app-accent/8 blur-[140px]" />
          <div className="absolute -bottom-40 left-1/3 h-[500px] w-[500px] rounded-full bg-app-accent/8 blur-[140px]" />
        </div>

        <PortalSidebar />
        <div className="relative z-10 flex min-w-0 flex-1 flex-col pb-[calc(5rem+env(safe-area-inset-bottom))] md:pb-0">
          <main className="min-w-0 flex-1">{children}</main>
        </div>
        <MobileBottomNav />
      </div>
    </PortalProvider>
  )
}
