import type { ReactNode } from "react"
import Image from "next/image"
import { Link } from "@/navigation"
import { InternalLanguageSelect } from "@/components/internal-brand/InternalLanguageSelect"
import { ThemeModeSelect } from "@/components/layout/ThemeModeSelect"
import { NileLinkBrandLockup } from "@/components/internal-brand/NileLinkBrandLockup"
import { internalArabicFont } from "@/components/internal-brand/foundations"
import "./portal-access.css"

export function PortalAccessLayout({ locale, children }: { locale: string; children: ReactNode }) {
  const ar = locale === "ar"

  return (
    <div className={`nl-internal nl-access ${internalArabicFont.variable} grid min-h-dvh lg:grid-cols-[43%_1fr]`}>
      <aside className="nl-access-image relative isolate hidden min-h-dvh flex-col justify-between p-10 lg:flex xl:p-14">
        <Image src="/images/hero-ship-bg.webp" alt="" fill sizes="43vw" priority className="-z-20 object-cover object-[68%_center]" />
        <Link href="/" className="w-fit" aria-label={ar ? "موقع نايل لينك لوجستكس" : "NileLink Logistics website"}>
          <NileLinkBrandLockup tone="on-dark" size="lg" />
        </Link>
        <div className="max-w-md">
          <p className="nl-access-kicker mb-3 text-sm font-semibold">{ar ? "بوابة العميل" : "Client portal"}</p>
          <p className="text-3xl font-semibold leading-tight xl:text-5xl">
            {ar ? "شحناتك وعروض الأسعار والمستندات في مكان واحد." : "Your shipments, quotes and documents on one screen."}
          </p>
        </div>
      </aside>
      <section className="flex min-w-0 flex-col px-5 py-5 sm:px-10">
        <div className="nl-topbar flex items-center justify-between gap-3 lg:justify-end">
          <Link href="/" className="lg:hidden" aria-label={ar ? "موقع نايل لينك لوجستكس" : "NileLink Logistics website"}>
            <NileLinkBrandLockup tone="on-light" size="sm" />
          </Link>
          <div className="flex items-center gap-2">
            <InternalLanguageSelect />
            <ThemeModeSelect />
          </div>
        </div>
        <div className="flex min-w-0 flex-1 items-center justify-center py-8 sm:py-10">
          {children}
        </div>
      </section>
    </div>
  )
}
