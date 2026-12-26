/**
 * MOB-013 — Connectivity & Foreground Resume Hook.
 *
 * Automatically triggers a caller-supplied refetch / upload-queue resume callback
 * whenever:
 * 1. The application returns from background/inactive to active foreground (`AppState`), OR
 * 2. Network connectivity recovers (`online` event on web / connectivity state transition).
 */

import { useEffect, useRef, useState } from "react"
import { AppState, Platform, type AppStateStatus } from "react-native"
import { shouldTriggerLifecycleRefresh, type AppLifecycleState } from "./offlineEngineCore"

export interface UseConnectivityRefreshOptions {
  onReconnectOrForeground?: () => void | Promise<void>
}

export function useConnectivityRefresh(options?: UseConnectivityRefreshOptions) {
  const initialOffline =
    Platform.OS === "web" && typeof navigator !== "undefined" && navigator.onLine === false

  const [isNetworkOffline, setIsNetworkOffline] = useState<boolean>(initialOffline)
  const appStateRef = useRef<AppLifecycleState>((AppState.currentState as AppLifecycleState) ?? "active")
  const wasOfflineRef = useRef<boolean>(initialOffline)
  const callbackRef = useRef(options?.onReconnectOrForeground)
  callbackRef.current = options?.onReconnectOrForeground

  useEffect(() => {
    const sub = AppState.addEventListener("change", (nextState: AppStateStatus) => {
      const prev = appStateRef.current
      const next = nextState as AppLifecycleState
      appStateRef.current = next
      if (
        shouldTriggerLifecycleRefresh({
          previousAppState: prev,
          nextAppState: next,
          wasOffline: wasOfflineRef.current,
          isNowOffline: wasOfflineRef.current,
        })
      ) {
        void callbackRef.current?.()
      }
    })

    if (Platform.OS === "web" && typeof window !== "undefined") {
      const handleOnline = () => {
        const wasOffline = wasOfflineRef.current
        wasOfflineRef.current = false
        setIsNetworkOffline(false)
        if (
          shouldTriggerLifecycleRefresh({
            previousAppState: appStateRef.current,
            nextAppState: appStateRef.current,
            wasOffline,
            isNowOffline: false,
          })
        ) {
          void callbackRef.current?.()
        }
      }
      const handleOffline = () => {
        wasOfflineRef.current = true
        setIsNetworkOffline(true)
      }
      window.addEventListener("online", handleOnline)
      window.addEventListener("offline", handleOffline)
      return () => {
        sub.remove()
        window.removeEventListener("online", handleOnline)
        window.removeEventListener("offline", handleOffline)
      }
    }

    return () => {
      sub.remove()
    }
  }, [])

  return { isNetworkOffline }
}
