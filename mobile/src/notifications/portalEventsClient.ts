/**
 * MOB-016 — Portal SSE Live Updates Client (`GET /api/portal/events`).
 *
 * Streams live change notifications while the app is active and automatically:
 * - Reconnects on Cloudflare Worker 35s `rotate` frames or transient drops.
 * - Triggers a full server re-fetch after any disconnect so zero events are missed.
 * - Never treats an SSE ping/event as a replacement for reading the real D1 record.
 */

export type PortalLiveEventType =
  | "ready"
  | "ping"
  | "rotate"
  | "notification"
  | "request_updated"
  | "quote_updated"
  | "document_updated"
  | "account_updated"
  | "auth_or_connection_error"

export type PortalStreamStatus = "connecting" | "live" | "reconnecting" | "disconnected"

export interface PortalLiveStreamOptions {
  url: string
  fetchImpl?: typeof fetch
  getAuthToken?: () => Promise<string | null>
  onEvent: (eventType: PortalLiveEventType) => void
  onReconnectRefetch: () => void
  onStatusChange?: (status: PortalStreamStatus) => void
  maxReconnectDelayMs?: number
  initialReconnectDelayMs?: number
}

/**
 * Parses incremental SSE text chunks into typed event names.
 */
export function parseSseEventsFromBuffer(buffer: string): {
  events: PortalLiveEventType[]
  remainder: string
} {
  const normalized = buffer.replace(/\r\n/g, "\n")
  const blocks = normalized.split("\n\n")
  const remainder = blocks.pop() ?? ""
  const events: PortalLiveEventType[] = []

  for (const block of blocks) {
    let eventName: string | null = null
    for (const line of block.split("\n")) {
      if (line.startsWith("event:")) {
        eventName = line.slice("event:".length).trim()
      }
    }
    if (eventName) {
      events.push(eventName as PortalLiveEventType)
    }
  }

  return { events, remainder }
}

/**
 * Starts a resilient SSE subscription against `GET /api/portal/events`.
 * Returns a cleanup function that aborts the active request and stops reconnect timers.
 */
export function subscribePortalLiveEvents(options: PortalLiveStreamOptions): () => void {
  const fetchImpl = options.fetchImpl ?? fetch
  const initialDelay = options.initialReconnectDelayMs ?? 1500
  const maxDelay = options.maxReconnectDelayMs ?? 15000

  let stopped = false
  let hasConnectedOnce = false
  let retryAttempt = 0
  let activeController: AbortController | null = null
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null

  const scheduleReconnect = (immediate: boolean) => {
    if (stopped) return
    options.onStatusChange?.("reconnecting")
    const delayMs = immediate ? 250 : Math.min(maxDelay, initialDelay * Math.pow(2, retryAttempt))
    retryAttempt = immediate ? 0 : retryAttempt + 1
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null
      if (!stopped) {
        void connect()
      }
    }, delayMs)
  }

  const connect = async () => {
    if (stopped) return
    activeController = new AbortController()
    options.onStatusChange?.(hasConnectedOnce ? "reconnecting" : "connecting")

    try {
      const token = await options.getAuthToken?.()
      const response = await fetchImpl(options.url, {
        method: "GET",
        credentials: "include",
        headers: {
          accept: "text/event-stream",
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
        signal: activeController.signal,
      })

      if (!response.ok || !response.body) {
        if (response.status === 401 || response.status === 403) {
          options.onEvent("auth_or_connection_error")
          options.onStatusChange?.("disconnected")
          return
        }
        throw new Error(`SSE_HTTP_${response.status}`)
      }

      const reconnectingAfterDrop = hasConnectedOnce
      hasConnectedOnce = true
      retryAttempt = 0
      options.onStatusChange?.("live")
      if (reconnectingAfterDrop) {
        options.onReconnectRefetch()
      }

      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ""
      let rotatedCleanly = false

      while (!stopped) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        const parsed = parseSseEventsFromBuffer(buffer)
        buffer = parsed.remainder
        for (const ev of parsed.events) {
          options.onEvent(ev)
          if (ev === "rotate") {
            rotatedCleanly = true
          } else if (ev === "auth_or_connection_error") {
            options.onStatusChange?.("disconnected")
            return
          }
        }
      }

      if (!stopped) {
        scheduleReconnect(rotatedCleanly)
      }
    } catch {
      if (!stopped) {
        scheduleReconnect(false)
      }
    }
  }

  void connect()

  return () => {
    stopped = true
    if (reconnectTimer) clearTimeout(reconnectTimer)
    activeController?.abort()
    options.onStatusChange?.("disconnected")
  }
}
