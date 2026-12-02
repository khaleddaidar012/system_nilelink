"use client"

import { useLocale } from "next-intl"
import { usePathname, useRouter } from "@/navigation"

export function InternalLanguageSelect() {
  const locale = useLocale()
  const pathname = usePathname()
  const router = useRouter()

  return (
    <select
      className="nl-top-control px-2 text-xs font-semibold"
      aria-label={locale === "ar" ? "لغة الواجهة" : "Interface language"}
      value={locale}
      onChange={event => {
        const next = event.currentTarget.value
        if (next === "ar" || next === "en") {
          router.replace(`${pathname}${window.location.search}${window.location.hash}`, { locale: next })
        }
      }}
    >
      <option value="ar" lang="ar">العربية</option>
      <option value="en" lang="en">English</option>
      {locale !== "ar" && locale !== "en" && <option value={locale}>{locale.toUpperCase()}</option>}
    </select>
  )
}
