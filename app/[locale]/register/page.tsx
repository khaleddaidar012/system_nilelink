import { LoginForm } from "@/components/auth/LoginForm"
import { PortalAccessLayout } from "@/components/auth/PortalAccessLayout"

export default async function RegisterPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params

  return (
    <PortalAccessLayout locale={locale}>
      <LoginForm initialMode="register" />
    </PortalAccessLayout>
  )
}
