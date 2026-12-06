import {constructMetadata} from "@/lib/seo"
import { HeroSection } from "@/components/sections/HeroSection"
import { AboutPreview } from "@/components/sections/AboutPreview"
import { ServicesPreview } from "@/components/sections/ServicesPreview"
import { WhyChooseUs } from "@/components/sections/WhyChooseUs"
import { GlobalCoverage } from "@/components/sections/GlobalCoverage"
import { FAQ } from "@/components/sections/FAQ"
import { CTASection } from "@/components/sections/CTASection"
import {getLocale, getTranslations} from "next-intl/server"
import {FigmaPublicHome} from "@/components/public-brand/FigmaPublicHome"

export async function generateMetadata({params}: {params: Promise<{locale: string}>}) {
  const {locale} = await params
  const t = await getTranslations({locale, namespace: "metadata"})
  return constructMetadata({title: t("title"), description: t("description"), locale, path: ""})
}

export default async function HomePage() {
  const locale = await getLocale()
  if (locale === "ar" || locale === "en") {
    return <FigmaPublicHome locale={locale} />
  }
  return (
    <>
      <HeroSection />
      <AboutPreview />
      <ServicesPreview />
      <WhyChooseUs />
      <GlobalCoverage />
      <FAQ />
      <CTASection />
    </>
  )
}
