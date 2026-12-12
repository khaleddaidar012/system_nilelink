import createMiddleware from "next-intl/middleware"
import { routing } from "./i18n"
import { NextRequest, NextResponse } from "next/server"
import { verifyAuthToken, ACCESS_COOKIE_NAME } from "@/lib/auth/token-service"

const handleI18nRouting = createMiddleware(routing)

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"])
const DESIGNER_ALLOWED_MUTATION_PATHS = new Set([
  "/api/auth/login",
  "/api/auth/logout",
  "/api/auth/refresh",
  "/api/auth/change-password",
  "/api/auth/staff-profile",
])

export default async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl

  // Global server-side guard: Read-only Designer accounts can view every page/GET API,
  // but are strictly blocked from adding, editing, or deleting any data via mutating API calls.
  if (pathname.startsWith("/api")) {
    if (MUTATING_METHODS.has(request.method) && !DESIGNER_ALLOWED_MUTATION_PATHS.has(pathname)) {
      const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value
      if (token) {
        try {
          const session = await verifyAuthToken(token)
          const isDesigner =
            session?.staffPermissions?.staffCategory === "designer" ||
            session?.staffPermissions?.readOnly === true
          if (isDesigner) {
            return NextResponse.json(
              {
                error: "حساب المصمم للعرض فقط — لا يمكن إضافة أو تعديل أو حذف البيانات (Read-only Designer account)",
                code: "DESIGNER_READ_ONLY",
              },
              { status: 403 }
            )
          }
        } catch {
          // Invalid token falls through to route-level auth
        }
      }
    }
    return NextResponse.next()
  }

  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/_vercel") ||
    pathname.startsWith("/uploads") ||
    pathname.includes(".")
  ) {
    return NextResponse.next()
  }

  // Intercept portal routes for unverified users
  const isPortal = pathname.includes("/portal")
  const isVerification = pathname.includes("/portal/verification")

  if (isPortal && !isVerification) {
    const token = request.cookies.get(ACCESS_COOKIE_NAME)?.value
    if (token) {
      try {
        const session = await verifyAuthToken(token)
        if (session && session.emailVerified === false) {
          const segments = pathname.split("/").filter(Boolean)
          const firstSegment = segments[0]
          const locale = ["ar", "en", "fr", "de", "it", "zh", "bg"].includes(firstSegment)
            ? firstSegment
            : "ar"
          const targetUrl = new URL(`/${locale}/portal/verification`, request.url)
          return NextResponse.redirect(targetUrl)
        }
      } catch {
        // Fall through to standard routing
      }
    }
  }

  return handleI18nRouting(request)
}

export const config = {
  matcher: [
    "/api/:path*",
    "/((?!api|_next|_vercel|uploads|.*\\..*).*)",
  ],
}
