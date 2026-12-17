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
import { SilentAutoRefreshRunner } from "@/components/shared/SilentAutoRefreshRunner"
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
      <SilentAutoRefreshRunner intervalMs={15000} />
      <OnboardingTour />
      <PortalGlobalLoader />
      <div className={`nl-internal ${internalArabicFont.variable} relative flex min-h-screen dark:text-app-text`}>
        <PortalSidebar />
        <div className="relative z-10 flex min-w-0 flex-1 flex-col pb-[calc(5rem+env(safe-area-inset-bottom))] md:pb-0">
          <main className="min-w-0 flex-1">{children}</main>
        </div>
        <MobileBottomNav />
      </div>
    </PortalProvider>
  )
}
