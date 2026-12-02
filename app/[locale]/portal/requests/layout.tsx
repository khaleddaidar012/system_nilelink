import { ServiceLockoutGuard } from "@/components/portal/ServiceLockoutGuard"
import "@/components/portal/requests/request-forms.css"

export default function PortalRequestsLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return <ServiceLockoutGuard>{children}</ServiceLockoutGuard>
}
