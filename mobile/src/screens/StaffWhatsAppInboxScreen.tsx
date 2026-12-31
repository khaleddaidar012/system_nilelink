/**
 * MOB-044 — Company WhatsApp Inbox Screen (Separate from MOB-026 Internal/Portal Chat).
 *
 * Strictly matches `v1.0` (`lib/whatsapp/inbox.ts` + `components/admin/whatsapp/WhatsAppInbox.tsx`)
 * with NileLink Figma mobile-native identity:
 * - Separate entry & route (`staff_whatsapp_inbox`) from MOB-026 (`portal_messages` / `portal_chat`).
 * - Search by contact name, company name, or phone number (Arabic-Indic `٠-٩` & Latin normalized).
 * - Exact 6 queue filters: All, Mine, Unassigned, Unread, Awaiting reply, Closed.
 * - Full metadata on cards & details sheet: Company, Department, Assigned Staff Member, State.
 * - Preserves active filter, search query, pagination limit, and `scrollY` reading offset across
 *   conversation open/back AND cross-screen Team navigation (`onPersistState`).
 * - Zero real customer sends (read-only conversation inspection in MOB-044; reply composer in MOB-046).
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  AppState,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native"
import {
  TeamBottomNav,
  type TeamTabKey,
} from "../components/navigation/TeamBottomNav"
import {
  EmptyStateView,
  ErrorStateView,
  LoadingSkeletonState,
} from "../components/states/SharedStates"
import { BottomSheet, StateBanner, StatusBadge } from "../components/ui"
import { AppIcon } from "../components/ui/AppIcon"
import { AppText } from "../components/ui/AppText"
import { useConnectivityRefresh } from "../offline/useConnectivityRefresh"
import { LatestRequestGuard } from "../portal/serviceRequestsCore"
import {
  resolveStaffCapabilities,
  type StaffCapabilities,
  type StaffOverviewSnapshot,
} from "../staff/teamOverviewCore"
import {
  applyConfirmedReadToQueue,
  applyIncomingMessageWithoutDuplicate,
  createIsolatedWebPreviewWhatsAppDetail,
  createIsolatedWebPreviewWhatsAppQueue,
  formatWhatsAppDepartment,
  formatWhatsAppDisplayTitle,
  formatWhatsAppPreviewLine,
  formatWhatsAppTimeLabel,
  mergeWhatsAppConversationPages,
  mergeWhatsAppQueueSync,
  parseWhatsAppConversationResponse,
  parseWhatsAppQueueResponse,
  PerUserWhatsAppReadTracker,
  resolveWhatsAppAssigneeLabel,
  resolveWhatsAppConversationStatusMeta,
  shouldShowWhatsAppShortcut,
  WHATSAPP_BRAND_GREEN,
  WHATSAPP_BRAND_GREEN_DARK,
  WHATSAPP_DEFAULT_LIMIT,
  WHATSAPP_INBOX_FILTERS,
  WHATSAPP_MAX_LIMIT,
  WHATSAPP_MAX_QUERY_LENGTH,
  WHATSAPP_QUEUE_POLL_MS,
  WHATSAPP_THREAD_POLL_MS,
  type PreservedWhatsAppInboxSnapshot,
  type WhatsAppConversationDetail,
  type WhatsAppConversationRow,
  type WhatsAppInboxFilter,
  type WhatsAppInboxPreviewSim,
  type WhatsAppQueuePage,
} from "../staff/whatsappInboxCore"
import { isStaffRole, type SessionBootstrapSnapshot } from "../navigation/routingCore"
import { isRtlLocale, type AppLocale } from "../i18n/translations"
import type { NileLinkMobileApiClient } from "../services/apiClient"
import { NileLinkApiError } from "../services/apiContract"
import {
  getPalette,
  LAYOUT,
  RADIUS,
  type ResolvedTheme,
  type ThemeMode,
} from "../theme/tokens"

export interface StaffWhatsAppInboxScreenProps {
  apiClient: NileLinkMobileApiClient
  session: SessionBootstrapSnapshot
  currentUserId?: string
  staffOverview?: StaffOverviewSnapshot | null
  preservedState: PreservedWhatsAppInboxSnapshot
  onPersistState: (next: PreservedWhatsAppInboxSnapshot) => void
  onUnreadCountChange?: (unreadCount: number) => void
  initialPreviewSim?: WhatsAppInboxPreviewSim
  locale: AppLocale
  themeMode: ThemeMode
  resolvedTheme: ResolvedTheme
  onChangeLocale: (locale: AppLocale) => void
  onChangeThemeMode: (mode: ThemeMode) => void
  onBack: () => void
  onSelectBottomTab: (tab: TeamTabKey) => void
  onSessionExpired?: () => void
  onUnauthorizedAccess?: () => void
}

function getInitials(label: string): string {
  const clean = label.replace(/^\+/, "").trim()
  if (!clean) return "WA"
  const parts = clean.split(/\s+/).filter(Boolean)
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase()
}

const PREVIEW_SIM_OPTIONS: readonly {
  id: WhatsAppInboxPreviewSim
  ar: string
  en: string
}[] = [
  { id: "authorized", ar: "عمليات (مصرّح)", en: "Ops (Authorized)" },
  { id: "super_admin", ar: "مدير عام", en: "Super Admin" },
  { id: "channel_inactive", ar: "القناة غير مفعّلة", en: "Channel Inactive" },
  { id: "empty", ar: "فارغ", en: "Empty" },
  { id: "unauthorized", ar: "مصمم/غير مصرّح (403)", en: "Unauthorized (403)" },
]

export function StaffWhatsAppInboxScreen({
  apiClient,
  session,
  currentUserId = "usr_staff_me",
  staffOverview = null,
  preservedState,
  onPersistState,
  onUnreadCountChange,
  initialPreviewSim = "authorized",
  locale,
  resolvedTheme,
  onChangeLocale,
  onChangeThemeMode,
  onBack,
  onSelectBottomTab,
  onSessionExpired,
  onUnauthorizedAccess,
}: StaffWhatsAppInboxScreenProps) {
  const palette = getPalette(resolvedTheme)
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"
  const textAlign = rtl ? "right" : "left"
  const ar = locale === "ar"

  const [previewSim, setPreviewSim] = useState<WhatsAppInboxPreviewSim>(initialPreviewSim)
  const [filter, setFilter] = useState<WhatsAppInboxFilter>(preservedState.filter)
  const [searchInput, setSearchInput] = useState<string>(preservedState.searchQuery)
  const [debouncedQuery, setDebouncedQuery] = useState<string>(preservedState.searchQuery)
  const [limit, setLimit] = useState<number>(preservedState.limit || WHATSAPP_DEFAULT_LIMIT)
  const [selectedId, setSelectedId] = useState<string | null>(preservedState.selectedConversationId)
  const [openConversationId, setOpenConversationId] = useState<string | null>(null)

  const [queue, setQueue] = useState<WhatsAppQueuePage | null>(() =>
    Platform.OS === "web" && initialPreviewSim !== "unauthorized"
      ? createIsolatedWebPreviewWhatsAppQueue(
          initialPreviewSim,
          preservedState.filter,
          preservedState.searchQuery,
          locale,
        )
      : null,
  )
  const [loadingList, setLoadingList] = useState<boolean>(Platform.OS !== "web")
  const [refreshingList, setRefreshingList] = useState<boolean>(false)
  const [listError, setListError] = useState<string | null>(null)
  const [denied, setDenied] = useState<boolean>(
    Platform.OS === "web" ? initialPreviewSim === "unauthorized" : !isStaffRole(session.role),
  )

  const [threadDetail, setThreadDetail] = useState<WhatsAppConversationDetail | null>(null)
  const [loadingThread, setLoadingThread] = useState<boolean>(false)
  const [loadingOlder, setLoadingOlder] = useState<boolean>(false)
  const [threadError, setThreadError] = useState<string | null>(null)
  const [detailsSheetOpen, setDetailsSheetOpen] = useState<boolean>(false)
  const [readReceiptError, setReadReceiptError] = useState<boolean>(false)
  const [readRetryNonce, setReadRetryNonce] = useState<number>(0)
  const [lastSyncAtMs, setLastSyncAtMs] = useState<number>(() => Date.now())
  const [appIsActive, setAppIsActive] = useState<boolean>(true)
  const [syncNotice, setSyncNotice] = useState<string | null>(null)

  const listScrollRef = useRef<React.ComponentRef<typeof ScrollView> | null>(null)
  const latestScrollYRef = useRef<number>(preservedState.scrollY)
  const shouldRestoreScrollRef = useRef<boolean>(preservedState.scrollY > 0)
  const requestGuardRef = useRef(new LatestRequestGuard())
  const readTrackerRef = useRef(new PerUserWhatsAppReadTracker())
  const previewNextIncomingIdRef = useRef<number>(200)
  const queuePollBusyRef = useRef<boolean>(false)
  const threadPollBusyRef = useRef<boolean>(false)
  const activeUserId = currentUserId.trim() || "usr_staff_me"

  const capabilities: StaffCapabilities = useMemo(() => {
    if (Platform.OS === "web") {
      if (previewSim === "unauthorized") {
        return resolveStaffCapabilities({
          role: "staff",
          rawPermissions: { staffCategory: "designer", readOnly: true },
        })
      }
      return resolveStaffCapabilities({
        role: previewSim === "super_admin" ? "super_admin" : "staff",
        rawPermissions: {
          staffCategory: previewSim === "super_admin" ? "admin" : "operations",
          canReviewDocuments: true,
          canViewShipmentData: true,
          canManageCustomers: previewSim === "super_admin",
          canAccessAccounts: previewSim === "super_admin",
        },
      })
    }
    return (
      staffOverview?.capabilities ??
      resolveStaffCapabilities({ role: session.role })
    )
  }, [previewSim, session.role, staffOverview?.capabilities])

  const authorizedForShortcut = useMemo(
    () => shouldShowWhatsAppShortcut(capabilities, denied ? false : null),
    [capabilities, denied],
  )

  // Keep parent preserved snapshot synced on every filter / search / limit / selection change
  useEffect(() => {
    onPersistState({
      filter,
      searchQuery: searchInput,
      limit,
      scrollY: latestScrollYRef.current,
      selectedConversationId: selectedId,
    })
  }, [filter, limit, onPersistState, searchInput, selectedId])

  // Debounce search input (`250ms`, matching `WhatsAppInbox.tsx`)
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchInput.trim())
    }, 250)
    return () => clearTimeout(timer)
  }, [searchInput])

  // Abort pending requests on unmount
  useEffect(() => {
    const guard = requestGuardRef.current
    return () => {
      guard.abortAll()
    }
  }, [])

  // Track foreground/background state so auto-sync pauses in background & resumes immediately
  useEffect(() => {
    const sub = AppState.addEventListener("change", (nextState) => {
      setAppIsActive(nextState === "active")
    })
    return () => sub.remove()
  }, [])

  // Reset per-user read cursors cleanly if active user changes
  useEffect(() => {
    return () => {
      readTrackerRef.current.clearUser(activeUserId)
    }
  }, [activeUserId])

  const fetchQueue = useCallback(
    async (
      nextFilter: WhatsAppInboxFilter,
      nextQuery: string,
      nextLimit: number,
      opts: { isRefresh?: boolean; silent?: boolean } = {},
    ) => {
      if (Platform.OS === "web") {
        if (opts.isRefresh) setRefreshingList(true)
        if (!opts.silent) await new Promise((r) => setTimeout(r, 90))
        if (previewSim === "unauthorized") {
          setDenied(true)
          setQueue(null)
          onUnreadCountChange?.(0)
          setLoadingList(false)
          setRefreshingList(false)
          return
        }
        setDenied(false)
        setListError(null)
        const nextQueue = createIsolatedWebPreviewWhatsAppQueue(previewSim, nextFilter, nextQuery, locale)
        // Respect per-user confirmed reads in web preview so reopening list keeps read conversations at 0!
        let cleared = 0
        const adjustedRows = nextQueue.rows.map((row) => {
          if (readTrackerRef.current.getLastConfirmed(activeUserId, row.id) > 0 && row.unread > 0) {
            cleared += row.unread
            return { ...row, unread: 0 }
          }
          return row
        })
        const adjustedQueue: WhatsAppQueuePage = {
          ...nextQueue,
          unreadTotal: Math.max(0, nextQueue.unreadTotal - cleared),
          rows: adjustedRows,
        }
        setQueue(adjustedQueue)
        onUnreadCountChange?.(adjustedQueue.unreadTotal)
        setLastSyncAtMs(Date.now())
        setLoadingList(false)
        setRefreshingList(false)
        return
      }

      if (!isStaffRole(session.role)) {
        setDenied(true)
        setQueue(null)
        onUnreadCountChange?.(0)
        setLoadingList(false)
        return
      }

      if (opts.silent && queuePollBusyRef.current) return
      if (opts.silent) queuePollBusyRef.current = true

      const { seq, signal } = requestGuardRef.current.begin()
      if (opts.isRefresh) setRefreshingList(true)
      else if (!opts.silent) setLoadingList(true)
      if (!opts.silent) setListError(null)

      try {
        const raw = await apiClient.listWhatsAppConversations(
          { filter: nextFilter, q: nextQuery, limit: nextLimit },
          signal,
        )
        if (!requestGuardRef.current.isLatest(seq)) return
        const parsed = mergeWhatsAppQueueSync(parseWhatsAppQueueResponse(raw))
        setQueue(parsed)
        onUnreadCountChange?.(parsed.unreadTotal)
        setLastSyncAtMs(Date.now())
        setDenied(false)
      } catch (err) {
        if (!requestGuardRef.current.isLatest(seq)) return
        if (err instanceof NileLinkApiError) {
          if (err.code === "aborted") return
          if (err.code === "session_expired" || err.httpStatus === 401) {
            onSessionExpired?.()
            return
          }
          if (err.code === "forbidden" || err.code === "not_found" || err.httpStatus === 403 || err.httpStatus === 404) {
            setDenied(true)
            setQueue(null)
            onUnreadCountChange?.(0)
            return
          }
        }
        if (!opts.silent) {
          setListError(
            ar
              ? "تعذّر تحميل محادثات واتساب. تحقق من الاتصال وأعد المحاولة."
              : "Could not load WhatsApp conversations. Check connection and retry.",
          )
        }
      } finally {
        if (opts.silent) queuePollBusyRef.current = false
        if (requestGuardRef.current.isLatest(seq)) {
          setLoadingList(false)
          setRefreshingList(false)
        }
      }
    },
    [activeUserId, apiClient, ar, locale, onSessionExpired, onUnreadCountChange, previewSim, session.role],
  )

  useEffect(() => {
    void fetchQueue(filter, debouncedQuery, limit)
  }, [debouncedQuery, fetchQueue, filter, limit])

  // Restore exact reading scroll offset whenever returning from a thread OR re-entering screen
  useEffect(() => {
    if (!openConversationId && !loadingList && queue && shouldRestoreScrollRef.current) {
      shouldRestoreScrollRef.current = false
      const targetY = latestScrollYRef.current
      if (targetY > 0) {
        setTimeout(() => {
          listScrollRef.current?.scrollTo({ y: targetY, animated: false })
        }, 40)
      }
    }
  }, [loadingList, openConversationId, queue])

  const handleListScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const y = e.nativeEvent.contentOffset.y
    latestScrollYRef.current = y
    onPersistState({
      filter,
      searchQuery: searchInput,
      limit,
      scrollY: y,
      selectedConversationId: selectedId,
    })
  }

  const handleSelectFilter = (nextFilter: WhatsAppInboxFilter) => {
    if (nextFilter === filter) return
    setFilter(nextFilter)
    setLimit(WHATSAPP_DEFAULT_LIMIT)
    latestScrollYRef.current = 0
    listScrollRef.current?.scrollTo({ y: 0, animated: false })
  }

  const handleResetFilters = () => {
    setSearchInput("")
    setDebouncedQuery("")
    setFilter("all")
    setLimit(WHATSAPP_DEFAULT_LIMIT)
    latestScrollYRef.current = 0
    listScrollRef.current?.scrollTo({ y: 0, animated: false })
  }

  const loadConversationDetail = useCallback(
    async (convId: string, opts: { before?: number; silent?: boolean } = {}) => {
      if (Platform.OS === "web") {
        if (!opts.silent) {
          setLoadingThread(true)
          setThreadError(null)
          await new Promise((r) => setTimeout(r, 80))
        }
        const built = createIsolatedWebPreviewWhatsAppDetail(convId, locale)
        setThreadDetail((prev) => mergeWhatsAppConversationPages(prev, built))
        setLastSyncAtMs(Date.now())
        setLoadingThread(false)
        return
      }

      if (opts.silent && threadPollBusyRef.current) return
      if (opts.silent) threadPollBusyRef.current = true
      if (opts.before) setLoadingOlder(true)
      else if (!opts.silent) setLoadingThread(true)
      if (!opts.silent) setThreadError(null)

      try {
        const raw = await apiClient.getWhatsAppConversation(convId, { before: opts.before })
        const parsed = parseWhatsAppConversationResponse(raw)
        if (!parsed) {
          if (!opts.silent) {
            setThreadError(ar ? "المحادثة غير متاحة أو لم تعد ضمن صلاحيتك." : "Conversation unavailable or unauthorized.")
          }
          return
        }
        if (opts.before) {
          setThreadDetail((prev) => {
            if (!prev || prev.id !== parsed.id) return parsed
            return mergeWhatsAppConversationPages(prev, {
              ...prev,
              messages: [...prev.messages, ...parsed.messages],
              more: parsed.more,
            })
          })
        } else {
          // Deduplicated merge so live auto-sync shows every new message strictly ONCE!
          setThreadDetail((prev) => mergeWhatsAppConversationPages(prev, parsed))
        }
        setLastSyncAtMs(Date.now())
      } catch (err) {
        if (err instanceof NileLinkApiError && (err.httpStatus === 401 || err.code === "session_expired")) {
          onSessionExpired?.()
          return
        }
        if (!opts.silent) {
          setThreadError(
            ar
              ? "تعذر تحميل رسائل المحادثة حاليًا."
              : "Could not load conversation messages right now.",
          )
        }
      } finally {
        if (opts.silent) threadPollBusyRef.current = false
        setLoadingThread(false)
        setLoadingOlder(false)
      }
    },
    [apiClient, ar, locale, onSessionExpired],
  )

  // MOB-045: Live background auto-sync while screen is open (`4s` list, `2s` open thread)
  useEffect(() => {
    if (Platform.OS === "web" || !appIsActive || denied) return
    if (openConversationId) {
      const id = setInterval(() => {
        void loadConversationDetail(openConversationId, { silent: true })
      }, WHATSAPP_THREAD_POLL_MS)
      return () => clearInterval(id)
    }
    const id = setInterval(() => {
      void fetchQueue(filter, debouncedQuery, limit, { silent: true })
    }, WHATSAPP_QUEUE_POLL_MS)
    return () => clearInterval(id)
  }, [appIsActive, debouncedQuery, denied, fetchQueue, filter, limit, loadConversationDetail, openConversationId])

  // MOB-045: Immediate sync upon returning from background or reconnecting network
  useConnectivityRefresh({
    onReconnectOrForeground: () => {
      if (Platform.OS === "web" || denied) return
      void fetchQueue(filter, debouncedQuery, limit, { silent: true })
      if (openConversationId) {
        void loadConversationDetail(openConversationId, { silent: true })
      }
    },
  })

  // MOB-045: Confirm per-user read state strictly AFTER conversation opens successfully
  const newestThreadMessageId = threadDetail?.messages[0]?.messageId ?? 0
  useEffect(() => {
    if (
      !openConversationId ||
      !threadDetail ||
      threadDetail.id !== openConversationId ||
      loadingThread ||
      Boolean(threadError) ||
      detailsSheetOpen ||
      !appIsActive ||
      newestThreadMessageId <= 0
    ) {
      return
    }
    if (!readTrackerRef.current.needsMarkRead(activeUserId, openConversationId, newestThreadMessageId)) {
      return
    }

    let cancelled = false
    const controller = new AbortController()

    async function confirmReadForCurrentUser() {
      try {
        if (Platform.OS !== "web") {
          await apiClient.markWhatsAppConversationRead(
            openConversationId!,
            newestThreadMessageId,
            controller.signal,
          )
        }
        if (cancelled) return
        readTrackerRef.current.confirmRead(activeUserId, openConversationId!, newestThreadMessageId)
        setReadReceiptError(false)
        setQueue((prev) => {
          const updated = applyConfirmedReadToQueue(prev, openConversationId!)
          if (updated) onUnreadCountChange?.(updated.unreadTotal)
          return updated
        })
      } catch {
        if (!cancelled) {
          setReadReceiptError(true)
        }
      }
    }

    void confirmReadForCurrentUser()
    return () => {
      cancelled = true
      controller.abort()
    }
  }, [
    activeUserId,
    apiClient,
    appIsActive,
    detailsSheetOpen,
    loadingThread,
    newestThreadMessageId,
    onUnreadCountChange,
    openConversationId,
    readRetryNonce,
    threadDetail,
    threadError,
  ])

  // Isolated web-only demo trigger to verify live incoming auto-sync & deduplication without manual refresh
  const handleSimulateIncomingWebMessage = () => {
    if (Platform.OS !== "web" || !queue || !queue.connected || queue.rows.length === 0) return
    previewNextIncomingIdRef.current += 1
    const nextMsgId = previewNextIncomingIdRef.current
    const targetId = openConversationId ?? queue.rows[0]!.id
    const now = Date.now()
    const incoming = {
      messageId: nextMsgId,
      direction: "in" as const,
      kind: "text",
      body: ar
        ? `تحديث فوري #${nextMsgId}: تم رفع إذن التسليم المينائي — يرجى التأكيد.`
        : `Live update #${nextMsgId}: Port delivery order uploaded — please confirm.`,
      sentAt: now,
      delivery: null,
      events: [],
    }
    const merged = applyIncomingMessageWithoutDuplicate({
      queue,
      detail: threadDetail,
      conversationId: targetId,
      incoming,
      isConversationCurrentlyOpen: openConversationId === targetId,
    })
    if (merged.inserted) {
      setQueue(merged.queue)
      setThreadDetail(merged.detail)
      onUnreadCountChange?.(merged.queue.unreadTotal)
      setLastSyncAtMs(now)
      setSyncNotice(
        ar
          ? "وصلت رسالة واردة تلقائيًا دون تحديث يدوي (مرة واحدة بدون تكرار)."
          : "Incoming message synced automatically without manual refresh (deduplicated).",
      )
    }
  }

  const handleOpenConversation = (row: WhatsAppConversationRow) => {
    setSelectedId(row.id)
    setOpenConversationId(row.id)
    setDetailsSheetOpen(false)
    void loadConversationDetail(row.id)
  }

  const handleBackToList = () => {
    shouldRestoreScrollRef.current = true
    setOpenConversationId(null)
    setDetailsSheetOpen(false)
    setThreadError(null)
  }

  // Chronological oldest -> newest for reader display
  const chronologicalMessages = useMemo(
    () => (threadDetail ? [...threadDetail.messages].reverse() : []),
    [threadDetail],
  )

  // ── Thread View ─────────────────────────────────────────────────────────────
  if (openConversationId) {
    const title = threadDetail
      ? formatWhatsAppDisplayTitle(threadDetail)
      : ar
        ? "محادثة واتساب"
        : "WhatsApp Conversation"
    const isClosed = threadDetail?.state === "closed"
    const oldestId = chronologicalMessages[0]?.messageId

    return (
      <View style={[styles.root, { backgroundColor: palette.canvas }]}>
        {/* Thread Top Bar */}
        <View
          style={[
            styles.header,
            { flexDirection: rowDirection, borderBottomColor: palette.border },
          ]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={ar ? "رجوع للقائمة" : "Back to list"}
            onPress={handleBackToList}
            style={[
              styles.iconBtn,
              { backgroundColor: palette.card, borderColor: palette.borderStrong },
            ]}
          >
            <AppIcon
              name={rtl ? "arrow-right" : "arrow-left"}
              size={18}
              color={palette.textPrimary}
            />
          </Pressable>

          <View style={[styles.threadIdentity, { flexDirection: rowDirection }]}>
            <View style={[styles.avatarSm, { backgroundColor: "rgba(22, 163, 108, 0.14)" }]}>
              <AppText
                variant="caption"
                locale="en"
                resolvedTheme={resolvedTheme}
                style={{ color: WHATSAPP_BRAND_GREEN, fontWeight: "700" }}
              >
                {getInitials(title)}
              </AppText>
            </View>
            <View style={{ flex: 1, alignItems: rtl ? "flex-end" : "flex-start" }}>
              <AppText
                variant="bodyStrong"
                tone="primary"
                locale={locale}
                resolvedTheme={resolvedTheme}
                numberOfLines={1}
              >
                {title}
              </AppText>
              <AppText
                variant="caption"
                tone="secondary"
                locale={locale}
                resolvedTheme={resolvedTheme}
                numberOfLines={1}
              >
                {threadDetail
                  ? `${formatWhatsAppDepartment(threadDetail.department, locale)} · ${
                      isClosed ? (ar ? "مغلقة" : "Closed") : ar ? "مفتوحة" : "Open"
                    }`
                  : ar
                    ? "جارٍ التحميل..."
                    : "Loading..."}
              </AppText>
            </View>
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={ar ? "بيانات المحادثة" : "Conversation details"}
            onPress={() => setDetailsSheetOpen(true)}
            style={[
              styles.iconBtn,
              { backgroundColor: palette.card, borderColor: palette.borderStrong },
            ]}
          >
            <AppIcon name="info" size={18} color={palette.textPrimary} />
          </Pressable>
        </View>

        {/* Compact Company / Department / Assignee Strip */}
        {threadDetail ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => setDetailsSheetOpen(true)}
            style={[
              styles.metaStrip,
              {
                flexDirection: rowDirection,
                backgroundColor: palette.surface,
                borderBottomColor: palette.border,
              },
            ]}
          >
            <AppIcon name="company" size={14} color={palette.textSecondary} />
            <AppText
              variant="caption"
              tone="secondary"
              locale={locale}
              resolvedTheme={resolvedTheme}
              numberOfLines={1}
              style={{ flex: 1, textAlign }}
            >
              {`${threadDetail.company || (ar ? "غير مرتبطة بشركة" : "No company linked")} · ${
                threadDetail.assigneeName ||
                (threadDetail.assigneeId
                  ? ar
                    ? "معيّن لموظف"
                    : "Assigned"
                  : ar
                    ? "غير معيّن"
                    : "Unassigned")
              }`}
            </AppText>
            <StatusBadge
              label={isClosed ? (ar ? "مغلقة" : "Closed") : ar ? "مفتوحة" : "Open"}
              tone={isClosed ? "neutral" : "positive"}
              locale={locale}
              resolvedTheme={resolvedTheme}
            />
          </Pressable>
        ) : null}

        {loadingThread ? (
          <View style={styles.stateWrap}>
            <LoadingSkeletonState resolvedTheme={resolvedTheme} variant="list" rows={4} />
          </View>
        ) : threadError || !threadDetail ? (
          <View style={styles.stateWrap}>
            <ErrorStateView
              title={ar ? "تعذر فتح المحادثة" : "Could Not Open Conversation"}
              description={threadError || (ar ? "حاول مجددًا." : "Please try again.")}
              retryLabel={ar ? "إعادة المحاولة" : "Retry"}
              onRetry={() => void loadConversationDetail(openConversationId)}
              locale={locale}
              resolvedTheme={resolvedTheme}
            />
          </View>
        ) : (
          <ScrollView contentContainerStyle={styles.threadScroll}>
            {threadDetail.more && oldestId ? (
              <Pressable
                disabled={loadingOlder}
                onPress={() => void loadConversationDetail(threadDetail.id, { before: oldestId })}
                style={[
                  styles.loadMoreBtn,
                  { backgroundColor: palette.card, borderColor: palette.borderStrong },
                ]}
              >
                <AppText variant="caption" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                  {loadingOlder
                    ? ar
                      ? "جارٍ تحميل الأقدم..."
                      : "Loading older..."
                    : ar
                      ? "عرض رسائل أقدم"
                      : "Load older messages"}
                </AppText>
              </Pressable>
            ) : null}

            {chronologicalMessages.length === 0 ? (
              <EmptyStateView
                title={ar ? "لا توجد رسائل بعد" : "No Messages Yet"}
                description={
                  ar
                    ? "لم تصل أو تُرسل رسائل في هذه المحادثة حتى الآن."
                    : "No messages have been recorded in this conversation yet."
                }
                locale={locale}
                resolvedTheme={resolvedTheme}
              />
            ) : (
              chronologicalMessages.map((msg) => {
                const outgoing = msg.direction === "out"
                return (
                  <View
                    key={msg.messageId}
                    style={[
                      styles.bubbleWrap,
                      { alignItems: outgoing ? "flex-end" : "flex-start" },
                    ]}
                  >
                    <View
                      style={[
                        styles.bubble,
                        {
                          backgroundColor: outgoing
                            ? resolvedTheme === "dark"
                              ? "#16382b"
                              : "#e7f7ef"
                            : palette.card,
                          borderColor: outgoing
                            ? "rgba(22, 163, 108, 0.35)"
                            : palette.border,
                        },
                      ]}
                    >
                      <AppText
                        variant="body"
                        tone="primary"
                        locale={locale}
                        resolvedTheme={resolvedTheme}
                        align={textAlign}
                      >
                        {formatWhatsAppPreviewLine(
                          { kind: msg.kind, preview: msg.body },
                          locale,
                        )}
                      </AppText>
                      <AppText
                        variant="caption"
                        tone="tertiary"
                        locale="en"
                        resolvedTheme={resolvedTheme}
                        latinDigits
                        style={{ alignSelf: "flex-end", marginTop: 4 }}
                      >
                        {formatWhatsAppTimeLabel(msg.sentAt, locale, false)}
                      </AppText>
                    </View>
                  </View>
                )
              })
            )}
          </ScrollView>
        )}

        {/* Read-Receipt Retry Banner if markRead failed */}
        {readReceiptError ? (
          <View
            style={[
              styles.readRetryBar,
              { backgroundColor: palette.dangerSoft, borderTopColor: palette.danger },
            ]}
          >
            <AppText variant="caption" tone="danger" locale={locale} resolvedTheme={resolvedTheme} style={{ flex: 1, textAlign }}>
              {ar ? "تعذّر حفظ حالة القراءة لهذا المستخدم." : "Could not save read status for your account."}
            </AppText>
            <Pressable
              accessibilityRole="button"
              onPress={() => setReadRetryNonce((n) => n + 1)}
              style={[styles.readRetryBtn, { backgroundColor: palette.danger }]}
            >
              <AppText variant="caption" locale={locale} resolvedTheme="dark" style={{ color: "#ffffff", fontWeight: "700" }}>
                {ar ? "إعادة المحاولة" : "Retry"}
              </AppText>
            </Pressable>
          </View>
        ) : null}

        {/* Read-Only Scope Footer for MOB-044/045 (Reply/Quote added in MOB-046) */}
        <View
          style={[
            styles.readOnlyFooter,
            { backgroundColor: palette.surface, borderTopColor: palette.border },
          ]}
        >
          <StateBanner
            tone="info"
            message={
              ar
                ? "عرض المحادثة وبيانات الشركة والقسم والموظف — الإرسال والرد والاقتباس تُفعّل في MOB-046."
                : "Conversation reader & metadata active — text replies and quoting follow in MOB-046."
            }
            locale={locale}
            resolvedTheme={resolvedTheme}
          />
        </View>

        {/* Conversation Details Bottom Sheet (Exact v1.0 4-field Profile) */}
        <BottomSheet
          visible={detailsSheetOpen}
          title={ar ? "ملف محادثة واتساب" : "Conversation Details"}
          onClose={() => setDetailsSheetOpen(false)}
          locale={locale}
          resolvedTheme={resolvedTheme}
        >
          {threadDetail ? (
            <View style={{ gap: 12 }}>
              <View style={[styles.detailCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
                <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                  {ar ? "العميل ورقم واتساب" : "Contact & WhatsApp Number"}
                </AppText>
                <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                  {formatWhatsAppDisplayTitle(threadDetail)}
                </AppText>
                <AppText variant="caption" tone="secondary" locale="en" resolvedTheme={resolvedTheme} latinDigits align={textAlign}>
                  {`+${threadDetail.contactWaId}`}
                </AppText>
              </View>

              <View style={[styles.detailCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
                <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                  {ar ? "الشركة" : "Company"}
                </AppText>
                <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                  {threadDetail.company || (ar ? "غير مرتبطة بشركة" : "Not linked")}
                </AppText>
              </View>

              <View style={[styles.detailCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
                <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                  {ar ? "القسم" : "Department"}
                </AppText>
                <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                  {formatWhatsAppDepartment(threadDetail.department, locale)}
                </AppText>
              </View>

              <View style={[styles.detailCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
                <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                  {ar ? "الموظف المسؤول" : "Assigned Employee"}
                </AppText>
                <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                  {threadDetail.assigneeName ||
                    (threadDetail.assigneeId
                      ? ar
                        ? "معيّن لموظف"
                        : "Assigned"
                      : ar
                        ? "غير معيّن"
                        : "Unassigned")}
                </AppText>
              </View>

              <View style={[styles.detailCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
                <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                  {ar ? "حالة المحادثة" : "Conversation Status"}
                </AppText>
                <View style={{ alignItems: rtl ? "flex-end" : "flex-start", marginTop: 2 }}>
                  <StatusBadge
                    label={isClosed ? (ar ? "مغلقة" : "Closed") : ar ? "مفتوحة" : "Open"}
                    tone={isClosed ? "neutral" : "positive"}
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                  />
                </View>
              </View>
            </View>
          ) : null}
        </BottomSheet>
      </View>
    )
  }

  // ── Directory List View ─────────────────────────────────────────────────────
  const hasActiveFilterOrSearch = filter !== "all" || searchInput.trim().length > 0

  return (
    <View style={[styles.root, { backgroundColor: palette.canvas }]}>
      {/* Top Bar */}
      <View
        style={[
          styles.header,
          { flexDirection: rowDirection, borderBottomColor: palette.border },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          onPress={onBack}
          style={[
            styles.iconBtn,
            { backgroundColor: palette.card, borderColor: palette.borderStrong },
          ]}
        >
          <AppIcon
            name={rtl ? "arrow-right" : "arrow-left"}
            size={18}
            color={palette.textPrimary}
          />
        </Pressable>

        <View style={[styles.brandTitleWrap, { flexDirection: rowDirection }]}>
          <View style={[styles.waBadgeIcon, { backgroundColor: "rgba(22, 163, 108, 0.14)" }]}>
            <AppIcon name="whatsapp" size={19} color={WHATSAPP_BRAND_GREEN} />
          </View>
          <View style={{ flex: 1, minWidth: 0, alignItems: rtl ? "flex-end" : "flex-start" }}>
            <View style={[styles.titleLine, { flexDirection: rowDirection }]}>
              <AppText
                variant="title"
                tone="primary"
                locale={locale}
                resolvedTheme={resolvedTheme}
                numberOfLines={1}
                style={{ flexShrink: 1 }}
              >
                {ar ? "واتساب الشركة" : "Company WhatsApp"}
              </AppText>
              {queue && queue.unreadTotal > 0 ? (
                <View style={[styles.unreadTopPill, { backgroundColor: WHATSAPP_BRAND_GREEN_DARK }]}>
                  <AppText variant="caption" locale="en" resolvedTheme="dark" latinDigits style={styles.unreadPillText}>
                    {queue.unreadTotal > 99 ? "99+" : String(queue.unreadTotal)}
                  </AppText>
                </View>
              ) : null}
            </View>
            <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} numberOfLines={1}>
              {ar ? "منفصل عن محادثات البوابة الداخلية" : "Separate from internal portal chat"}
            </AppText>
          </View>
        </View>

        <View style={[styles.headerActions, { flexDirection: rowDirection }]}>
          <Pressable
            accessibilityRole="button"
            onPress={() => onChangeLocale(ar ? "en" : "ar")}
            style={[
              styles.iconBtn,
              { backgroundColor: palette.card, borderColor: palette.borderStrong },
            ]}
          >
            <AppText variant="caption" tone="primary" locale="en" resolvedTheme={resolvedTheme}>
              {ar ? "EN" : "AR"}
            </AppText>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => onChangeThemeMode(resolvedTheme === "dark" ? "light" : "dark")}
            style={[
              styles.iconBtn,
              { backgroundColor: palette.card, borderColor: palette.borderStrong },
            ]}
          >
            <AppIcon
              name={resolvedTheme === "dark" ? "sun" : "moon"}
              size={18}
              color={palette.textPrimary}
            />
          </Pressable>
        </View>
      </View>

      {/* Isolated Web Preview Switcher */}
      {Platform.OS === "web" ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[styles.chipStripContent, { flexDirection: rowDirection }]}
          style={[
            styles.chipStrip,
            { backgroundColor: palette.surface, borderBottomColor: palette.border },
          ]}
        >
          {PREVIEW_SIM_OPTIONS.map((opt) => {
            const active = previewSim === opt.id
            return (
              <Pressable
                key={opt.id}
                onPress={() => setPreviewSim(opt.id)}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: active ? palette.accent : palette.card,
                    borderColor: active ? palette.accent : palette.borderStrong,
                  },
                ]}
              >
                <AppText
                  variant="caption"
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                  style={{
                    color: active ? "#ffffff" : palette.textSecondary,
                    fontWeight: active ? "700" : "500",
                  }}
                >
                  {ar ? opt.ar : opt.en}
                </AppText>
              </Pressable>
            )
          })}
        </ScrollView>
      ) : null}

      {denied ? (
        <View style={styles.stateWrap}>
          <ErrorStateView
            title={ar ? "غير مصرح بالوصول لصندوق واتساب" : "WhatsApp Inbox Restricted"}
            description={
              ar
                ? "لا تملك صلاحية عرض محادثات واتساب الشركة (متاح فقط لأعضاء القنوات المصرح لهم من فريق العمليات أو الحسابات أو المدير العام)."
                : "You do not have access to Company WhatsApp conversations (available strictly to authorized channel members in Operations, Accounts, or Super Admin)."
            }
            retryLabel={ar ? "العودة" : "Go Back"}
            onRetry={() => {
              onUnauthorizedAccess?.()
              onBack()
            }}
            locale={locale}
            resolvedTheme={resolvedTheme}
          />
        </View>
      ) : (
        <>
          {/* Search Input + 6 Queue Filters */}
          <View
            style={[
              styles.toolsWrap,
              { backgroundColor: palette.surface, borderBottomColor: palette.border },
            ]}
          >
            <View
              style={[
                styles.searchBox,
                {
                  flexDirection: rowDirection,
                  backgroundColor: palette.card,
                  borderColor: palette.borderStrong,
                },
              ]}
            >
              <AppIcon name="search" size={17} color={palette.textTertiary} />
              <TextInput
                value={searchInput}
                onChangeText={(val) => {
                  setSearchInput(val.slice(0, WHATSAPP_MAX_QUERY_LENGTH))
                  latestScrollYRef.current = 0
                }}
                placeholder={
                  ar
                    ? "ابحث بالاسم أو الشركة أو رقم واتساب..."
                    : "Search by name, company, or phone..."
                }
                placeholderTextColor={palette.textTertiary}
                maxLength={WHATSAPP_MAX_QUERY_LENGTH}
                style={[
                  styles.searchInput,
                  { color: palette.textPrimary, textAlign },
                ]}
              />
              {searchInput.length > 0 ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={ar ? "مسح البحث" : "Clear search"}
                  onPress={() => {
                    setSearchInput("")
                    setDebouncedQuery("")
                  }}
                >
                  <AppIcon name="x" size={16} color={palette.textTertiary} />
                </Pressable>
              ) : null}
            </View>

            {/* Exact 6 Filters: All, Mine, Unassigned, Unread, Awaiting reply, Closed */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={[styles.filtersContent, { flexDirection: rowDirection }]}
              style={styles.filtersBar}
            >
              {WHATSAPP_INBOX_FILTERS.map((opt) => {
                const active = opt.key === filter
                return (
                  <Pressable
                    key={opt.key}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    onPress={() => handleSelectFilter(opt.key)}
                    style={[
                      styles.filterChip,
                      {
                        backgroundColor: active ? WHATSAPP_BRAND_GREEN_DARK : palette.card,
                        borderColor: active ? WHATSAPP_BRAND_GREEN_DARK : palette.borderStrong,
                      },
                    ]}
                  >
                    <AppText
                      variant="caption"
                      locale={locale}
                      resolvedTheme={resolvedTheme}
                      style={{
                        color: active ? "#ffffff" : palette.textPrimary,
                        fontWeight: active ? "700" : "500",
                      }}
                    >
                      {ar ? opt.ar : opt.en}
                    </AppText>
                  </Pressable>
                )
              })}
            </ScrollView>

            {/* MOB-045: Live Auto-Sync Status Strip */}
            <View style={[styles.syncStatusBar, { flexDirection: rowDirection }]}>
              <View style={[styles.syncDotRow, { flexDirection: rowDirection }]}>
                <View style={styles.liveDot} />
                <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} latinDigits>
                  {ar
                    ? `مزامنة تلقائية نشطة · آخر تحديث ${formatWhatsAppTimeLabel(lastSyncAtMs, locale, false)}`
                    : `Auto-sync live · Updated ${formatWhatsAppTimeLabel(lastSyncAtMs, locale, false)}`}
                </AppText>
              </View>
              {Platform.OS === "web" && queue?.connected && queue.rows.length > 0 ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={handleSimulateIncomingWebMessage}
                  style={[
                    styles.simIncomingBtn,
                    { borderColor: WHATSAPP_BRAND_GREEN, backgroundColor: "rgba(22, 163, 108, 0.10)" },
                  ]}
                >
                  <AppText
                    variant="caption"
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    style={{ color: WHATSAPP_BRAND_GREEN, fontWeight: "700" }}
                  >
                    {ar ? "+ رسالة واردة" : "+ Incoming"}
                  </AppText>
                </Pressable>
              ) : null}
            </View>
            {syncNotice ? (
              <View style={{ paddingHorizontal: LAYOUT.screenPadding, paddingBottom: 6 }}>
                <StateBanner
                  tone="positive"
                  message={syncNotice}
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                />
              </View>
            ) : null}
          </View>

          {/* Conversations Directory List */}
          {loadingList && !queue ? (
            <View style={styles.stateWrap}>
              <LoadingSkeletonState resolvedTheme={resolvedTheme} variant="list" rows={5} />
            </View>
          ) : listError && !queue ? (
            <View style={styles.stateWrap}>
              <ErrorStateView
                title={ar ? "تعذر تحميل صندوق واتساب" : "Could Not Load WhatsApp Inbox"}
                description={listError}
                retryLabel={ar ? "إعادة المحاولة" : "Retry"}
                onRetry={() => void fetchQueue(filter, debouncedQuery, limit)}
                locale={locale}
                resolvedTheme={resolvedTheme}
              />
            </View>
          ) : queue && !queue.connected ? (
            <View style={styles.stateWrap}>
              <EmptyStateView
                title={ar ? "قناة واتساب الشركة غير مفعّلة" : "Company WhatsApp Channel Inactive"}
                description={
                  ar
                    ? "ستظهر محادثات العملاء هنا تلقائيًا بمجرد تفعيل قناة واتساب الشركة على الخادم."
                    : "Customer WhatsApp messages will appear here automatically once the company channel is enabled."
                }
                actionLabel={ar ? "إعادة التحقق" : "Refresh Status"}
                onActionPress={() => void fetchQueue(filter, debouncedQuery, limit, { isRefresh: true })}
                locale={locale}
                resolvedTheme={resolvedTheme}
              />
            </View>
          ) : !queue || queue.rows.length === 0 ? (
            <View style={styles.stateWrap}>
              <EmptyStateView
                title={
                  hasActiveFilterOrSearch
                    ? ar
                      ? "لا توجد محادثات مطابقة"
                      : "No Matching Conversations"
                    : ar
                      ? "لا توجد محادثات واتساب بعد"
                      : "No WhatsApp Conversations Yet"
                }
                description={
                  hasActiveFilterOrSearch
                    ? ar
                      ? "جرّب تغيير الفلتر أو البحث باسم أو رقم آخر."
                      : "Try clearing filters or searching by another name, company, or phone."
                    : ar
                      ? "عند وصول رسائل عملاء جديدة على رقم الشركة ستظهر هنا مصنفة حسب القسم."
                      : "Incoming customer messages to the company WhatsApp number will appear here."
                }
                actionLabel={hasActiveFilterOrSearch ? (ar ? "مسح الفلاتر" : "Clear Filters") : undefined}
                onActionPress={hasActiveFilterOrSearch ? handleResetFilters : undefined}
                locale={locale}
                resolvedTheme={resolvedTheme}
              />
            </View>
          ) : (
            <ScrollView
              ref={listScrollRef}
              contentContainerStyle={styles.listContent}
              showsVerticalScrollIndicator={false}
              onScroll={handleListScroll}
              scrollEventThrottle={80}
              refreshControl={
                <RefreshControl
                  refreshing={refreshingList}
                  onRefresh={() => void fetchQueue(filter, debouncedQuery, limit, { isRefresh: true })}
                  tintColor={WHATSAPP_BRAND_GREEN}
                />
              }
            >
              {queue.rows.map((row) => {
                const title = formatWhatsAppDisplayTitle(row)
                const statusMeta = resolveWhatsAppConversationStatusMeta(row, locale)
                const assigneeLabel = resolveWhatsAppAssigneeLabel(row, locale)
                const deptLabel = formatWhatsAppDepartment(row.department, locale)
                const isSelected = row.id === selectedId

                return (
                  <Pressable
                    key={row.id}
                    accessibilityRole="button"
                    onPress={() => handleOpenConversation(row)}
                    style={[
                      styles.convCard,
                      {
                        backgroundColor: palette.card,
                        borderColor: isSelected
                          ? WHATSAPP_BRAND_GREEN
                          : row.unread > 0
                            ? "rgba(22, 163, 108, 0.45)"
                            : palette.border,
                        borderWidth: isSelected ? 1.5 : 1,
                      },
                    ]}
                  >
                    {/* Top Row: Avatar + Name + Time + Unread */}
                    <View style={[styles.convTopRow, { flexDirection: rowDirection }]}>
                      <View
                        style={[
                          styles.avatarCircle,
                          {
                            backgroundColor:
                              row.unread > 0
                                ? "rgba(22, 163, 108, 0.16)"
                                : palette.surface,
                          },
                        ]}
                      >
                        <AppText
                          variant="bodyStrong"
                          locale="en"
                          resolvedTheme={resolvedTheme}
                          style={{
                            color: row.unread > 0 ? WHATSAPP_BRAND_GREEN : palette.textSecondary,
                          }}
                        >
                          {getInitials(title)}
                        </AppText>
                      </View>

                      <View style={{ flex: 1, alignItems: rtl ? "flex-end" : "flex-start", gap: 2 }}>
                        <View style={[styles.convNameLine, { flexDirection: rowDirection }]}>
                          <AppText
                            variant="bodyStrong"
                            tone="primary"
                            locale={locale}
                            resolvedTheme={resolvedTheme}
                            numberOfLines={1}
                            style={{ flex: 1, textAlign }}
                          >
                            {title}
                          </AppText>
                          <AppText
                            variant="caption"
                            tone="tertiary"
                            locale="en"
                            resolvedTheme={resolvedTheme}
                            latinDigits
                          >
                            {formatWhatsAppTimeLabel(row.updatedAt, locale, true)}
                          </AppText>
                        </View>

                        {/* Linked Company + Phone */}
                        <View style={[styles.companyLine, { flexDirection: rowDirection }]}>
                          <AppIcon name="company" size={12} color={palette.textTertiary} />
                          <AppText
                            variant="caption"
                            tone="secondary"
                            locale={locale}
                            resolvedTheme={resolvedTheme}
                            numberOfLines={1}
                            style={{ flex: 1, textAlign }}
                          >
                            {row.company
                              ? `${row.company} · +${row.contactWaId}`
                              : `+${row.contactWaId}`}
                          </AppText>
                        </View>
                      </View>
                    </View>

                    {/* Message Preview Line + Unread Count */}
                    <View style={[styles.previewRow, { flexDirection: rowDirection }]}>
                      <AppText
                        variant="body"
                        tone={row.unread > 0 ? "primary" : "secondary"}
                        locale={locale}
                        resolvedTheme={resolvedTheme}
                        numberOfLines={2}
                        style={{ flex: 1, textAlign, fontWeight: row.unread > 0 ? "600" : "400" }}
                      >
                        {formatWhatsAppPreviewLine(row, locale)}
                      </AppText>
                      {row.unread > 0 ? (
                        <View style={[styles.unreadBadge, { backgroundColor: WHATSAPP_BRAND_GREEN_DARK }]}>
                          <AppText variant="caption" locale="en" resolvedTheme="dark" latinDigits style={styles.unreadPillText}>
                            {row.unread > 99 ? "99+" : String(row.unread)}
                          </AppText>
                        </View>
                      ) : null}
                    </View>

                    {/* Metadata Badges: Department · Assigned Staff · Status */}
                    <View
                      style={[
                        styles.metaBadgesRow,
                        { flexDirection: rowDirection, borderTopColor: palette.border },
                      ]}
                    >
                      <StatusBadge
                        label={deptLabel}
                        tone="info"
                        locale={locale}
                        resolvedTheme={resolvedTheme}
                      />
                      <StatusBadge
                        label={assigneeLabel}
                        tone={row.mine ? "positive" : "neutral"}
                        locale={locale}
                        resolvedTheme={resolvedTheme}
                      />
                      <StatusBadge
                        label={statusMeta.label}
                        tone={statusMeta.tone}
                        locale={locale}
                        resolvedTheme={resolvedTheme}
                      />
                    </View>
                  </Pressable>
                )
              })}

              {queue.more ? (
                limit < WHATSAPP_MAX_LIMIT ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setLimit((prev) => Math.min(WHATSAPP_MAX_LIMIT, prev + 50))}
                    style={[
                      styles.loadMoreBtn,
                      { backgroundColor: palette.card, borderColor: palette.borderStrong },
                    ]}
                  >
                    <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                      {ar ? "عرض المزيد من المحادثات" : "Load more conversations"}
                    </AppText>
                  </Pressable>
                ) : (
                  <AppText
                    variant="caption"
                    tone="tertiary"
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    align="center"
                  >
                    {ar ? "ضيّق البحث لعرض المزيد من النتائج" : "Narrow your search to see more results"}
                  </AppText>
                )
              ) : null}
            </ScrollView>
          )}
        </>
      )}

      {authorizedForShortcut || Platform.OS === "web" ? (
        <TeamBottomNav
          activeTab="staff_more"
          capabilities={capabilities}
          locale={locale}
          resolvedTheme={resolvedTheme}
          whatsAppUnreadBadge={queue?.unreadTotal ?? null}
          onSelectTab={onSelectBottomTab}
        />
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: LAYOUT.screenPadding,
    paddingVertical: 10,
    borderBottomWidth: 1,
    gap: 10,
  },
  brandTitleWrap: { flex: 1, minWidth: 0, alignItems: "center", gap: 9 },
  waBadgeIcon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  titleLine: { alignItems: "center", gap: 6, maxWidth: "100%" },
  unreadTopPill: {
    minWidth: 20,
    height: 20,
    paddingHorizontal: 6,
    borderRadius: RADIUS.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  unreadPillText: {
    color: "#ffffff",
    fontSize: 11,
    lineHeight: 14,
    fontWeight: "700",
  },
  headerActions: { alignItems: "center", gap: 6 },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  chipStrip: { flexGrow: 0, minHeight: 50, maxHeight: 56, borderBottomWidth: 1 },
  chipStripContent: {
    paddingHorizontal: LAYOUT.screenPadding,
    paddingVertical: 10,
    gap: 8,
    alignItems: "center",
  },
  toolsWrap: {
    paddingTop: 10,
    paddingBottom: 4,
    borderBottomWidth: 1,
    gap: 6,
  },
  searchBox: {
    marginHorizontal: LAYOUT.screenPadding,
    height: 42,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    alignItems: "center",
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    height: 40,
  },
  filtersBar: { flexGrow: 0, minHeight: 48, maxHeight: 54 },
  filtersContent: {
    paddingHorizontal: LAYOUT.screenPadding,
    paddingVertical: 8,
    gap: 8,
    alignItems: "center",
  },
  filterChip: {
    paddingHorizontal: 13,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  stateWrap: {
    flex: 1,
    padding: LAYOUT.screenPadding,
    justifyContent: "center",
  },
  listContent: {
    padding: LAYOUT.screenPadding,
    gap: 12,
    paddingBottom: 28,
  },
  convCard: {
    borderRadius: 16,
    padding: 14,
    gap: 10,
  },
  convTopRow: { alignItems: "center", gap: 10 },
  avatarCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
  },
  convNameLine: { alignItems: "center", gap: 8, width: "100%" },
  companyLine: { alignItems: "center", gap: 5, width: "100%" },
  previewRow: { alignItems: "center", gap: 10 },
  unreadBadge: {
    minWidth: 22,
    height: 22,
    paddingHorizontal: 6,
    borderRadius: RADIUS.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  metaBadgesRow: {
    flexWrap: "wrap",
    gap: 6,
    paddingTop: 10,
    borderTopWidth: 1,
  },
  loadMoreBtn: {
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  threadIdentity: { flex: 1, alignItems: "center", gap: 10 },
  avatarSm: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
  },
  metaStrip: {
    alignItems: "center",
    gap: 8,
    paddingHorizontal: LAYOUT.screenPadding,
    paddingVertical: 9,
    borderBottomWidth: 1,
  },
  threadScroll: {
    padding: LAYOUT.screenPadding,
    gap: 10,
    paddingBottom: 24,
  },
  bubbleWrap: { width: "100%" },
  bubble: {
    maxWidth: "85%",
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 13,
    paddingVertical: 10,
  },
  readOnlyFooter: {
    padding: 12,
    borderTopWidth: 1,
  },
  readRetryBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: LAYOUT.screenPadding,
    paddingVertical: 10,
    borderTopWidth: 1,
  },
  readRetryBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
  },
  syncStatusBar: {
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: LAYOUT.screenPadding,
    paddingBottom: 6,
    gap: 8,
  },
  syncDotRow: {
    alignItems: "center",
    gap: 6,
  },
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: WHATSAPP_BRAND_GREEN,
  },
  simIncomingBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  detailCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    gap: 4,
  },
})
