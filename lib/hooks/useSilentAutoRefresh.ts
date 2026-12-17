"use client"

import { useEffect, useRef } from "react"

export const SILENT_REFRESH_EVENT = "nilelink:silent-refresh"

export interface SilentAutoRefreshOptions {
  intervalMs?: number
  enabled?: boolean
}

/**
 * Task 75: Reusable 15-second silent background refresh hook.
 * - Pauses automatically when the browser tab is hidden.
 * - Refreshes immediately when the user returns to the tab or reconnects online.
 * - Prevents overlapping in-flight requests.
 */
export function useSilentAutoRefresh(
  callback: (signal: AbortSignal) => void | Promise<void>,
  options: SilentAutoRefreshOptions = {}
) {
  const { intervalMs = 15000, enabled = true } = options
  const cbRef = useRef(callback)
  cbRef.current = callback

  useEffect(() => {
    if (!enabled) return
    let busy = false
    const controller = new AbortController()

    const run = async () => {
      if (busy || controller.signal.aborted) return
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return
      if (typeof navigator !== "undefined" && !navigator.onLine) return
      busy = true
      try {
        await cbRef.current(controller.signal)
      } catch {
        // Silent retry on next tick; never disrupt active UI
      } finally {
        busy = false
      }
    }

    const timer = window.setInterval(() => {
      void run()
    }, intervalMs)

    const onVisibility = () => {
      if (document.visibilityState === "visible") void run()
    }
    const onOnline = () => {
      void run()
    }
    const onGlobalTick = () => {
      void run()
    }

    document.addEventListener("visibilitychange", onVisibility)
    window.addEventListener("online", onOnline)
    window.addEventListener(SILENT_REFRESH_EVENT, onGlobalTick)

    return () => {
      controller.abort()
      window.clearInterval(timer)
      document.removeEventListener("visibilitychange", onVisibility)
      window.removeEventListener("online", onOnline)
      window.removeEventListener(SILENT_REFRESH_EVENT, onGlobalTick)
    }
  }, [intervalMs, enabled])
}
