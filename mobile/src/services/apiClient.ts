/**
 * MOB-001, MOB-015 & MOB-041 — Mobile API Client.
 *
 * Targets the NileLink Cloudflare Worker API (`nilelinklogistics.com` in production,
 * allowlisted hosts only). Contains zero database or provider credentials.
 */

import Constants from "expo-constants"
import type { SoundChoice } from "../notifications/soundConfig"
import type { AppLocale } from "../i18n/translations"

const DEFAULT_ALLOWED_HOSTS = ["nilelinklogistics.com", "staging.nilelinklogistics.com"]

export interface MobileApiConfig {
  baseUrl: string
  allowedHosts: string[]
}

export function resolveMobileApiConfig(): MobileApiConfig {
  const extra = (Constants.expoConfig?.extra ?? {}) as {
    apiBaseUrl?: string
    allowedApiHosts?: string[]
  }
  const baseUrl = (extra.apiBaseUrl || "https://nilelinklogistics.com").replace(/\/+$/, "")
  const allowedHosts = Array.isArray(extra.allowedApiHosts) && extra.allowedApiHosts.length > 0
    ? extra.allowedApiHosts
    : DEFAULT_ALLOWED_HOSTS

  const parsed = new URL(baseUrl)
  if (parsed.protocol !== "https:" && parsed.hostname !== "localhost" && parsed.hostname !== "127.0.0.1") {
    throw new Error("MOB-001: Mobile API base URL must use HTTPS.")
  }
  if (
    parsed.hostname !== "localhost" &&
    parsed.hostname !== "127.0.0.1" &&
    !allowedHosts.includes(parsed.hostname)
  ) {
    throw new Error(`MOB-001: Unapproved mobile API host: ${parsed.hostname}`)
  }

  return { baseUrl, allowedHosts }
}

export class NileLinkMobileApiClient {
  private readonly baseUrl: string
  private readonly fetchImpl: typeof fetch
  private readonly getAuthToken: () => Promise<string | null>

  constructor(options: {
    baseUrl?: string
    fetchImpl?: typeof fetch
    getAuthToken?: () => Promise<string | null>
  } = {}) {
    this.baseUrl = (options.baseUrl ?? resolveMobileApiConfig().baseUrl).replace(/\/+$/, "")
    this.fetchImpl = options.fetchImpl ?? fetch
    this.getAuthToken = options.getAuthToken ?? (async () => null)
  }

  private async request<T>(path: string, init: RequestInit): Promise<T> {
    const token = await this.getAuthToken()
    const headers: Record<string, string> = {
      accept: "application/json",
      ...(init.body ? { "content-type": "application/json" } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    }
    const response = await this.fetchImpl(`${this.baseUrl}${path}`, {
      credentials: "include",
      ...init,
      headers: { ...headers, ...(init.headers as Record<string, string> | undefined) },
    })
    if (!response.ok) {
      throw new Error(`API_ERROR_${response.status}`)
    }
    return (await response.json()) as T
  }

  async login(identifier: string, password: string) {
    return this.request("/api/auth/login", { method: "POST", body: JSON.stringify({identifier,password,rememberMe:true}) })
  }

  async logout() {
    return this.request("/api/auth/logout", {method:"POST"})
  }

  async registerDevice(payload: {
    deviceId: string
    platform: "android" | "ios"
    pushToken: string
    appVersion?: string
    channelVersion: number
    notificationsEnabled: boolean
    soundEnabled: boolean
    soundPreference: SoundChoice
    locale: AppLocale
  }): Promise<{ success: boolean }> {
    return this.request("/api/mobile/devices", {
      method: "POST",
      body: JSON.stringify(payload),
    })
  }

  async revokeDevice(payload: { deviceId?: string; pushToken?: string }): Promise<{ success: boolean }> {
    return this.request("/api/mobile/devices", {
      method: "DELETE",
      body: JSON.stringify(payload),
    })
  }

  async syncNotificationPreferences(payload: {
    deviceId?: string
    notificationsEnabled?: boolean
    soundEnabled?: boolean
    soundPreference?: SoundChoice
    locale?: AppLocale
  }): Promise<{ success: boolean }> {
    return this.request("/api/mobile/notification-preferences", {
      method: "PUT",
      body: JSON.stringify(payload),
    })
  }
}
