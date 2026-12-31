/**
 * MOB-001, MOB-002, MOB-015 & MOB-041 — Mobile API Client (Expo Runtime Wrapper).
 *
 * Targets the NileLink Cloudflare Worker API (`nilelinklogistics.com` in production,
 * allowlisted hosts only). Contains zero database or provider credentials.
 */

import Constants from "expo-constants"
import { Platform } from "react-native"
import {
  DEFAULT_ALLOWED_API_HOSTS,
  validateApprovedApiBaseUrl,
} from "../config/environment"
import { NileLinkHttpClient } from "./apiClientCore"
import type { AccountScopeGuard } from "./apiContract"

export * from "./apiContract"
export { NileLinkHttpClient } from "./apiClientCore"

export interface MobileApiConfig {
  baseUrl: string
  allowedHosts: string[]
}

export function resolveMobileApiConfig(): MobileApiConfig {
  const extra = (Constants.expoConfig?.extra ?? {}) as {
    apiBaseUrl?: string
    allowedApiHosts?: string[]
  }
  const rawBaseUrl = (extra.apiBaseUrl || "https://nilelinklogistics.com").replace(/\/+$/, "")
  const allowedHosts =
    Array.isArray(extra.allowedApiHosts) && extra.allowedApiHosts.length > 0
      ? extra.allowedApiHosts
      : [...DEFAULT_ALLOWED_API_HOSTS]

  const validated = validateApprovedApiBaseUrl(rawBaseUrl, allowedHosts)
  return { baseUrl: validated.baseUrl, allowedHosts }
}

export class NileLinkMobileApiClient extends NileLinkHttpClient {
  constructor(options: {
    baseUrl?: string
    fetchImpl?: typeof fetch
    getAuthToken?: () => Promise<string | null>
    scopeGuard?: AccountScopeGuard
    isNativeClient?: boolean
  } = {}) {
    super({
      baseUrl: options.baseUrl ?? resolveMobileApiConfig().baseUrl,
      fetchImpl: options.fetchImpl,
      getAuthToken: options.getAuthToken,
      scopeGuard: options.scopeGuard,
      isNativeClient: options.isNativeClient ?? Platform.OS !== "web",
    })
  }
}
