import Link from "next/link"
import { getLocale } from "next-intl/server"
import { constructMetadata } from "@/lib/seo"
import { PublicAccountDeletionClient } from "@/components/privacy/PublicAccountDeletionClient"

type Props = {
  params: Promise<{ locale: string }>
  searchParams?: Promise<{ ref?: string }>
}

export async function generateMetadata({ params }: Props) {
  const { locale } = await params
  const ar = locale === "ar"
  return constructMetadata({
    title: ar ? "حذف الحساب — Nile Link Logistics" : "Delete Account — Nile Link Logistics",
    description: ar
      ? "صفحة الويب العامة لطلب حذف حساب Nile Link Logistics المشترك بين الموقع والتطبيق حتى بعد إزالة التطبيق."
      : "Public Nile Link Logistics account deletion portal for web, iOS, and Android accounts.",
    locale,
    path: "/delete-account",
  })
}

export default async function PublicDeleteAccountPage({ searchParams }: Props) {
  const localeRaw = await getLocale()
  const locale: "ar" | "en" = localeRaw === "en" ? "en" : "ar"
  const ar = locale === "ar"
  const otherLocale = ar ? "en" : "ar"
  const resolvedSearch = searchParams ? await searchParams : {}

  return (
    <main
      dir={ar ? "rtl" : "ltr"}
      style={{
        minHeight: "100vh",
        backgroundColor: "#fbf9f5",
        color: "#161616",
        padding: "32px 20px 64px",
        fontFamily: "system-ui, -apple-system, 'Segoe UI', sans-serif",
      }}
    >
      <div style={{ maxWidth: 760, margin: "0 auto" }}>
        <header
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            borderBottom: "2px solid #a4492a",
            paddingBottom: 16,
            marginBottom: 24,
            flexWrap: "wrap",
            gap: 12,
          }}
        >
          <div>
            <div style={{ fontSize: 13, fontWeight: 700, color: "#a4492a", letterSpacing: 0.8 }}>
              NILE LINK LOGISTICS
            </div>
            <h1 style={{ fontSize: 26, fontWeight: 800, margin: "4px 0 0" }}>
              {ar ? "طلب حذف حساب Nile Link Logistics" : "Delete Your Nile Link Logistics Account"}
            </h1>
          </div>
          <Link
            href={`/${otherLocale}/delete-account`}
            style={{
              padding: "8px 14px",
              borderRadius: 10,
              border: "1px solid #d8d0c3",
              background: "#ffffff",
              color: "#161616",
              textDecoration: "none",
              fontSize: 13,
              fontWeight: 600,
            }}
          >
            {ar ? "English" : "العربية"}
          </Link>
        </header>

        <PublicAccountDeletionClient locale={locale} initialRef={resolvedSearch?.ref ?? ""} />
      </div>
    </main>
  )
}
