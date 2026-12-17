"use client"

import { useEffect } from "react"
import { useLocale } from "next-intl"
import { ArrowLeft, ArrowRight, House } from "lucide-react"
import { Link, usePathname, useRouter } from "@/navigation"
import { resolveSystemNavTargets } from "@/lib/navigation/route-map"

function stackKey(scope: "admin" | "portal") {
  return `nilelink:nav-stack:${scope}`
}

function readStack(scope: "admin" | "portal"): string[] {
  try {
    const raw = window.sessionStorage.getItem(stackKey(scope))
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : []
  } catch {
    return []
  }
}

function writeStack(scope: "admin" | "portal", items: string[]) {
  try {
    window.sessionStorage.setItem(stackKey(scope), JSON.stringify(items.slice(-30)))
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Task 76: Unified Home + 1-Step Back navigation bar across all Staff (/admin/*) and Customer (/portal/*) pages.
 * - Home: navigates to scope home (/admin or /portal).
 * - Back: navigates 1 step back in internal app history (like browser Back), with safe Parent Fallback from Route Map.
 */
export function SystemPageNavBar({ className = "" }: { className?: string }) {
  const locale = useLocale()
  const isAr = locale === "ar"
  const pathname = usePathname()
  const router = useRouter()
  const target = resolveSystemNavTargets(pathname)

  // Track internal route history per scope so Back always knows whether a safe in-app previous step exists
  useEffect(() => {
    if (!target) return
    const clean = pathname.replace(/^\/(ar|en)(?=\/|$)/, "") || "/"
    const stack = readStack(target.scope)
    if (stack[stack.length - 1] !== clean) {
      stack.push(clean)
      writeStack(target.scope, stack)
    }
  }, [pathname, target])

  if (!target || target.isHome) return null

  const handleBack = () => {
    const stack = readStack(target.scope)
    if (stack.length >= 2) {
      // Pop current route, navigate to immediate previous internal route (1 step back)
      stack.pop()
      const prev = stack[stack.length - 1]
      writeStack(target.scope, stack)
      if (prev && (prev.startsWith(`/${target.scope}`) || prev === `/${target.scope}`)) {
        router.back()
        return
      }
    }
    router.push(target.parentFallbackHref)
  }

  const backLabel = isAr ? "رجوع" : "Back"
  const homeLabel = isAr ? "الرئيسية" : "Home"
  const BackIcon = isAr ? ArrowRight : ArrowLeft

  return (
    <div
      className={`flex flex-wrap items-center gap-2 px-4 pt-3 sm:px-6 print:hidden ${className}`}
      role="navigation"
      aria-label={isAr ? "التنقل السريع للصفحة" : "Page quick navigation"}
    >
      <button
        type="button"
        onClick={handleBack}
        aria-label={backLabel}
        title={backLabel}
        className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 shadow-xs transition-colors hover:border-primary-300 hover:bg-primary-50/60 hover:text-primary-800 dark:border-slate-700 dark:bg-slate-900/70 dark:text-slate-200 dark:hover:border-primary-700 dark:hover:bg-primary-950/40"
      >
        <BackIcon aria-hidden="true" className="h-3.5 w-3.5" />
        <span>{backLabel}</span>
      </button>

      <Link
        href={target.homeHref}
        aria-label={homeLabel}
        title={homeLabel}
        className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-xl border border-primary-200 bg-primary-50 px-3 py-1.5 text-xs font-bold text-primary-700 transition-colors hover:bg-primary-100 dark:border-primary-900 dark:bg-primary-950/50 dark:text-primary-300 dark:hover:bg-primary-950/80"
      >
        <House aria-hidden="true" className="h-3.5 w-3.5" />
        <span>{homeLabel}</span>
      </Link>
    </div>
  )
}
