export type InternalScope = "admin" | "portal"

export interface SystemNavTarget {
  scope: InternalScope
  isHome: boolean
  homeHref: string
  parentFallbackHref: string
}

function stripLocale(pathname: string): string {
  const clean = pathname.replace(/^\/(ar|en)(?=\/|$)/, "") || "/"
  return clean.length > 1 && clean.endsWith("/") ? clean.slice(0, -1) : clean
}

/**
 * Resolves Home & Parent Fallback targets from the canonical Route Hierarchy Map (docs/SYSTEM_ROUTE_MAP.md).
 */
export function resolveSystemNavTargets(rawPathname: string): SystemNavTarget | null {
  const path = stripLocale(rawPathname)

  if (path === "/admin" || path.startsWith("/admin/")) {
    if (path === "/admin") {
      return { scope: "admin", isHome: true, homeHref: "/admin", parentFallbackHref: "/admin" }
    }
    const reqQuoteMatch = path.match(/^\/admin\/requests\/([^/]+)\/quote$/)
    if (reqQuoteMatch) {
      return { scope: "admin", isHome: false, homeHref: "/admin", parentFallbackHref: `/admin/requests/${reqQuoteMatch[1]}` }
    }
    if (/^\/admin\/requests\/[^/]+$/.test(path)) {
      return { scope: "admin", isHome: false, homeHref: "/admin", parentFallbackHref: "/admin/requests" }
    }
    if (/^\/admin\/customers\/[^/]+$/.test(path)) {
      return { scope: "admin", isHome: false, homeHref: "/admin", parentFallbackHref: "/admin/customers" }
    }
    if (/^\/admin\/shipment-invoices\/[^/]+$/.test(path)) {
      return { scope: "admin", isHome: false, homeHref: "/admin", parentFallbackHref: "/admin/shipment-invoices" }
    }
    if (/^\/admin\/shipments\/[^/]+$/.test(path)) {
      return { scope: "admin", isHome: false, homeHref: "/admin", parentFallbackHref: "/admin/coming-soon/shipments" }
    }
    if (/^\/admin\/shipment-registry\/[^/]+$/.test(path)) {
      return { scope: "admin", isHome: false, homeHref: "/admin", parentFallbackHref: "/admin/shipment-registry" }
    }
    return { scope: "admin", isHome: false, homeHref: "/admin", parentFallbackHref: "/admin" }
  }

  if (path === "/portal" || path.startsWith("/portal/")) {
    if (path === "/portal") {
      return { scope: "portal", isHome: true, homeHref: "/portal", parentFallbackHref: "/portal" }
    }
    if (/^\/portal\/requests\/new\/[^/]+$/.test(path)) {
      return { scope: "portal", isHome: false, homeHref: "/portal", parentFallbackHref: "/portal/requests/new" }
    }
    if (path === "/portal/requests/new" || /^\/portal\/requests\/[^/]+$/.test(path)) {
      return { scope: "portal", isHome: false, homeHref: "/portal", parentFallbackHref: "/portal/requests" }
    }
    if (/^\/portal\/quotes\/[^/]+$/.test(path)) {
      return { scope: "portal", isHome: false, homeHref: "/portal", parentFallbackHref: "/portal/quotes" }
    }
    if (/^\/portal\/shipments\/[^/]+$/.test(path)) {
      return { scope: "portal", isHome: false, homeHref: "/portal", parentFallbackHref: "/portal/shipments" }
    }
    return { scope: "portal", isHome: false, homeHref: "/portal", parentFallbackHref: "/portal" }
  }

  return null
}
