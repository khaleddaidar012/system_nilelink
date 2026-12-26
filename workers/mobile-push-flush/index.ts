/**
 * MOB-041 — Cloudflare Worker Cron Companion for Mobile Notification Push Flush.
 *
 * Durable safety net running every minute (`* * * * *`) to drain any buffered
 * trailing-debounce notifications whose quiet window has expired (for example if a
 * request isolate was evicted before its ~1.1s `ctx.waitUntil` drain completed).
 *
 * Delivery mode precedence (Cloudflare best practices):
 * 1. Direct D1 binding (`env.DB`) — zero network hop, uses server-side FCM/APNs secrets.
 * 2. Service binding (`env.APP_SERVICE`) — Worker-to-Worker RPC/fetch to `POST /api/mobile/notifications/flush`.
 * 3. HTTPS fallback (`env.NILELINK_FLUSH_URL`) — authenticated POST with `MOBILE_PUSH_FLUSH_SECRET`.
 */

import type { D1Binding } from "../../lib/db/d1"
import { verifyBearerSecret } from "../../lib/notifications/cron-auth"
import {
  D1NotificationDeliveryCoordinator,
  type PersistentDeliveryDispatcher,
  type PersistentDispatchSummary,
} from "../../lib/notifications/mobile-device-store"
import { readPushProviderConfigFromEnv } from "../../lib/notifications/push-providers"

export interface ServiceFetcher {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>
}

export interface MobilePushFlushWorkerEnv {
  DB?: D1Binding
  APP_SERVICE?: ServiceFetcher
  NILELINK_FLUSH_URL?: string
  MOBILE_PUSH_FLUSH_SECRET?: string
  CRON_SECRET?: string
  FCM_PROJECT_ID?: string
  FCM_CLIENT_EMAIL?: string
  FCM_PRIVATE_KEY?: string
  APNS_TEAM_ID?: string
  APNS_KEY_ID?: string
  APNS_BUNDLE_ID?: string
  APNS_PRIVATE_KEY?: string
  APNS_USE_SANDBOX?: string
}

export interface ScheduledControllerLike {
  scheduledTime: number
  cron: string
}

export interface ExecutionContextLike {
  waitUntil(promise: Promise<unknown>): void
}

export type FlushExecutionMode = "d1-binding" | "service-binding" | "http-fallback" | "unconfigured"

export interface FlushRunResult {
  ok: boolean
  mode: FlushExecutionMode
  summary?: PersistentDispatchSummary
  httpStatus?: number
  error?: string
}

export function resolveFlushMode(env: MobilePushFlushWorkerEnv): FlushExecutionMode {
  if (env.DB) return "d1-binding"
  const secret = env.MOBILE_PUSH_FLUSH_SECRET || env.CRON_SECRET
  if (env.APP_SERVICE && secret) return "service-binding"
  if (env.NILELINK_FLUSH_URL && secret) return "http-fallback"
  return "unconfigured"
}

