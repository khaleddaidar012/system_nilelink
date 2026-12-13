"use client"

import { useTranslations } from "next-intl"

import { useEffect, useState, type FormEvent } from "react"
import Image from "next/image"
import {
  ArrowRight,
  ArrowUp,
  Check,
  ChevronDown,
  FileText,
  Globe,
  Mail,
  Menu,
  MessageCircle,
  Package,
  Plus,
  Minus,
  X,
} from "lucide-react"
import { Link, usePathname, useRouter } from "@/navigation"
import { routing } from "@/i18n"
import { CONTACT } from "@/constants/contact"
import { NileLinkBrandLockup } from "@/components/internal-brand/NileLinkBrandLockup"
import { internalArabicFont } from "@/components/internal-brand/foundations"
import { ThemeModeSelect } from "@/components/layout/ThemeModeSelect"

type AccountRole = "customer" | "customer_admin" | "staff" | "super_admin"
type TravelMode = "sea" | "air" | "land" | "unsure"

const languageNames: Record<string, string> = {
  en: "English",
  ar: "العربية",
  fr: "Français",
  de: "Deutsch",
  it: "Italiano",
  zh: "中文",
  bg: "Български",
}

export function FigmaPublicHome({ locale }: { locale: "ar" | "en" }) {
  const footer = useTranslations("footer")
  const ar = locale === "ar"
  const router = useRouter()
  const pathname = usePathname()

  const [role, setRole] = useState<AccountRole | null>(null)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [langMenuOpen, setLangMenuOpen] = useState(false)
  const [trackCode, setTrackCode] = useState("")
  const [openFaq, setOpenFaq] = useState<number>(0)

  // Quick Quote form state
  const [mode, setMode] = useState<TravelMode>("sea")
  const [fullName, setFullName] = useState("")
  const [email, setEmail] = useState("")
  const [whatsapp, setWhatsapp] = useState("")
  const [origin, setOrigin] = useState("")
  const [destination, setDestination] = useState("")
  const [cargo, setCargo] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [formError, setFormError] = useState("")

  useEffect(() => {
    const controller = new AbortController()
    void fetch("/api/auth/me", { signal: controller.signal, cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) return
        const data = await res.json()
        if (
          !controller.signal.aborted &&
          data.authenticated &&
          ["customer", "customer_admin", "staff", "super_admin"].includes(data.user?.role)
        ) {
          setRole(data.user.role)
        }
      })
      .catch(() => {})
    return () => controller.abort()
  }, [])

  const isStaff = role === "staff" || role === "super_admin"
  const accountHref = role ? (isStaff ? "/admin" : "/portal") : "/login"
  const accountLabel = role
    ? isStaff
      ? ar ? "لوحة الإدارة" : "Admin"
      : ar ? "بوابة العميل" : "Portal"
    : ar ? "تسجيل الدخول" : "Sign in"

  const navLinks = [
    { href: "#services", label: ar ? "الخدمات" : "Services" },
    { href: "#network", label: ar ? "الشبكة العالمية" : "Global network" },
    { href: "#tracking", label: ar ? "تتبع الشحنات" : "Shipment tracking" },
    { href: "#insights", label: ar ? "أدلة الشحن" : "Insights" },
    { href: "#quote", label: ar ? "تواصل معنا" : "Contact" },
  ]

  const services = [
    {
      index: "01 / 06",
      title: ar ? "الشحن البحري" : "Sea freight",
      desc: ar
        ? "حاويات كاملة ومجمّعة ومبرّدة من جميع الموانئ المصرية."
        : "FCL, LCL and reefer from all Egyptian ports.",
      tags: ["FCL", "LCL", "Reefer"],
      image: "/images/container-ship.webp",
    },
    {
      index: "02 / 06",
      title: ar ? "الشحن الجوي" : "Air freight",
      desc: ar
        ? "من المطار للمطار أو من الباب للباب عندما يكون الوقت أولوية."
        : "Airport-to-airport or door-to-door, booked when the deadline matters.",
      tags: ar ? ["سريع", "مجمّع", "طيران خاص"] : ["Express", "Consolidated", "Charter"],
      image: "/images/air-freight.webp",
    },
    {
      index: "03 / 06",
      title: ar ? "النقل البري" : "Land transportation",
      desc: ar
        ? "نقل بالشاحنات من المصنع إلى الميناء ومن الميناء إلى المخزن."
        : "Trucking from the factory to the port and from the port to the warehouse.",
      tags: ["FTL", "LTL", ar ? "نقل حاويات" : "Haulage"],
      image: "/images/road-freight.webp",
    },
    {
      index: "04 / 06",
      title: ar ? "التخليص الجمركي" : "Customs clearance",
      desc: ar
        ? "إنهاء الإجراءات والمستندات مسبقًا قبل وصول البضاعة إلى الميناء."
        : "Procedures and documents handled before the cargo reaches the port.",
      tags: ar ? ["استيراد", "تصدير", "بنود جمركية"] : ["Import", "Export", "HS codes"],
      image: "/images/customs-clearance.webp",
    },
    {
      index: "05 / 06",
      title: ar ? "من الباب للباب" : "Door-to-door",
      desc: ar
        ? "عرض سعر واحد ومنسّق واحد من الاستلام حتى التسليم المتفق عليه."
        : "One quote and one coordinator from pickup to the agreed delivery address.",
      tags: ar ? ["استلام", "تسليم", "متابعة"] : ["Pickup", "Delivery", "Updates"],
      image: "/images/pexels-yankrukov-7693158.webp",
    },
    {
      index: "06 / 06",
      title: ar ? "التخزين والبضائع الخاصة" : "Warehousing & special cargo",
      desc: ar
        ? "تخزين قرب الميناء، تجميع شحنات، وبضائع ذات أبعاد خاصة أو خطرة."
        : "Storage near the port, consolidation, out-of-gauge and dangerous goods.",
      tags: ar ? ["تخزين", "OOG", "DG"] : ["Storage", "OOG", "DG"],
      image: "/brand/nilelink/images/warehouse-desktop-1200.webp",
    },
  ]

  const quoteLines = [
    { ar: "الشحن البحري", en: "OCEAN FREIGHT", included: true },
    { ar: "رسوم الميناء", en: "PORT CHARGES", included: true },
    { ar: "التخليص الجمركي", en: "CUSTOMS CLEARANCE", included: true },
    { ar: "النقل الداخلي", en: "DELIVERY", included: true },
    { ar: "الجمارك والضرائب", en: "DUTIES & TAXES", included: false },
  ]

  const regions = [
    {
      name: ar ? "أوروبا" : "Europe",
      ports: ar ? "هامبورج · روتردام · جنوة" : "Hamburg · Rotterdam · Genoa",
    },
    {
      name: ar ? "الخليج" : "Gulf",
      ports: ar ? "جبل علي · جدة · الدمام" : "Jebel Ali · Jeddah · Dammam",
    },
    {
      name: ar ? "آسيا" : "Asia",
      ports: ar ? "شنغهاي · نينغبو · نافا شيفا" : "Shanghai · Ningbo · Nhava Sheva",
    },
    {
      name: ar ? "أفريقيا والأمريكتين" : "Africa & Americas",
      ports: ar ? "مومباسا · لاجوس · نيويورك" : "Mombasa · Lagos · New York",
    },
  ]

  const industries = [
    {
      title: ar ? "الأغذية والزراعة" : "Food & agriculture",
      tags: ar ? ["تبريد / سلسلة باردة", "شهادات منشأ"] : ["Reefer / cold chain", "Certificates of origin"],
      image: "/images/specialized-cargo.webp",
    },
    {
      title: ar ? "المنسوجات والملابس" : "Textiles & garments",
      tags: ar ? ["LCL / FCL", "مستندات تصدير"] : ["LCL / FCL", "Export docs"],
      image: "/brand/nilelink/images/warehouse-desktop-1200.webp",
    },
    {
      title: ar ? "المعدات والصناعة" : "Industrial & machinery",
      tags: ar ? ["شحنات ثقيلة", "مشروعات"] : ["OOG / flat rack", "Project cargo"],
      image: "/images/hero-bg.webp",
    },
    {
      title: ar ? "مواد البناء والتجزئة" : "Building materials & retail",
      tags: ar ? ["تجميع حاويات", "من الباب للباب"] : ["Consolidation", "Door-to-door"],
      image: "/images/road-freight.webp",
    },
  ]

  const insights = [
    {
      category: ar ? "أدلة" : "GUIDES",
      readTime: ar ? "4 دقائق قراءة" : "4 min read",
      title: ar ? "كيف تقرأ عرض سعر شحن مفصّل بندًا ببند" : "How to read an itemised freight quote",
      image: "/images/customs-clearance.webp",
    },
    {
      category: ar ? "أدلة" : "GUIDES",
      readTime: ar ? "5 دقائق قراءة" : "5 min read",
      title: ar ? "FCL أم LCL: كيف تختار لأول شحنة تصدير" : "FCL or LCL: choosing for your first export",
      image: "/images/container-ship.webp",
    },
    {
      category: ar ? "تجارة" : "TRADE",
      readTime: ar ? "6 دقائق قراءة" : "6 min read",
      title: ar ? "شروط Incoterms® 2020 للمصدّرين في مصر" : "Incoterms® 2020 for Egyptian exporters",
      image: "/images/pexels-yankrukov-7693158.webp",
    },
  ]

  const faqs = [
    {
      q: ar ? "ما الذي أحتاجه للحصول على عرض سعر؟" : "What do I need to get a quote?",
      a: ar
        ? "نوع البضاعة، الوزن أو الحجم التقريبي، بلد/ميناء الشحن والوجهة، والموعد المفضّل. إرفاق صورة للمنتج أو كشف العبوة يسرّع التسعير."
        : "Cargo type, approximate weight or volume, origin, destination and your preferred timing. A product photo or packing list helps.",
    },
    {
      q: ar ? "هل التخليص الجمركي مشمول في عرض السعر؟" : "Is customs included in the quote?",
      a: ar
        ? "نعم عند اختيار خدمة التخليص، ويظهر في سطر مستقل داخل العرض مع توضيح الجمارك والضرائب الحكومية بشكل منفصل."
        : "Yes when clearance is requested — it appears on its own line, with government duties and taxes clearly separated.",
    },
    {
      q: ar ? "هل تتعاملون مع الحاويات الكاملة والمجمّعة (FCL وLCL)؟" : "Do you handle FCL and LCL?",
      a: ar
        ? "نتعامل مع الحاويات الكاملة 20 و40 قدم، والمجمّعة LCL، والحاويات المبرّدة Reefer."
        : "We handle full 20ft/40ft containers (FCL), consolidated LCL shipments, and temperature-controlled reefer containers.",
    },
    {
      q: ar ? "من أي موانئ مصرية تشحنون؟" : "Which Egyptian ports do you ship from?",
      a: ar
        ? "نشحن من دمياط، الإسكندرية، الدخيلة، بورسعيد، السخنة، ومطار القاهرة الجوي."
        : "We operate across Damietta, Alexandria, El Dekheila, Port Said, Ain Sokhna, and Cairo International Airport.",
    },
    {
      q: ar ? "كيف أتابع شحنتي؟" : "How do I follow my shipment?",
      a: ar
        ? "من خلال بوابة العميل على الموقع وتحديثات فورية على واتساب في كل مرحلة من المغادرة حتى التسليم."
        : "Through the client portal on our website and real-time WhatsApp updates at every milestone from departure to delivery.",
    },
    {
      q: ar ? "هل يمكن شحن بضائع مبرّدة أو خطرة؟" : "Can you ship refrigerated or dangerous goods?",
      a: ar
        ? "نعم، نوفر حاويات مبرّدة (Reefer) وننسّق شحن البضائع الخطرة (DG) وفق لوائح IMDG وIATA."
        : "Yes, we provide reefer cold-chain containers and handle dangerous goods (DG) under IMDG and IATA regulations.",
    },
  ]

  const modeLabels: Record<TravelMode, { ar: string; en: string }> = {
    sea: { ar: "شحن بحري", en: "Sea freight" },
    air: { ar: "شحن جوي", en: "Air freight" },
    land: { ar: "نقل بري", en: "Land" },
    unsure: { ar: "غير متأكد", en: "Not sure" },
  }

  function handleTrackSubmit(e: FormEvent) {
    e.preventDefault()
    const clean = trackCode.trim()
    if (!clean) {
      router.push(accountHref)
      return
    }
    router.push(role ? `${accountHref}?track=${encodeURIComponent(clean)}` : `/login?callbackUrl=${encodeURIComponent(`/portal?track=${clean}`)}`)
  }

  async function handleQuoteSubmit(e: FormEvent) {
    e.preventDefault()
    setFormError("")
    if (!fullName.trim() || !whatsapp.trim()) {
      setFormError(ar ? "يرجى إدخال الاسم ورقم الواتساب." : "Please enter your name and WhatsApp number.")
      return
    }
    setSubmitting(true)
    try {
      const res = await fetch("/api/quick-quote", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": crypto.randomUUID(),
        },
        body: JSON.stringify({
          fullName: fullName.trim(),
          email: email.trim(),
          from: origin.trim() || "Egypt",
          to: destination.trim() || "International",
          shipmentType: modeLabels[mode].en,
          phone: whatsapp.trim(),
          cargo: cargo.trim(),
        }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data.code || "FAILED")
      }
      setSubmitted(true)
    } catch {
      setFormError(
        ar
          ? "تعذر إرسال الطلب حاليًا. تواصل معنا مباشرة عبر واتساب."
          : "Could not send right now. Please message us directly on WhatsApp."
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      dir={ar ? "rtl" : "ltr"}
      className={`nl-public-home ${internalArabicFont.variable} min-h-screen bg-[#F4F1EA] text-[#141413] antialiased selection:bg-[#C2522B] selection:text-white`}
      style={{ fontFamily: ar ? "var(--font-nl-ar), sans-serif" : "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" }}
    >
      {/* Top Sticky Header */}
      <header className="sticky top-0 z-40 border-b border-[#141413]/10 bg-[#F4F1EA]/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1360px] items-center justify-between gap-4 px-4 sm:px-8">
          <Link href="/" className="shrink-0" aria-label={ar ? "الرئيسية — نايل لينك" : "NileLink Home"}>
            <NileLinkBrandLockup tone="on-light" size="sm" className="nl-public-home-logo" />
          </Link>

          <nav className="hidden items-center gap-7 lg:flex" aria-label={ar ? "التنقل الرئيسي" : "Main navigation"}>
            {navLinks.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="text-sm font-medium text-[#141413]/75 transition-colors hover:text-[#C2522B]"
              >
                {item.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2 sm:gap-3">
            <ThemeModeSelect className="w-[4.5rem] px-1 text-[10px] sm:w-24 sm:px-2 sm:text-xs" />
            {/* Language Switcher */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setLangMenuOpen((v) => !v)}
                aria-label={ar ? "تغيير اللغة" : "Change language"}
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#141413]/15 bg-white/80 px-3 text-xs font-semibold text-[#141413] transition hover:border-[#141413]/35"
              >
                <Globe className="h-3.5 w-3.5 text-[#141413]/70" />
                <span className="uppercase">{locale}</span>
                <ChevronDown className="h-3 w-3 opacity-60" />
              </button>
              {langMenuOpen && (
                <div className="absolute end-0 top-full mt-2 w-40 rounded-2xl border border-[#141413]/10 bg-[#FBF9F5] p-1.5 shadow-xl">
                  {routing.locales.map((code) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => {
                        setLangMenuOpen(false)
                        router.replace(pathname, { locale: code })
                      }}
                      className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-medium transition ${
                        code === locale
                          ? "bg-[#141413] text-white"
                          : "text-[#141413]/80 hover:bg-[#EBE6DC]"
                      }`}
                    >
                      <span>{languageNames[code]}</span>
                      <span className="text-[10px] uppercase opacity-60">{code}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <Link
              href={accountHref}
              className="hidden h-9 items-center rounded-full border border-[#141413]/15 bg-white/80 px-4 text-xs font-semibold text-[#141413] transition hover:border-[#141413]/35 sm:inline-flex"
            >
              {accountLabel}
            </Link>

            <a
              href="#quote"
              className="hidden h-9 items-center gap-1.5 rounded-full bg-[#C2522B] px-4 text-xs font-semibold text-white shadow-sm transition hover:bg-[#A94422] md:inline-flex"
            >
              <span>{ar ? "اطلب عرض سعر" : "Request a quote"}</span>
              <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" />
            </a>

            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label={ar ? "فتح القائمة" : "Open menu"}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#141413] text-white lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Live Status Ticker Strip */}
        <div className="border-t border-white/10 bg-[#121211] px-4 py-1.5 text-[11px] font-medium tracking-wide text-white/70">
          <div className="mx-auto flex max-w-[1360px] flex-wrap items-center justify-between gap-2 sm:px-4">
            <span className="inline-flex items-center gap-2 font-mono" dir="ltr">
              <span className="h-1.5 w-1.5 rounded-full bg-[#D96B38]" />
              NLLU 503080-0 · LBG1 · SEA · DAMIETTA → HAMBURG
            </span>
            <span className="hidden text-white/50 sm:inline">
              {ar ? "دمياط · الإسكندرية · بورسعيد · السخنة · مطار القاهرة" : "Damietta · Alexandria · Port Said · Sokhna · Cairo Airport"}
            </span>
          </div>
        </div>
      </header>

      {/* Mobile Full-Screen Dark Menu Drawer (matching Figma States & overlays) */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex flex-col justify-between bg-[#121211] p-6 text-white lg:hidden">
          <div className="flex items-center justify-between">
            <NileLinkBrandLockup tone="on-dark" size="sm" />
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/15 px-3.5 py-1.5 text-xs font-medium text-white/80"
            >
              <span>{ar ? "إغلاق" : "Close"}</span>
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <nav className="my-auto flex flex-col gap-5 py-8">
            {navLinks.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setMobileMenuOpen(false)}
                className="text-3xl font-semibold tracking-tight text-white transition hover:text-[#D96B38]"
              >
                {item.label}
              </a>
            ))}
            <Link
              href={accountHref}
              onClick={() => setMobileMenuOpen(false)}
              className="text-xl font-medium text-white/75 hover:text-white"
            >
              {accountLabel} →
            </Link>
          </nav>
          <div className="space-y-4">
            <a
              href="#quote"
              onClick={() => setMobileMenuOpen(false)}
              className="flex w-full items-center justify-center gap-2 rounded-full bg-[#D96B38] px-6 py-3.5 text-sm font-semibold text-white"
            >
              <span>{ar ? "اطلب عرض سعر" : "Request a quote"}</span>
              <ArrowRight className="h-4 w-4 rtl:rotate-180" />
            </a>
            <p className="text-center text-xs text-white/50">
              <a href={CONTACT.WHATSAPP} target="_blank" rel="noopener noreferrer" className="underline hover:text-white">
                {ar ? "واتساب" : "WhatsApp"}
              </a>
              {" · "}
              <span dir="ltr">info@nilelinklogistics.com</span>
            </p>
          </div>
        </div>
      )}

      {/* 1. HERO SECTION */}
      <section className="relative isolate flex min-h-[84vh] items-end overflow-hidden bg-[#121211] pb-14 pt-20 text-white sm:pb-20 sm:pt-28">
        <Image
          src="/images/hero-ship-bg.webp"
          alt={ar ? "سفينة حاويات نايل لينك" : "NileLink container vessel"}
          fill
          priority
          sizes="100vw"
          className="-z-20 object-cover object-center"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-10 bg-gradient-to-t from-[#121211] via-[#121211]/65 to-[#121211]/35"
        />
        <div className="mx-auto w-full max-w-[1360px] px-4 sm:px-8">
          <div className="max-w-2xl">
            <p className="mb-4 text-xs font-semibold uppercase tracking-[0.16em] text-[#E68A5C]">
              {ar ? "مصر ← العالم · شحن وتخليص دولي" : "Egypt → World · Freight forwarding"}
            </p>
            <h1 className="text-4xl font-semibold leading-[1.05] tracking-tight text-white sm:text-6xl lg:text-7xl">
              {ar ? "حلقة وصل تجارتك بالعالم." : "Your Link to Global Trade."}
            </h1>
            <p className="mt-3 text-lg font-medium text-[#E8C5B0] sm:text-2xl">
              {ar ? "Your Link to Global Trade." : "حلقة وصل تجارتك بالعالم."}
            </p>
            <p className="mt-5 max-w-xl text-sm leading-relaxed text-white/80 sm:text-base">
              {ar
                ? "شحن بحري وجوي وبري وتخليص جمركي وتسليم من الباب للباب من كل الموانئ المصرية — مع كتابة كل تكلفة في سطر مستقل قبل حركة الشحنة."
                : "Sea, air and land freight, customs clearance and door-to-door delivery from every Egyptian port — with every cost on its own line."}
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <a
                href="#quote"
                className="inline-flex items-center gap-2 rounded-full bg-[#C2522B] px-6 py-3.5 text-sm font-semibold text-white shadow-lg transition hover:bg-[#A94422]"
              >
                <span>{ar ? "اطلب عرض سعر" : "Request a quote"}</span>
                <ArrowRight className="h-4 w-4 rtl:rotate-180" />
              </a>
              <a
                href={CONTACT.WHATSAPP}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/10 px-5 py-3.5 text-sm font-semibold text-white backdrop-blur transition hover:bg-white/20"
              >
                <MessageCircle className="h-4 w-4" />
                <span>{ar ? "تواصل واتساب" : "WhatsApp"}</span>
              </a>
            </div>

            {/* Inline Track Shipment Bar */}
            <form
              onSubmit={handleTrackSubmit}
              className="mt-6 flex max-w-md items-center gap-2 rounded-full border border-white/20 bg-[#141413]/75 p-1.5 backdrop-blur-md"
            >
              <input
                type="text"
                value={trackCode}
                onChange={(e) => setTrackCode(e.target.value)}
                placeholder={ar ? "رقم الحاوية أو بوليصة الشحن" : "Container or B/L number"}
                className="min-w-0 flex-1 bg-transparent px-4 py-2 text-sm text-white placeholder:text-white/50 focus:outline-none"
              />
              <button
                type="submit"
                className="shrink-0 rounded-full bg-[#E07A47] px-5 py-2 text-xs font-bold text-[#141413] transition hover:bg-[#eb8b5b]"
              >
                {ar ? "تتبّع" : "Track"}
              </button>
            </form>
          </div>
        </div>
      </section>

      {/* 2. ABOUT SECTION */}
      <section className="bg-[#F4F1EA] py-16 sm:py-24">
        <div className="mx-auto grid max-w-[1360px] items-center gap-10 px-4 sm:px-8 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#C2522B]">
              {ar ? "من نحن" : "About"}
            </p>
            <h2 className="mt-4 text-3xl font-semibold leading-[1.18] tracking-tight text-[#141413] sm:text-5xl">
              {ar ? (
                <>
                  ننقل بضائعك من مصر بحرًا وجوًا وبرًا —{" "}
                  <span className="text-[#141413]/45">
                    ونكتب كل تكلفة في سطر لوحدها قبل ما الشحنة تتحرك.
                  </span>
                </>
              ) : (
                <>
                  We move cargo out of Egypt by sea, air and land —{" "}
                  <span className="text-[#141413]/45">
                    and we write every cost on its own line before anything moves.
                  </span>
                </>
              )}
            </h2>
          </div>
          <div className="lg:col-span-5">
            <div className="relative aspect-[4/5] overflow-hidden rounded-3xl bg-[#141413] shadow-lg sm:aspect-[4/3] lg:aspect-[4/5]">
              <Image
                src="/images/hero-bg.webp"
                alt={ar ? "ساحة حاويات نايل لينك" : "Container terminal operations"}
                fill
                sizes="(max-width: 1024px) 100vw, 40vw"
                className="object-cover"
              />
            </div>
          </div>
        </div>
      </section>

      {/* 3. SERVICES SECTION ("What we move") */}
      <section id="services" className="border-t border-[#141413]/10 bg-[#F4F1EA] py-16 sm:py-24">
        <div className="mx-auto max-w-[1360px] px-4 sm:px-8">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#C2522B]">
            {ar ? "خدماتنا" : "What we move"}
          </p>
          <h2 className="mt-3 max-w-2xl text-3xl font-semibold tracking-tight text-[#141413] sm:text-5xl">
            {ar ? "كل خدمة تحتاجها شحنتك — عبر جهة تواصل واحدة." : "Every service a shipment needs — one contact."}
          </h2>

          <div className="mt-10 grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
            {services.map((svc) => (
              <article key={svc.index} className="group flex flex-col">
                <div className="relative aspect-[16/11] overflow-hidden rounded-2xl bg-[#141413]/10">
                  <Image
                    src={svc.image}
                    alt={svc.title}
                    fill
                    sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                    className="object-cover transition duration-500 group-hover:scale-105"
                  />
                </div>
                <p className="mt-4 font-mono text-[11px] font-medium text-[#141413]/45">{svc.index}</p>
                <h3 className="mt-1 text-xl font-semibold text-[#141413]">{svc.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-[#141413]/65">{svc.desc}</p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {svc.tags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-full border border-[#141413]/12 bg-white/70 px-2.5 py-0.5 text-[11px] font-medium text-[#141413]/75"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* 4. OUR PROMISE SECTION ("Every cost on its own line.") */}
      <section className="bg-[#EBE6DC] py-16 sm:py-24">
        <div className="mx-auto grid max-w-[1360px] items-center gap-10 px-4 sm:px-8 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#C2522B]">
              {ar ? "وعدنا لك" : "Our promise"}
            </p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight text-[#141413] sm:text-5xl">
              {ar ? "كل تكلفة في سطر لوحدها." : "Every cost on its own line."}
            </h2>
            <p className="mt-3 text-base font-medium text-[#141413]/75">
              {ar
                ? "Every cost on its own line — before cargo moves."
                : "كل تكلفة في سطر لوحدها.. قبل ما الشحنة تتحرك."}
            </p>
            <p className="mt-4 text-sm leading-relaxed text-[#141413]/65 sm:text-base">
              {ar
                ? "الشحن ورسوم الميناء والتخليص والنقل الداخلي كل بند في سطر مستقل — وحتى البنود غير المشمولة تُكتب بوضوح. بلا أي مفاجآت في الميناء."
                : "Freight, port charges, clearance and delivery each get their own line — and what is not included is written down too. No surprises at the port."}
            </p>
          </div>

          <div className="lg:col-span-7">
            <div className="rounded-3xl border border-[#141413]/10 bg-[#F9F7F2] p-6 shadow-sm sm:p-8">
              <div className="flex items-center justify-between border-b border-[#141413]/10 pb-4 text-xs font-semibold">
                <span className="font-mono uppercase tracking-wider text-[#C2522B]" dir="ltr">
                  QUOTE #NL-2026
                </span>
                <span className="text-[#141413]/60">{ar ? "عرض السعر" : "عرض السعر"}</span>
              </div>
              <div className="divide-y divide-[#141413]/10">
                {quoteLines.map((row) => (
                  <div key={row.en} className="flex items-center justify-between gap-4 py-4">
                    <div>
                      <p className="text-sm font-semibold text-[#141413]">{row.ar}</p>
                      <p className="font-mono text-[10px] uppercase tracking-wider text-[#141413]/50">
                        {row.en}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-mono text-xs font-semibold text-[#141413]/75" dir="ltr">
                        EGP ···
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          row.included
                            ? "border border-emerald-600/30 bg-emerald-50 text-emerald-800"
                            : "border border-[#141413]/15 bg-[#EBE6DC] text-[#141413]/65"
                        }`}
                      >
                        {row.included ? (ar ? "مشمول" : "Included") : ar ? "غير مشمول" : "Not included"}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
              <p className="mt-4 border-t border-[#141413]/10 pt-3 text-[11px] text-[#141413]/50">
                {ar
                  ? "صالح لمدة 7 أيام · تُؤكد المبالغ النهائية عند الحجز"
                  : "Valid 7 days · amounts confirmed on booking"}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 5. GLOBAL NETWORK SECTION ("Where we ship") */}
      <section id="network" className="bg-[#121211] py-16 text-white sm:py-24">
        <div className="mx-auto max-w-[1360px] px-4 sm:px-8">
          <div className="grid items-center gap-10 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#E07A47]">
                {ar ? "وجهات الشحن" : "Where we ship"}
              </p>
              <h2 className="mt-3 text-3xl font-semibold tracking-tight text-white sm:text-5xl">
                {ar ? "من مصر إلى كل خطوط التجارة الرئيسية." : "From Egypt to every major trade lane."}
              </h2>
              <p className="mt-4 text-sm text-white/60">
                {ar
                  ? "أمثلة للموانئ الرئيسية — تُؤكد مدد الإبحار بدقة عند كل حجز."
                  : "Example ports shown — transit times confirmed per booking."}
              </p>
            </div>
            <div className="lg:col-span-7">
              <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-[#181816] p-6 sm:p-10">
                <svg viewBox="0 0 600 260" className="h-auto w-full" aria-hidden="true">
                  <defs>
                    <radialGradient id="egyptGlow" cx="50%" cy="50%" r="50%">
                      <stop offset="0%" stopColor="#D96B38" stopOpacity="0.65" />
                      <stop offset="100%" stopColor="#D96B38" stopOpacity="0" />
                    </radialGradient>
                  </defs>
                  {/* Subtle dotted grid */}
                  <g fill="rgba(255,255,255,0.08)">
                    {Array.from({ length: 15 }).map((_, r) =>
                      Array.from({ length: 28 }).map((__, c) => (
                        <circle key={`${r}-${c}`} cx={20 + c * 21} cy={18 + r * 17} r="1" />
                      ))
                    )}
                  </g>
                  {/* Trade lane arcs from Egypt (330, 128) */}
                  <path d="M330 128 Q265 60 220 75" stroke="#D96B38" strokeWidth="1.5" fill="none" strokeDasharray="3 4" opacity="0.85" />
                  <path d="M330 128 Q370 110 405 140" stroke="#D96B38" strokeWidth="1.5" fill="none" strokeDasharray="3 4" opacity="0.85" />
                  <path d="M330 128 Q435 70 530 105" stroke="#D96B38" strokeWidth="1.5" fill="none" strokeDasharray="3 4" opacity="0.85" />
                  <path d="M330 128 Q220 165 110 115" stroke="#D96B38" strokeWidth="1.5" fill="none" strokeDasharray="3 4" opacity="0.7" />
                  <path d="M330 128 Q345 180 355 215" stroke="#D96B38" strokeWidth="1.5" fill="none" strokeDasharray="3 4" opacity="0.7" />
                  {/* Origin glow */}
                  <circle cx="330" cy="128" r="28" fill="url(#egyptGlow)" />
                  <circle cx="330" cy="128" r="5" fill="#E07A47" />
                  {/* Destination port nodes */}
                  <circle cx="220" cy="75" r="3.5" fill="#F4F1EA" />
                  <circle cx="405" cy="140" r="3.5" fill="#F4F1EA" />
                  <circle cx="530" cy="105" r="3.5" fill="#F4F1EA" />
                  <circle cx="110" cy="115" r="3.5" fill="#F4F1EA" />
                  <circle cx="355" cy="215" r="3.5" fill="#F4F1EA" />
                </svg>
              </div>
            </div>
          </div>

          <div className="mt-12 grid grid-cols-2 gap-8 border-t border-white/10 pt-10 lg:grid-cols-4">
            {regions.map((region) => (
              <div key={region.name}>
                <h3 className="text-lg font-semibold text-white">{region.name}</h3>
                <p className="mt-2 text-xs leading-relaxed text-white/55 sm:text-sm">{region.ports}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 6. INDUSTRIES SECTION ("Cargo we move every week.") */}
      <section className="bg-[#F4F1EA] py-16 sm:py-24">
        <div className="mx-auto max-w-[1360px] px-4 sm:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#C2522B]">
                {ar ? "القطاعات" : "Industries"}
              </p>
              <h2 className="mt-3 text-3xl font-semibold tracking-tight text-[#141413] sm:text-5xl">
                {ar ? "بضائع ننقلها كل أسبوع." : "Cargo we move every week."}
              </h2>
            </div>
            <p className="text-xs font-medium text-[#141413]/50">
              {ar ? "اسحب أو مرّر ←" : "Drag or scroll →"}
            </p>
          </div>

          <div className="mt-8 flex snap-x snap-mandatory gap-5 overflow-x-auto pb-4 lg:grid lg:grid-cols-4 lg:overflow-visible">
            {industries.map((item) => (
              <article
                key={item.title}
                className="relative flex aspect-[3/4] min-w-[260px] snap-start flex-col justify-end overflow-hidden rounded-3xl bg-[#141413] p-5 text-white lg:min-w-0"
              >
                <Image
                  src={item.image}
                  alt={item.title}
                  fill
                  sizes="(max-width: 1024px) 280px, 25vw"
                  className="object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#121211]/90 via-[#121211]/35 to-transparent" />
                <div className="relative z-10">
                  <h3 className="text-lg font-semibold leading-snug">{item.title}</h3>
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {item.tags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-full border border-white/25 bg-black/45 px-2.5 py-0.5 text-[10px] font-medium text-white/90 backdrop-blur"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* 7. SHIPMENT TRACKING SECTION ("Track every move.") */}
      <section id="tracking" className="bg-[#EBE6DC] py-16 sm:py-24">
        <div className="mx-auto grid max-w-[1360px] items-center gap-10 px-4 sm:px-8 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#C2522B]">
              {ar ? "تتبع الشحنات" : "Shipment tracking"}
            </p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight text-[#141413] sm:text-5xl">
              {ar ? "تابع كل حركة." : "Track every move."}
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-[#141413]/70 sm:text-base">
              {ar
                ? "كل مرحلة — المغادرة، في البحر، الوصول، التخليص، التسليم — مباشرة على الموقع وعلى واتساب."
                : "Every milestone — departure, at sea, arrival, clearance, delivery — on the website and on WhatsApp."}
            </p>
            <ul className="mt-6 space-y-3.5 text-sm font-medium text-[#141413]/85">
              <li className="flex items-center gap-3">
                <span className="grid h-8 w-8 place-items-center rounded-full bg-white text-[#C2522B] shadow-xs">
                  <Package className="h-4 w-4" />
                </span>
                <span>{ar ? "حالة لحظية لكل حاوية" : "Live status for every container"}</span>
              </li>
              <li className="flex items-center gap-3">
                <span className="grid h-8 w-8 place-items-center rounded-full bg-white text-[#C2522B] shadow-xs">
                  <MessageCircle className="h-4 w-4" />
                </span>
                <span>{ar ? "تحديثات فورية على واتساب" : "Updates on WhatsApp"}</span>
              </li>
              <li className="flex items-center gap-3">
                <span className="grid h-8 w-8 place-items-center rounded-full bg-white text-[#C2522B] shadow-xs">
                  <FileText className="h-4 w-4" />
                </span>
                <span>{ar ? "كل المستندات في مكان واحد" : "Documents in one place"}</span>
              </li>
            </ul>
          </div>

          <div className="space-y-4 lg:col-span-7">
            {/* Notification Preview Card */}
            <div className="flex items-center gap-3.5 rounded-2xl border border-[#141413]/10 bg-[#F9F7F2] p-4 shadow-sm">
              <Image
                src="/brand/nilelink/logos/mark-primary.svg"
                alt=""
                width={36}
                height={36}
                className="h-9 w-9 shrink-0 rounded-lg"
              />
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-medium text-[#141413]/50">
                  {ar ? "نايل لينك لوجستيكس · الآن" : "Nile Link Logistics · now"}
                </p>
                <p className="text-sm font-semibold text-[#141413]">
                  {ar ? "وصلت شحنتك إلى ميناء شنغهاي" : "Your shipment has arrived at Shanghai Port"}
                </p>
              </div>
            </div>

            {/* Live Milestone Card */}
            <div className="rounded-3xl border border-[#141413]/10 bg-[#F9F7F2] p-6 shadow-sm sm:p-7">
              <div className="flex items-center justify-between gap-2 border-b border-[#141413]/10 pb-4">
                <span className="font-mono text-xs font-bold text-[#141413]" dir="ltr">
                  NLLU 503080-0
                </span>
                <span className="rounded-full bg-[#141413] px-3 py-1 font-mono text-[10px] font-semibold text-white">
                  SEA · FCL
                </span>
              </div>
              <ol className="mt-5 space-y-4">
                {[
                  {
                    title: ar ? "تمت المغادرة" : "Departed",
                    sub: ar ? "ميناء الإسكندرية" : "Alexandria Port",
                    state: "done",
                  },
                  {
                    title: ar ? "في البحر" : "At sea",
                    sub: ar ? "قيد الإبحار" : "In transit",
                    state: "done",
                  },
                  {
                    title: ar ? "وصلت الميناء" : "Arrived at port",
                    sub: ar ? "ميناء الوصول — شنغهاي" : "Shanghai Port",
                    state: "active",
                  },
                  {
                    title: ar ? "التسليم" : "Delivery",
                    sub: ar ? "متوقع بعد التخليص" : "Expected after clearance",
                    state: "pending",
                  },
                ].map((step) => (
                  <li key={step.title} className="flex items-start gap-3.5">
                    <span
                      className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-bold ${
                        step.state === "done"
                          ? "bg-[#141413] text-white"
                          : step.state === "active"
                            ? "bg-[#C2522B] text-white ring-4 ring-[#C2522B]/20"
                            : "border border-[#141413]/25 bg-white text-transparent"
                      }`}
                    >
                      {step.state === "done" ? <Check className="h-3.5 w-3.5" /> : "•"}
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-[#141413]">{step.title}</p>
                      <p className="text-xs text-[#141413]/55">{step.sub}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      </section>

      {/* 8. WHY NILE LINK (METRICS) */}
      <section className="bg-[#F4F1EA] py-16 sm:py-24">
        <div className="mx-auto max-w-[1360px] px-4 sm:px-8">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#C2522B]">
            {ar ? "لماذا نايل لينك" : "Why Nile Link"}
          </p>
          <h2 className="mt-3 max-w-2xl text-3xl font-semibold tracking-tight text-[#141413] sm:text-5xl">
            {ar ? "الجسر الذي يربط كل خطوة في شحنتك." : "The bridge that holds the shipment together."}
          </h2>

          <div className="mt-12 grid grid-cols-2 gap-8 lg:grid-cols-4">
            {[
              { value: "6", label: ar ? "موانئ ومنافذ مصرية" : "Egyptian gateways" },
              { value: "6", label: ar ? "خطوط خدمات متكاملة" : "Service lines" },
              { value: "7", label: ar ? "لغات متاحة" : "Languages" },
              { value: "24/7", label: ar ? "تتبع مباشر" : "Live tracking" },
            ].map((stat) => (
              <div key={stat.label} className="border-t border-[#141413]/20 pt-5">
                <p className="font-mono text-4xl font-semibold tracking-tight text-[#141413] sm:text-5xl" dir="ltr">
                  {stat.value}
                </p>
                <p className="mt-2 text-xs font-medium text-[#141413]/65 sm:text-sm">{stat.label}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 9. INSIGHTS ("Notes from the port.") */}
      <section id="insights" className="bg-[#EBE6DC] py-16 sm:py-24">
        <div className="mx-auto max-w-[1360px] px-4 sm:px-8">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#C2522B]">
            {ar ? "أدلة ومقالات" : "Insights"}
          </p>
          <h2 className="mt-3 text-3xl font-semibold tracking-tight text-[#141413] sm:text-5xl">
            {ar ? "ملاحظات من الميناء." : "Notes from the port."}
          </h2>
          <p className="mt-3 max-w-xl text-sm text-[#141413]/65 sm:text-base">
            {ar
              ? "أدلة مبسّطة حول عروض الأسعار، الحاويات، التخليص الجمركي، وشروط Incoterms."
              : "Plain-language guides on quotes, containers, customs and Incoterms."}
          </p>

          <div className="mt-10 grid gap-8 md:grid-cols-3">
            {insights.map((post) => (
              <article key={post.title} className="group flex flex-col">
                <div className="relative aspect-[16/10] overflow-hidden rounded-2xl bg-[#141413]/10">
                  <Image
                    src={post.image}
                    alt={post.title}
                    fill
                    sizes="(max-width: 768px) 100vw, 33vw"
                    className="object-cover transition duration-500 group-hover:scale-105"
                  />
                </div>
                <p className="mt-4 text-[11px] font-semibold uppercase tracking-wider text-[#C2522B]">
                  {post.category} <span className="text-[#141413]/40">· {post.readTime}</span>
                </p>
                <h3 className="mt-1.5 text-lg font-semibold leading-snug text-[#141413]">
                  {post.title}
                </h3>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* 10. FAQ ("Questions before you ship.") */}
      <section className="bg-[#F4F1EA] py-16 sm:py-24">
        <div className="mx-auto grid max-w-[1360px] gap-10 px-4 sm:px-8 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#C2522B]">FAQ</p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight text-[#141413] sm:text-5xl">
              {ar ? "أسئلة قبل ما تشحن." : "Questions before you ship."}
            </h2>
            <p className="mt-4 text-sm text-[#141413]/65">
              {ar ? "لسه عندك استفسار؟ " : "Still unsure? "}
              <a href={CONTACT.WHATSAPP} target="_blank" rel="noopener noreferrer" className="font-semibold text-[#C2522B] underline hover:text-[#141413]">
                {ar ? "تواصل معنا على واتساب" : "Chat with us on WhatsApp"}
              </a>
            </p>
          </div>
          <div className="divide-y divide-[#141413]/15 border-y border-[#141413]/15 lg:col-span-7">
            {faqs.map((item, idx) => {
              const isOpen = openFaq === idx
              return (
                <div key={item.q} className="py-5">
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                    aria-expanded={isOpen}
                    className="flex w-full items-center justify-between gap-4 text-start text-base font-semibold text-[#141413]"
                  >
                    <span>{item.q}</span>
                    {isOpen ? (
                      <Minus className="h-4 w-4 shrink-0 text-[#C2522B]" />
                    ) : (
                      <Plus className="h-4 w-4 shrink-0 text-[#141413]/50" />
                    )}
                  </button>
                  {isOpen && (
                    <p className="mt-3 text-sm leading-relaxed text-[#141413]/70">{item.a}</p>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      </section>

      {/* 11. REQUEST A QUOTE SECTION ("Get an itemised quote.") */}
      <section id="quote" className="bg-[#121211] py-16 text-white sm:py-24">
        <div className="mx-auto grid max-w-[1360px] items-start gap-12 px-4 sm:px-8 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#E07A47]">
              {ar ? "اطلب عرض سعر" : "Request a quote"}
            </p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight text-white sm:text-5xl">
              {ar ? "احصل على عرض سعر مفصّل." : "Get an itemised quote."}
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-white/65 sm:text-base">
              {ar
                ? "نرد خلال 4 ساعات عمل بعرض سعر مفصّل بندًا ببند — عبر واتساب والبريد الإلكتروني."
                : "We reply within 4 working hours with an itemised quote — on WhatsApp and by email."}
            </p>

            <div className="mt-8 divide-y divide-white/10 border-y border-white/10">
              <a
                href={CONTACT.WHATSAPP}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-4 py-4 transition hover:text-[#E07A47]"
              >
                <MessageCircle className="h-4 w-4 shrink-0 text-[#E07A47]" />
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-white/45">
                    {ar ? "واتساب" : "WHATSAPP"}
                  </p>
                  <p className="text-sm font-medium underline decoration-white/30 underline-offset-4">
                    {ar ? "ابدأ محادثة واتساب ←" : "Start WhatsApp chat →"}
                  </p>
                </div>
              </a>
              <a
                href={`mailto:${CONTACT.EMAIL}`}
                className="flex items-center gap-4 py-4 transition hover:text-[#E07A47]"
              >
                <Mail className="h-4 w-4 shrink-0 text-[#E07A47]" />
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-white/45">EMAIL</p>
                  <p className="text-sm font-medium" dir="ltr">info@nilelinklogistics.com</p>
                </div>
              </a>
              <div className="flex items-center gap-4 py-4">
                <Globe className="h-4 w-4 shrink-0 text-[#E07A47]" />
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-white/45">WEBSITE</p>
                  <p className="text-sm font-medium" dir="ltr">nilelinklogistics.com</p>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7">
            <div className="rounded-3xl bg-[#F4F1EA] p-6 text-[#141413] shadow-2xl sm:p-9">
              {submitted ? (
                <div className="py-8">
                  <span className="inline-grid h-11 w-11 place-items-center rounded-full bg-emerald-700 text-white">
                    <Check className="h-5 w-5" />
                  </span>
                  <h3 className="mt-5 text-2xl font-semibold text-[#141413]">
                    {ar ? "تم إرسال طلبك." : "Request sent."}
                  </h3>
                  <p className="mt-2 max-w-md text-sm text-[#141413]/70">
                    {ar
                      ? "نرد خلال 4 ساعات عمل بعرض سعر مفصّل عبر واتساب والبريد الإلكتروني."
                      : "We reply within 4 working hours with an itemised quote — on WhatsApp and by email."}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSubmitted(false)
                      setFullName("")
                      setEmail("")
                      setWhatsapp("")
                      setOrigin("")
                      setDestination("")
                      setCargo("")
                    }}
                    className="mt-6 rounded-full border border-[#141413]/20 px-5 py-2 text-xs font-semibold text-[#141413] transition hover:bg-[#141413] hover:text-white"
                  >
                    {ar ? "طلب جديد" : "New request"}
                  </button>
                </div>
              ) : (
                <form onSubmit={handleQuoteSubmit} className="space-y-5">
                  <h3 className="text-2xl font-semibold tracking-tight text-[#141413]">
                    {ar ? "احكِ لنا عن شحنتك." : "Tell us about your shipment."}
                  </h3>

                  <div>
                    <p className="mb-2 text-xs font-medium text-[#141413]/70">
                      {ar ? "كيف تفضّل شحنها؟" : "How should it travel?"}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {(["sea", "air", "land", "unsure"] as TravelMode[]).map((key) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setMode(key)}
                          className={`rounded-full px-4 py-2 text-xs font-semibold transition ${
                            mode === key
                              ? "bg-[#141413] text-white"
                              : "border border-[#141413]/15 bg-white text-[#141413]/80 hover:border-[#141413]/40"
                          }`}
                        >
                          {ar ? modeLabels[key].ar : modeLabels[key].en}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="block">
                      <span className="flex items-center justify-between text-xs font-semibold text-[#141413]">
                        <span>{ar ? "الاسم الكامل" : "Full name"}</span>
                        <span className="text-[10px] font-normal text-[#141413]/45">{ar ? "مطلوب" : "Required"}</span>
                      </span>
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder={ar ? "اسمك الكامل" : "Your name"}
                        className="mt-1.5 w-full rounded-xl border border-[#141413]/15 bg-white px-3.5 py-2.5 text-sm text-[#141413] placeholder:text-[#141413]/35 focus:border-[#C2522B] focus:outline-none"
                      />
                    </label>
                    <label className="block">
                      <span className="flex items-center justify-between text-xs font-semibold text-[#141413]">
                        <span>{ar ? "رقم الواتساب" : "WhatsApp number"}</span>
                        <span className="text-[10px] font-normal text-[#141413]/45">{ar ? "مطلوب" : "Required"}</span>
                      </span>
                      <input
                        type="tel"
                        required
                        value={whatsapp}
                        onChange={(e) => setWhatsapp(e.target.value)}
                        placeholder="+20 100 000 0000"
                        dir="ltr"
                        className="mt-1.5 w-full rounded-xl border border-[#141413]/15 bg-white px-3.5 py-2.5 text-sm text-[#141413] placeholder:text-[#141413]/35 focus:border-[#C2522B] focus:outline-none"
                      />
                    </label>
                  </div>

                  <label className="block">
                    <span className="flex items-center justify-between text-xs font-semibold text-[#141413]">
                      <span>{ar ? "البريد الإلكتروني" : "Email address"}</span>
                      <span className="text-[10px] font-normal text-[#141413]/45">{ar ? "مطلوب" : "Required"}</span>
                    </span>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@company.com"
                      dir="ltr"
                      className="mt-1.5 w-full rounded-xl border border-[#141413]/15 bg-white px-3.5 py-2.5 text-sm text-[#141413] placeholder:text-[#141413]/35 focus:border-[#C2522B] focus:outline-none"
                    />
                  </label>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="block">
                      <span className="text-xs font-semibold text-[#141413]">
                        {ar ? "مدينة / ميناء الشحن" : "Origin city / port"}
                      </span>
                      <input
                        type="text"
                        value={origin}
                        onChange={(e) => setOrigin(e.target.value)}
                        placeholder={ar ? "مثال: العاشر من رمضان / دمياط" : "e.g. 10th of Ramadan"}
                        className="mt-1.5 w-full rounded-xl border border-[#141413]/15 bg-white px-3.5 py-2.5 text-sm text-[#141413] placeholder:text-[#141413]/35 focus:border-[#C2522B] focus:outline-none"
                      />
                    </label>
                    <label className="block">
                      <span className="text-xs font-semibold text-[#141413]">
                        {ar ? "مدينة / ميناء الوصول" : "Destination city / port"}
                      </span>
                      <input
                        type="text"
                        value={destination}
                        onChange={(e) => setDestination(e.target.value)}
                        placeholder={ar ? "مثال: هامبورج / جدة" : "e.g. Hamburg"}
                        className="mt-1.5 w-full rounded-xl border border-[#141413]/15 bg-white px-3.5 py-2.5 text-sm text-[#141413] placeholder:text-[#141413]/35 focus:border-[#C2522B] focus:outline-none"
                      />
                    </label>
                  </div>

                  <label className="block">
                    <span className="text-xs font-semibold text-[#141413]">
                      {ar ? "ماذا تشحن؟" : "What are you shipping?"}
                    </span>
                    <textarea
                      rows={3}
                      value={cargo}
                      onChange={(e) => setCargo(e.target.value)}
                      placeholder={ar ? "نوع البضاعة، الكمية، الوزن أو الحجم" : "Goods, quantity, weight or volume"}
                      className="mt-1.5 w-full rounded-xl border border-[#141413]/15 bg-white px-3.5 py-2.5 text-sm text-[#141413] placeholder:text-[#141413]/35 focus:border-[#C2522B] focus:outline-none"
                    />
                  </label>

                  {formError && <p className="text-xs font-medium text-[#C2522B]">{formError}</p>}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="flex w-full items-center justify-center gap-2 rounded-full bg-[#B54B27] px-6 py-3.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#9C3E1E] disabled:opacity-60"
                  >
                    <span>
                      {submitting
                        ? ar ? "جاري الإرسال..." : "Sending..."
                        : ar ? "إرسال الطلب" : "Send request"}
                    </span>
                    <ArrowRight className="h-4 w-4 rtl:rotate-180" />
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 12. DARK FOOTER ("Let's move your cargo.") */}
      <footer className="border-t border-white/10 bg-[#121211] pb-10 pt-16 text-white">
        <div className="mx-auto max-w-[1360px] px-4 sm:px-8">
          <div className="grid gap-12 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <h2 className="text-4xl font-semibold tracking-tight text-white sm:text-5xl">
                {ar ? "لنحرّك شحنتك." : "Let’s move your cargo."}
              </h2>
              <p className="mt-3 text-sm text-white/55">
                {ar ? "حلقة وصل تجارتك بالعالم." : "Your Link to Global Trade."}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 lg:col-span-7">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#E07A47]">
                  {ar ? "الخدمات" : "SERVICES"}
                </p>
                <ul className="mt-4 space-y-2.5 text-sm text-white/75">
                  <li><a href="#services" className="hover:text-white">{ar ? "الشحن البحري" : "Sea freight"}</a></li>
                  <li><a href="#services" className="hover:text-white">{ar ? "الشحن الجوي" : "Air freight"}</a></li>
                  <li><a href="#services" className="hover:text-white">{ar ? "النقل البري" : "Land transportation"}</a></li>
                  <li><a href="#services" className="hover:text-white">{ar ? "التخليص الجمركي" : "Customs clearance"}</a></li>
                  <li><a href="#services" className="hover:text-white">{ar ? "من الباب للباب" : "Door-to-door"}</a></li>
                </ul>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#E07A47]">
                  {ar ? "الشركة" : "COMPANY"}
                </p>
                <ul className="mt-4 space-y-2.5 text-sm text-white/75">
                  <li><a href="#network" className="hover:text-white">{ar ? "الشبكة العالمية" : "Global network"}</a></li>
                  <li><Link href="/about" className="hover:text-white">{ar ? "من نحن" : "About"}</Link></li>
                  <li><a href="#tracking" className="hover:text-white">{ar ? "تتبع شحنة" : "Track a shipment"}</a></li>
                  <li><a href="#insights" className="hover:text-white">{ar ? "أدلة الشحن" : "Insights"}</a></li>
                </ul>
              </div>
              <div className="col-span-2 sm:col-span-1">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#E07A47]">
                  {ar ? "التواصل" : "CONTACT"}
                </p>
                <ul className="mt-4 space-y-2.5 text-sm text-white/75">
                  <li>
                    <a href={CONTACT.WHATSAPP} target="_blank" rel="noopener noreferrer" className="hover:text-white">
                      {ar ? "واتساب" : "WhatsApp"}
                    </a>
                  </li>
                  <li dir="ltr"><a href={`mailto:${CONTACT.EMAIL}`} className="hover:text-white">info@nilelinklogistics.com</a></li>
                  <li dir="ltr"><a href="https://nilelinklogistics.com" className="hover:text-white">nilelinklogistics.com</a></li>
                  <li className="leading-relaxed"><a href={CONTACT.MAPS} target="_blank" rel="noopener noreferrer" className="hover:text-white">{footer("address")}</a></li>
                </ul>
              </div>
            </div>
          </div>

          <div className="mt-14 flex flex-wrap items-center justify-between gap-4 border-t border-white/10 pt-6 text-xs text-white/50">
            <div className="flex flex-wrap items-center gap-4">
              <NileLinkBrandLockup tone="on-dark" size="sm" />
              <span>© 2026 Nile Link Logistics</span>
            </div>
            <button
              type="button"
              onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
              className="inline-flex items-center gap-1.5 text-white/70 transition hover:text-white"
            >
              <span>{ar ? "العودة للأعلى" : "Back to top"}</span>
              <ArrowUp className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </footer>
    </div>
  )
}
