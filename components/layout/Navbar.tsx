"use client"

import { useState, useEffect } from "react"
import { motion, AnimatePresence } from "framer-motion"
import { useTranslations, useLocale } from "next-intl"
import { Menu, X, ChevronDown, Phone, Mail, Globe, Moon, Sun } from "lucide-react"
import { useTheme } from "@/components/layout/ThemeProvider"
import { Container } from "@/components/ui/Container"
import { Button } from "@/components/ui/Button"
import { Link, usePathname } from "@/navigation"
import Image from "next/image"
import logoImg from "@/public/images/logo.png"
import {PublicSiteHeader} from "@/components/public-brand/PublicHomeHero"
import {isBrandedPublicPath} from "@/lib/public/routes"
import { EmailLink } from "@/components/ui/EmailLink"
import { AuthNavActions } from "@/components/auth/AuthNavActions"
import { cn } from "@/lib/utils"

const navItems = [
  { href: "/", label: "nav.home" },
  { href: "/about", label: "nav.about" },
  {
    href: "/services",
    label: "nav.services",
    children: [
      { href: "/services#sea-freight", label: "nav.seaFreight" },
      { href: "/services#air-freight", label: "nav.airFreight" },
      { href: "/services#road-freight", label: "nav.roadFreight" },
      { href: "/services#customs-clearance", label: "nav.customsClearance" },
      { href: "/services#warehousing", label: "nav.warehousing" },
      { href: "/services#specialized", label: "nav.specialized" },
    ],
  },
  { href: "/request-quote", label: "nav.requestQuote" },
  { href: "/contact", label: "nav.contact" },
]

const languages = [
  { code: "en", label: "English", dir: "ltr" },
  { code: "ar", label: "العربية", dir: "rtl" },
  { code: "fr", label: "Français", dir: "ltr" },
  { code: "de", label: "Deutsch", dir: "ltr" },
  { code: "it", label: "Italiano", dir: "ltr" },
  { code: "zh", label: "中文", dir: "ltr" },
  { code: "bg", label: "Български", dir: "ltr" },
]

