/**
 * MOB-004 — Startup Lifecycle, Onboarding Persistence & Role-Based Routing Core.
 *
 * Pure TypeScript state & RBAC routing engine (works in React Native, Web, and Node tests):
 * - Enforces zero protected content display while session is still booting/checking.
 * - Separates public Guest area from Customer and Staff/Admin workspaces.
 * - Preserves deferred deep-link destinations across sign-in and strictly blocks
 *   unauthorized staff/admin/accounting links from opening for customer accounts.
 * - Ensures onboarding slides never reappear after completion or skip.
 */

import type { MobileUserRole } from "../services/apiContract"

export const SPLASH_DURATION_MS = 1500
export const ONBOARDING_SLIDE_COUNT = 3

export type AppRouteId =
  | "splash"
  | "onboarding"
  | "guest_home"
  | "guest_services"
  | "guest_service_detail"
  | "guest_quote"
  | "guest_track"
  | "auth_signin"
  | "auth_verify_otp"
  | "auth_forgot_password"
  | "auth_register"
  | "account_onboarding"
  | "notif_permission"
  | "portal_notifications"
  | "portal_requests"
  | "portal_request_detail"
  | "portal_new_request"
  | "portal_quotes"
  | "portal_quote_detail"
  | "portal_invoices"
  | "portal_invoice_detail"
  | "portal_documents"
  | "portal_camera_permission"
  | "portal_scan_document"
  | "portal_document_review_upload"
  | "portal_messages"
  | "portal_chat"
  | "portal_account"
  | "portal_company_info"
  | "portal_security"
  | "portal_communication_channels"
  | "portal_sub_accounts"
  | "portal_delete_account"
  | "customer_home"
  | "staff_home"
  | "staff_requests"
  | "staff_manage_request"
  | "staff_documents"
  | "staff_review_document"
  | "staff_customers"
  | "staff_create_quote"
  | "staff_accounting"
  | "staff_whatsapp_inbox"
  | "staff_mailbox"
  | "staff_external_quotations"
  | "staff_permissions_access"
  | "staff_more"
  | "settings"
  | "legal_document"
  | "diagnostics"
  | "design_system"
  | "store_assets"
  | "release_acceptance"
  | "google_play_readiness"
  | "app_store_readiness"
  | "contract"
  | "shared_states"

export type AudienceRequirement = "public" | "any_authenticated" | "customer" | "staff"

export interface ParsedDeepLinkDestination {
  rawUrl: string
  targetRoute: AppRouteId
  entityType?: "request" | "quote" | "invoice" | "document" | "message" | "accounting" | "admin"
  entityId?: string
  requiredAudience: AudienceRequirement
}

export interface SessionBootstrapSnapshot {
  status: "booting" | "authenticated" | "unauthenticated"
  role: MobileUserRole | null
  userName?: string | null
  companyName?: string | null
  accountStatus?: string | null
}

export interface ResolvedNavigationDecision {
  route: AppRouteId
  restoredDestination: ParsedDeepLinkDestination | null
  retainedPendingDestination: ParsedDeepLinkDestination | null
  deniedReason: "unauthorized_role_link" | null
}

export function isStaffRole(role: MobileUserRole | null | undefined): boolean {
  return role === "staff" || role === "super_admin"
}

export function isCustomerRole(role: MobileUserRole | null | undefined): boolean {
  return role === "customer" || role === "customer_admin"
}

export function getHomeRouteForRole(role: MobileUserRole | null | undefined): AppRouteId {
  if (isStaffRole(role)) return "staff_home"
  if (isCustomerRole(role)) return "customer_home"
  return "guest_home"
}

/**
 * Parses `nilelink://...` deep links into structured route targets with strict
 * audience requirements so admin/accounting routes can never leak to customers.
 */
