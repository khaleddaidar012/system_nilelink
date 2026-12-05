import { getLocale } from "next-intl/server"
import { ForgotPasswordWizard } from "@/components/auth/ForgotPasswordWizard"
import { PortalAccessLayout } from "@/components/auth/PortalAccessLayout"

export default async function ForgotPasswordPage() {
  const locale = await getLocale()
  return <PortalAccessLayout locale={locale}><ForgotPasswordWizard /></PortalAccessLayout>
}
