import { LoginForm } from "@/components/auth/LoginForm"
import { PortalAccessLayout } from "@/components/auth/PortalAccessLayout"

type Props = {
  params: Promise<{ locale: string }>
  searchParams: Promise<{ callbackUrl?: string; tab?: string }>
}

export default async function LoginPage({ params, searchParams }: Props) {
  const [{ locale }, { callbackUrl, tab }] = await Promise.all([params, searchParams])

  return (
    <PortalAccessLayout locale={locale}>
      <LoginForm callbackUrl={callbackUrl} initialMode={tab === "register" ? "register" : "login"} />
    </PortalAccessLayout>
  )
}