export function parseDeepLinkDestination(rawUrl: string): ParsedDeepLinkDestination | null {
  const trimmed = rawUrl.trim()
  if (!trimmed) return null

  const normalized = trimmed.replace(/^nilelink:\/\//i, "").replace(/^\/+/, "")
  const [pathOnly] = normalized.split(/[?#]/)
  const segments = pathOnly.split("/").filter(Boolean)
  if (segments.length === 0) return null

  const [head, second, third] = segments
  const lowerHead = head.toLowerCase()

  if (lowerHead === "admin" || lowerHead === "staff") {
    const subTarget = second?.toLowerCase()
    if (subTarget === "whatsapp" || subTarget === "whatsapp-inbox") {
      return {
        rawUrl: trimmed,
        targetRoute: "staff_whatsapp_inbox",
        entityType: "admin",
        entityId: third,
        requiredAudience: "staff",
      }
    }
    if (subTarget === "mailbox" || subTarget === "email") {
      return {
        rawUrl: trimmed,
        targetRoute: "staff_mailbox",
        entityType: "admin",
        entityId: third,
        requiredAudience: "staff",
      }
    }
    if (
      subTarget === "external-quotations" ||
      subTarget === "external_quotations" ||
      subTarget === "external-quotes"
    ) {
      return {
        rawUrl: trimmed,
        targetRoute: "staff_external_quotations",
        entityType: "admin",
        entityId: third,
        requiredAudience: "staff",
      }
    }
    if (subTarget === "permissions" || subTarget === "access") {
      return {
        rawUrl: trimmed,
        targetRoute: "staff_permissions_access",
        entityType: "admin",
        entityId: third,
        requiredAudience: "staff",
      }
    }
    if (subTarget === "accounting" || subTarget === "invoices") {
      return {
        rawUrl: trimmed,
        targetRoute: "staff_accounting",
        entityType: "accounting",
        entityId: third,
        requiredAudience: "staff",
      }
    }
    return {
      rawUrl: trimmed,
      targetRoute: "staff_home",
      entityType: "admin",
      entityId: third ?? second,
      requiredAudience: "staff",
    }
  }
  if (lowerHead === "account" && second?.toLowerCase() === "sub-accounts") {
    return {
      rawUrl: trimmed,
      targetRoute: "portal_sub_accounts",
      requiredAudience: "customer",
    }
  }
  if (lowerHead === "accounting") {
    return {
      rawUrl: trimmed,
      targetRoute: "staff_accounting",
      entityType: "accounting",
      entityId: second,
      requiredAudience: "staff",
    }
  }
  if (lowerHead === "notifications") {
    return {
      rawUrl: trimmed,
      targetRoute: "portal_notifications",
      requiredAudience: "any_authenticated",
    }
  }
  if (lowerHead === "requests") {
    return {
      rawUrl: trimmed,
      targetRoute: "customer_home",
      entityType: "request",
      entityId: second,
      requiredAudience: "any_authenticated",
    }
  }
  if (lowerHead === "quotes") {
    return {
      rawUrl: trimmed,
      targetRoute: "customer_home",
      entityType: "quote",
      entityId: second,
      requiredAudience: "customer",
    }
  }
  if (lowerHead === "invoices") {
    return {
      rawUrl: trimmed,
      targetRoute: "customer_home",
      entityType: "invoice",
      entityId: second,
      requiredAudience: "customer",
    }
  }
  if (lowerHead === "documents") {
    return {
      rawUrl: trimmed,
      targetRoute: "customer_home",
      entityType: "document",
      entityId: second,
      requiredAudience: "any_authenticated",
    }
  }
  if (lowerHead === "messages") {
    return {
      rawUrl: trimmed,
      targetRoute: second ? "portal_chat" : "portal_messages",
      entityType: "message",
      entityId: second,
      requiredAudience: "any_authenticated",
    }
  }
  if (lowerHead === "settings") {
    return {
      rawUrl: trimmed,
      targetRoute: "settings",
      requiredAudience: "public",
    }
  }
  if (
    lowerHead === "legal" ||
    lowerHead === "privacy-policy" ||
    lowerHead === "terms" ||
    lowerHead === "data-deletion"
  ) {
    const slug =
      lowerHead === "legal" ? (second?.toLowerCase() || "privacy-policy") : lowerHead
    return {
      rawUrl: trimmed,
      targetRoute: "legal_document",
      entityId:
        slug === "terms" || slug === "data-deletion" ? slug : "privacy-policy",
      requiredAudience: "public",
    }
  }
  if (lowerHead === "diagnostics") {
    return {
      rawUrl: trimmed,
      targetRoute: "diagnostics",
      requiredAudience: "public",
    }
  }
  if (lowerHead === "services") {
    return {
      rawUrl: trimmed,
      targetRoute: second ? "guest_service_detail" : "guest_services",
      entityId: second,
      requiredAudience: "public",
    }
  }
  if (lowerHead === "quote" || lowerHead === "request-quote") {
    return {
      rawUrl: trimmed,
      targetRoute: "guest_quote",
      entityId: second,
      requiredAudience: "public",
    }
  }
  if (lowerHead === "track") {
    return {
      rawUrl: trimmed,
      targetRoute: "guest_track",
      entityId: second,
      requiredAudience: "public",
    }
  }
  if (lowerHead === "guest") {
    return {
      rawUrl: trimmed,
      targetRoute: "guest_home",
      requiredAudience: "public",
    }
  }

  return null
}

export function isDestinationAllowedForRole(
  destination: ParsedDeepLinkDestination,
  role: MobileUserRole | null,
): boolean {
  if (destination.requiredAudience === "public") return true
  if (!role) return false
  if (destination.requiredAudience === "any_authenticated") return true
  if (destination.requiredAudience === "staff") return isStaffRole(role)
  if (destination.requiredAudience === "customer") return isCustomerRole(role)
  return false
}

export function canAccessRoute(route: AppRouteId, role: MobileUserRole | null): boolean {
  if (
    route === "splash" ||
    route === "onboarding" ||
    route === "guest_home" ||
    route === "guest_services" ||
    route === "guest_service_detail" ||
    route === "guest_quote" ||
    route === "guest_track" ||
    route === "auth_signin" ||
    route === "auth_verify_otp" ||
    route === "auth_forgot_password" ||
    route === "auth_register" ||
    route === "notif_permission" ||
    route === "settings" ||
    route === "legal_document" ||
    route === "diagnostics" ||
    route === "design_system" ||
    route === "store_assets" ||
    route === "release_acceptance" ||
    route === "google_play_readiness" ||
    route === "app_store_readiness" ||
    route === "contract" ||
    route === "shared_states"
  ) {
    return true
  }
  if (
    route === "customer_home" ||
    route === "account_onboarding" ||
    route === "portal_requests" ||
    route === "portal_request_detail" ||
    route === "portal_new_request" ||
    route === "portal_quotes" ||
    route === "portal_quote_detail" ||
    route === "portal_invoices" ||
    route === "portal_invoice_detail" ||
    route === "portal_documents" ||
    route === "portal_camera_permission" ||
    route === "portal_scan_document" ||
    route === "portal_document_review_upload" ||
    route === "portal_account" ||
    route === "portal_company_info" ||
    route === "portal_security" ||
    route === "portal_communication_channels" ||
    route === "portal_sub_accounts"
  ) {
    return isCustomerRole(role)
  }
  if (
    route === "portal_notifications" ||
    route === "portal_messages" ||
    route === "portal_chat" ||
    route === "portal_delete_account"
  ) {
    return isCustomerRole(role) || isStaffRole(role)
  }
  if (
    route === "staff_home" ||
    route === "staff_requests" ||
    route === "staff_manage_request" ||
    route === "staff_documents" ||
    route === "staff_review_document" ||
    route === "staff_customers" ||
    route === "staff_create_quote" ||
    route === "staff_accounting" ||
    route === "staff_whatsapp_inbox" ||
    route === "staff_mailbox" ||
    route === "staff_external_quotations" ||
    route === "staff_permissions_access" ||
    route === "staff_more"
  ) {
    return isStaffRole(role)
  }
  return false
}

/**
 * Resolves the exact post-startup route based on onboarding flag, server session,
 * and any deferred deep link without ever exposing protected data during boot.
 */
export function resolvePostBootstrapRoute(params: {
  onboardingCompleted: boolean
  session: SessionBootstrapSnapshot
  pendingDestination?: ParsedDeepLinkDestination | null
}): ResolvedNavigationDecision {
  const { onboardingCompleted, session, pendingDestination = null } = params

  // Never show any protected screen while checking an existing or expired session.
  if (session.status === "booting") {
    return {
      route: "splash",
      restoredDestination: null,
      retainedPendingDestination: pendingDestination,
      deniedReason: null,
    }
  }

  if (session.status === "authenticated" && session.role) {
    const homeRoute = getHomeRouteForRole(session.role)
    if (pendingDestination) {
      if (isDestinationAllowedForRole(pendingDestination, session.role)) {
        const resolvedRoute =
          pendingDestination.requiredAudience === "any_authenticated" && isStaffRole(session.role)
            ? "staff_home"
            : pendingDestination.targetRoute
        return {
          route: resolvedRoute,
          restoredDestination: pendingDestination,
          retainedPendingDestination: null,
          deniedReason: null,
        }
      }
      // Strictly reject admin/staff links for customer accounts (and vice versa).
      return {
        route: homeRoute,
        restoredDestination: null,
        retainedPendingDestination: null,
        deniedReason: "unauthorized_role_link",
      }
    }

    const needsOnboarding =
      isCustomerRole(session.role) &&
      (session.accountStatus === "unverified" || session.accountStatus === "under_review")

    if (needsOnboarding) {
      return {
        route: "account_onboarding",
        restoredDestination: null,
        retainedPendingDestination: pendingDestination,
        deniedReason: null,
      }
    }

    return {
      route: homeRoute,
      restoredDestination: null,
      retainedPendingDestination: null,
      deniedReason: null,
    }
  }

  // Unauthenticated / expired session path
  if (pendingDestination && pendingDestination.requiredAudience !== "public") {
    return {
      route: onboardingCompleted ? "auth_signin" : "onboarding",
      restoredDestination: null,
      retainedPendingDestination: pendingDestination,
      deniedReason: null,
    }
  }

  if (!onboardingCompleted) {
    return {
      route: "onboarding",
      restoredDestination: null,
      retainedPendingDestination: null,
      deniedReason: null,
    }
  }

  if (pendingDestination && pendingDestination.requiredAudience === "public") {
    return {
      route: pendingDestination.targetRoute,
      restoredDestination: pendingDestination,
      retainedPendingDestination: null,
      deniedReason: null,
    }
  }

  return {
    route: "guest_home",
    restoredDestination: null,
    retainedPendingDestination: null,
    deniedReason: null,
  }
}
