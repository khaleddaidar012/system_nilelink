"use client"

import { useEffect } from "react"
import { useRouter } from "@/navigation"
import { SILENT_REFRESH_EVENT } from "@/lib/hooks/useSilentAutoRefresh"

/**
 * Task 75: Global 15-second silent background data refresh for internal workspaces (/admin and /portal).
 * - Never reloads the browser window (preserves scroll position, open modals, and form inputs).
 * - Pauses when the tab is hidden; triggers immediately when returning to the tab.
 * - Broadcasts `nilelink:silent-refresh` so client contexts & tables refresh quietly too.
 */
export function SilentAutoRefreshRunner({ intervalMs = 15000 }: { intervalMs?: number }) {
  const router = useRouter()

  useEffect(() => {
    let busy = false

    const tick = () => {
      if (busy) return
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return
      if (typeof navigator !== "undefined" && !navigator.onLine) return
      busy = true
      try {
        router.refresh()
        window.dispatchEvent(new CustomEvent(SILENT_REFRESH_EVENT))
      } finally {
        window.setTimeout(() => {
          busy = false
        }, 1200)
      }
    }

    const timer = window.setInterval(tick, intervalMs)
    const onVisibility = () => {
      if (document.visibilityState === "visible") tick()
    }
    const onOnline = () => tick()

    document.addEventListener("visibilitychange", onVisibility)
    window.addEventListener("online", onOnline)

    return () => {
      window.clearInterval(timer)
      document.removeEventListener("visibilitychange", onVisibility)
      window.removeEventListener("online", onOnline)
    }
  }, [router, intervalMs])

  return null
}