export function Navbar() {
  const t = useTranslations()
  const locale = useLocale()
  const pathname = usePathname()
  const { theme, setTheme } = useTheme()
  const [mounted, setMounted] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [dropdownOpen, setDropdownOpen] = useState<string | null>(null)
  const [langOpen, setLangOpen] = useState(false)

  useEffect(() => {
    setMounted(true)
    const handleScroll = () => setScrolled(window.scrollY > 20)
    window.addEventListener("scroll", handleScroll)
    return () => window.removeEventListener("scroll", handleScroll)
  }, [])

  const currentLang = languages.find((l) => l.code === locale) || languages[0]

  // Suppress public website navbar on Client Portal and Admin Portal routes
  const isPortalOrAdmin =
    pathname?.startsWith("/portal") ||
    pathname?.startsWith("/admin") ||
    pathname?.includes("/portal") ||
    pathname?.includes("/admin")

  if (
    isPortalOrAdmin ||
    ["/login", "/register", "/forgot-password", "/reset-password", "/verify-email"].includes(pathname) ||
    (pathname === "/" && (locale === "ar" || locale === "en"))
  ) {
    return null
  }

  if ((locale === "ar" || locale === "en") && isBrandedPublicPath(pathname)) return <PublicSiteHeader locale={locale}/>

  return (
    <header
      className={cn(
        "fixed top-0 right-0 left-0 z-50 transition-all duration-300",
        scrolled
          ? "bg-white shadow-premium backdrop-blur-xl dark:bg-site-dark"
          : "bg-white shadow-sm dark:bg-site-dark"
      )}
    >
      <div className="hidden border-b border-white/10 bg-site-dark text-sm text-white/80 md:block dark:border-secondary-800">
        <Container className="flex items-center justify-between py-2">
          <div className="flex items-center gap-6">
            <a href="tel:+20572222008" className="flex items-center gap-1.5 transition-colors hover:text-white">
              <Phone className="h-3.5 w-3.5" />
              <span dir="ltr">+20 57 222 2008</span>
            </a>
            <EmailLink className="flex items-center gap-1.5 transition-colors hover:text-white">
              <Mail className="h-3.5 w-3.5" />
              info@nilelinklogistics.com
            </EmailLink>
          </div>
        </Container>
      </div>

      <nav className="border-b border-transparent">
        <Container className="flex h-16 items-center justify-between md:h-20">
          <Link href="/" className="flex shrink-0 items-center gap-1 rounded-xl sm:gap-1.5 transition-transform hover:scale-[1.02] dark:bg-white dark:px-2 dark:py-1 dark:shadow-sm" dir="ltr">
            <div className="relative h-[52px] w-[52px] sm:h-[56px] sm:w-[56px] shrink-0 translate-y-[5px] dark:h-9 dark:sm:h-10 dark:translate-y-[2px]">
              <Image
                src={logoImg}
                alt="NileLink Logistics"
                fill
                sizes="60px"
                priority
                className="object-contain"
              />
            </div>
            <span className="flex flex-col justify-center whitespace-nowrap leading-none">
              <span
                className="text-sm font-bold tracking-wide text-secondary-900 dark:text-secondary-900 sm:text-base"
              >
                Nile Link
              </span>
              <span
                className="my-0.5 border-t w-full border-primary-500"
              />
              <span
                className="flex w-full justify-between text-[9px] font-semibold uppercase text-secondary-600 dark:text-secondary-600 sm:text-[10px]"
              >
                {"LOGISTICS".split("").map((l, i) => (
                  <span key={i}>{l}</span>
                ))}
              </span>
            </span>
          </Link>

          <div className="hidden items-center gap-1 lg:flex">
            {navItems.map((item) => (
              <div
                key={item.href}
                className="relative"
                onMouseEnter={() => setDropdownOpen(item.href)}
                onMouseLeave={() => setDropdownOpen(null)}
              >
                <Link
                  href={item.href}
                  className={cn(
                    "flex items-center gap-1 rounded-lg px-4 py-2 text-sm font-medium transition-colors",
                    pathname === item.href || (pathname.startsWith(item.href) && item.href !== "/")
                      ? "text-primary-500"
                      : "text-secondary-600 hover:bg-secondary-100 hover:text-secondary-900 dark:text-secondary-400 dark:hover:bg-secondary-800 dark:hover:text-white"
                  )}
                >
                  {t(item.label)}
                  {item.children && (
                    <ChevronDown
                      className={cn(
                        "h-3.5 w-3.5 transition-transform",
                        dropdownOpen === item.href && "rotate-180"
                      )}
                    />
                  )}
                </Link>
                {item.children && dropdownOpen === item.href && (
                  <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 8 }}
                    transition={{ duration: 0.15 }}
                    className="absolute top-full left-0 mt-1 w-56 rounded-xl border border-secondary-200 bg-white p-2 shadow-premium-lg dark:border-secondary-700 dark:bg-secondary-800"
                  >
                    {item.children.map((child) => (
                      <Link
                        key={child.href}
                        href={child.href}
                        className="block rounded-lg px-3 py-2 text-sm text-secondary-600 transition-colors hover:bg-primary-50 hover:text-primary-600 dark:text-secondary-400 dark:hover:bg-primary-900/20 dark:hover:text-primary-400"
                      >
                        {t(child.label)}
                      </Link>
                    ))}
                  </motion.div>
                )}
              </div>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <div className="relative hidden md:block">
              <button
                suppressHydrationWarning
                onClick={() => setLangOpen(!langOpen)}
                className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors text-secondary-600 hover:bg-secondary-100 dark:text-secondary-400 dark:hover:bg-secondary-800"
              >
                <Globe className="h-4 w-4" />
                {currentLang.label}
                <ChevronDown
                  className={cn(
                    "h-3 w-3 transition-transform",
                    langOpen && "rotate-180"
                  )}
                />
              </button>
              <AnimatePresence>
                {langOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 8 }}
                    className="absolute top-full right-0 mt-1 w-40 rounded-xl border border-secondary-200 bg-white p-1 shadow-premium-lg dark:border-secondary-700 dark:bg-secondary-800"
                  >
                    {languages.map((lang) => (
                      <Link
                        key={lang.code}
                        href={pathname}
                        locale={lang.code}
                        className={cn(
                          "block rounded-lg px-3 py-2 text-sm transition-colors",
                          locale === lang.code
                            ? "bg-primary-50 text-primary-600 dark:bg-primary-900/20 dark:text-primary-400"
                            : "text-secondary-600 hover:bg-secondary-50 dark:text-secondary-400 dark:hover:bg-secondary-700"
                        )}
                        onClick={() => setLangOpen(false)}
                      >
                        {lang.label}
                      </Link>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {mounted && (
              <button
                suppressHydrationWarning
                onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
                className="rounded-lg p-2 transition-colors text-secondary-600 hover:bg-secondary-100 dark:text-secondary-400 dark:hover:bg-secondary-800"
                aria-label="Toggle theme"
              >
                {theme === "dark" ? (
                  <Sun className="h-4 w-4" />
                ) : (
                  <Moon className="h-4 w-4" />
                )}
              </button>
            )}

            <AuthNavActions scrolled={scrolled} />

            <Link href="/request-quote" className="hidden xl:block">
              <Button size="sm" className="rounded-lg">
                {t("navbar.getQuote")}
              </Button>
            </Link>

            <button
              suppressHydrationWarning
              onClick={() => setMobileOpen(!mobileOpen)}
              className="rounded-lg p-2 lg:hidden text-secondary-600 dark:text-secondary-400"
              aria-label="Toggle menu"
            >
              {mobileOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
            </button>
          </div>
        </Container>
      </nav>

      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden border-t border-secondary-200 bg-white dark:border-secondary-700 dark:bg-site-dark lg:hidden"
          >
            <Container className="py-4">
              <div className="flex flex-col gap-1">
                {navItems.map((item) => (
                  <div key={item.href}>
                    <Link
                      href={item.href}
                      className="block rounded-lg px-3 py-2.5 text-sm font-medium text-secondary-700 transition-colors hover:bg-primary-50 hover:text-primary-600 dark:text-secondary-300 dark:hover:bg-primary-900/20 dark:hover:text-primary-400"
                      onClick={() => setMobileOpen(false)}
                    >
                      {t(item.label)}
                    </Link>
                    {item.children && (
                      <div className="ml-4 flex flex-col border-l-2 border-secondary-200 pl-4 dark:border-secondary-700">
                        {item.children.map((child) => (
                          <Link
                            key={child.href}
                            href={child.href}
                            className="block rounded-lg px-3 py-2 text-sm text-secondary-500 transition-colors hover:text-primary-600 dark:text-secondary-400 dark:hover:text-primary-400"
                            onClick={() => setMobileOpen(false)}
                          >
                            {t(child.label)}
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
              <div className="mt-4 flex flex-col gap-3 border-t border-secondary-200 pt-4 dark:border-secondary-700">
                <AuthNavActions isMobile onMobileClick={() => setMobileOpen(false)} />
                <Link href="/request-quote" onClick={() => setMobileOpen(false)}>
                  <Button className="w-full">{t("navbar.getQuote")}</Button>
                </Link>
                <div className="mt-3 flex flex-wrap gap-2">
                  {languages.map((lang) => (
                    <Link
                      key={lang.code}
                      href={pathname}
                      locale={lang.code}
                      className={cn(
                        "rounded-lg px-3 py-1.5 text-xs font-medium transition-colors",
                        locale === lang.code
                          ? "bg-primary-100 text-primary-700 dark:bg-primary-900/30 dark:text-primary-300"
                          : "bg-secondary-100 text-secondary-600 hover:bg-secondary-200 dark:bg-secondary-800 dark:text-secondary-400"
                      )}
                      onClick={() => setMobileOpen(false)}
                    >
                      {lang.label}
                    </Link>
                  ))}
                </div>
              </div>
            </Container>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  )
}

