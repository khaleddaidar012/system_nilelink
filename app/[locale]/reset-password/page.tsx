import { getLocale } from "next-intl/server"
import { AlertCircle } from "lucide-react"
import { PortalAccessLayout } from "@/components/auth/PortalAccessLayout"
import { ResetPasswordForm } from "@/components/auth/ResetPasswordForm"
import { Link } from "@/navigation"

type Props = {
  searchParams: Promise<{ token?: string }>
}

export default async function ResetPasswordPage({ searchParams }: Props) {
  const [{ token }, locale] = await Promise.all([searchParams, getLocale()])
  const ar = locale === "ar"

  return <PortalAccessLayout locale={locale}>
    {token ? <ResetPasswordForm token={token} /> : (
      <section className="nl-card w-full max-w-md space-y-4 p-6 text-center sm:p-8" aria-labelledby="reset-link-error">
        <AlertCircle aria-hidden="true" className="mx-auto size-8 text-rose-600" />
        <h1 id="reset-link-error" className="text-xl font-bold">{ar ? "رابط إعادة التعيين غير صالح" : "Invalid reset link"}</h1>
        <p className="text-sm text-[var(--nl-text-muted)]">{ar ? "اطلب رابطًا جديدًا لإعادة تعيين كلمة المرور." : "Request a new link to reset your password."}</p>
        <Link href="/forgot-password" className="nl-action inline-flex w-full items-center justify-center px-4 font-semibold">
          {ar ? "طلب رابط جديد" : "Request a new link"}
        </Link>
      </section>
    )}
  </PortalAccessLayout>
}