export async function runMobilePushFlush(
  env: MobilePushFlushWorkerEnv,
  options: {
    dispatcher?: PersistentDeliveryDispatcher
    fetchImpl?: typeof fetch
    nowMs?: () => number
  } = {},
): Promise<FlushRunResult> {
  const mode = resolveFlushMode(env)

  if (mode === "d1-binding" && env.DB) {
    const pushConfig = readPushProviderConfigFromEnv({
      FCM_PROJECT_ID: env.FCM_PROJECT_ID,
      FCM_CLIENT_EMAIL: env.FCM_CLIENT_EMAIL,
      FCM_PRIVATE_KEY: env.FCM_PRIVATE_KEY,
      APNS_TEAM_ID: env.APNS_TEAM_ID,
      APNS_KEY_ID: env.APNS_KEY_ID,
      APNS_BUNDLE_ID: env.APNS_BUNDLE_ID,
      APNS_PRIVATE_KEY: env.APNS_PRIVATE_KEY,
      APNS_USE_SANDBOX: env.APNS_USE_SANDBOX,
    })
    const coordinator = new D1NotificationDeliveryCoordinator(env.DB, {
      pushConfig,
      dispatcher: options.dispatcher,
      nowMs: options.nowMs,
    })
    const summary = await coordinator.drainExpiredBuffered()
    return { ok: true, mode, summary }
  }

  const secret = env.MOBILE_PUSH_FLUSH_SECRET || env.CRON_SECRET
  if (mode === "service-binding" && env.APP_SERVICE && secret) {
    const response = await env.APP_SERVICE.fetch("https://nilelink.internal/api/mobile/notifications/flush", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secret}`,
        "Content-Type": "application/json",
      },
    })
    if (!response.ok) {
      return {
        ok: false,
        mode,
        httpStatus: response.status,
        error: `Service binding flush failed with HTTP ${response.status}`,
      }
    }
    const payload = (await response.json()) as { summary?: PersistentDispatchSummary }
    return { ok: true, mode, httpStatus: response.status, summary: payload.summary }
  }

  if (mode === "http-fallback" && env.NILELINK_FLUSH_URL && secret) {
    const fetchImpl = options.fetchImpl ?? fetch
    const targetUrl = new URL("/api/mobile/notifications/flush", env.NILELINK_FLUSH_URL).toString()
    const response = await fetchImpl(targetUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secret}`,
        "Content-Type": "application/json",
      },
    })
    if (!response.ok) {
      return {
        ok: false,
        mode,
        httpStatus: response.status,
        error: `HTTP flush failed with status ${response.status}`,
      }
    }
    const payload = (await response.json()) as { summary?: PersistentDispatchSummary }
    return { ok: true, mode, httpStatus: response.status, summary: payload.summary }
  }

  return {
    ok: false,
    mode: "unconfigured",
    error: "Configure DB binding or APP_SERVICE/NILELINK_FLUSH_URL with MOBILE_PUSH_FLUSH_SECRET",
  }
}

export function createMobilePushFlushWorker(
  options: {
    dispatcher?: PersistentDeliveryDispatcher
    fetchImpl?: typeof fetch
    nowMs?: () => number
  } = {},
) {
  return {
    async fetch(request: Request, env: MobilePushFlushWorkerEnv): Promise<Response> {
      const url = new URL(request.url)

      if (request.method === "GET" && url.pathname === "/health") {
        const mode = resolveFlushMode(env)
        return Response.json(
          {
            ok: mode !== "unconfigured",
            service: "nilelink-mobile-push-flush",
            mode,
            pushProviders: {
              fcmConfigured: Boolean(env.FCM_PROJECT_ID && env.FCM_CLIENT_EMAIL && env.FCM_PRIVATE_KEY),
              apnsConfigured: Boolean(
                env.APNS_TEAM_ID && env.APNS_KEY_ID && env.APNS_BUNDLE_ID && env.APNS_PRIVATE_KEY,
              ),
            },
          },
          { headers: { "cache-control": "no-store" } },
        )
      }

      if (request.method === "POST" && url.pathname === "/flush") {
        const secret = env.MOBILE_PUSH_FLUSH_SECRET || env.CRON_SECRET
        const authorized = await verifyBearerSecret(request.headers.get("authorization"), secret)
        if (!authorized) {
          return Response.json({ error: "Forbidden" }, { status: 403, headers: { "cache-control": "no-store" } })
        }
        try {
          const result = await runMobilePushFlush(env, options)
          console.log(JSON.stringify({ event: "mobile_push_flush_http", ...result }))
          return Response.json(result, {
            status: result.ok ? 200 : 503,
            headers: { "cache-control": "no-store" },
          })
        } catch (error) {
          console.error(
            JSON.stringify({
              event: "mobile_push_flush_http_error",
              message: error instanceof Error ? error.message : "Unknown error",
            }),
          )
          return Response.json(
            { ok: false, error: "Flush execution failed" },
            { status: 500, headers: { "cache-control": "no-store" } },
          )
        }
      }

      return Response.json({ error: "Not found" }, { status: 404, headers: { "cache-control": "no-store" } })
    },

    async scheduled(
      controller: ScheduledControllerLike,
      env: MobilePushFlushWorkerEnv,
      ctx: ExecutionContextLike,
    ): Promise<void> {
      const execute = async () => {
        const result = await runMobilePushFlush(env, options)
        console.log(
          JSON.stringify({
            event: "mobile_push_flush_cron",
            cron: controller.cron,
            scheduledTime: new Date(controller.scheduledTime || Date.now()).toISOString(),
            ...result,
          }),
        )
        if (!result.ok) {
          throw new Error(result.error || "Scheduled mobile push flush failed")
        }
      }
      // Keep `ctx` as receiver per Cloudflare Workers best practices.
      ctx.waitUntil(execute())
    },
  }
}

export default createMobilePushFlushWorker()
