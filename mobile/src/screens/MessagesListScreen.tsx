/**
 * MOB-026 — Customer Messages Inbox Screen
 * (Matched to Official Figma `Messages` `4:64599`, `4:64665`, `4:64731`, `4:64797`).
 *
 * Guarantees:
 * - Lists ONLY authorized customer-team direct conversations (NEVER displays internal
 *   team or group conversations to customers).
 * - Displays staff participant name, latest message preview with natural BiDi direction,
 *   unread count badge, timestamp, and account-scoped unsent draft indicator.
 * - Live syncs via `subscribePortalLiveEvents` + connectivity/foreground refresh.
 */

import React, { useCallback, useEffect, useMemo, useState } from "react"
import {
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native"
import { FigmaBackHeader } from "../components/navigation/GuestHeader"
import {
  EmptyStateView,
  ErrorStateView,
  LoadingSkeletonState,
} from "../components/states/SharedStates"
import { StateBanner } from "../components/ui"
import { AppIcon } from "../components/ui/AppIcon"
import { AppText } from "../components/ui/AppText"
import { subscribePortalLiveEvents } from "../notifications/portalEventsClient"
import { useConnectivityRefresh } from "../offline/useConnectivityRefresh"
import {
  createIsolatedWebPreviewConversations,
  detectMessageTextDirection,
  parseChatConversationsResponse,
  type ChatConversationSummary,
} from "../portal/chatCore"
import { mobileChatDraftStore } from "../portal/chatStorage"
import { isRtlLocale, type AppLocale } from "../i18n/translations"
import type { NileLinkMobileApiClient } from "../services/apiClient"
import { NileLinkApiError, type MobileUserRole } from "../services/apiContract"
import {
  getPalette,
  LAYOUT,
  RADIUS,
  type ResolvedTheme,
  type ThemeMode,
} from "../theme/tokens"

export type MessagesListPreviewSim = "normal" | "empty"

export interface MessagesListScreenProps {
  apiClient: NileLinkMobileApiClient
  accountScopeUserId?: string | null
  viewerRole?: MobileUserRole | null
  previewSim?: MessagesListPreviewSim
  statusBanner?: string | null
  locale: AppLocale
  themeMode: ThemeMode
  resolvedTheme: ResolvedTheme
  onChangeLocale: (locale: AppLocale) => void
  onChangeThemeMode: (mode: ThemeMode) => void
  onBack: () => void
  onOpenConversation: (conversation: ChatConversationSummary) => void
  onSessionExpired?: () => void
}

function formatRelativeTime(iso: string, locale: AppLocale): string {
  const ts = Date.parse(iso)
  if (!Number.isFinite(ts)) return ""
  const diffMin = Math.max(0, Math.floor((Date.now() - ts) / 60_000))
  const ar = locale === "ar"
  if (diffMin < 1) return ar ? "الآن" : "Now"
  if (diffMin < 60) return ar ? `منذ ${diffMin} د` : `${diffMin}m`
  const diffHours = Math.floor(diffMin / 60)
  if (diffHours < 24) return ar ? `منذ ${diffHours} س` : `${diffHours}h`
  const diffDays = Math.floor(diffHours / 24)
  return ar ? `منذ ${diffDays} ي` : `${diffDays}d`
}

function initialsFromTitle(title: string): string {
  const clean = title.replace(/·.*/g, "").trim()
  const parts = clean.split(/\s+/).filter(Boolean)
  if (parts.length === 0) return "NL"
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase()
  return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase()
}

export function MessagesListScreen({
  apiClient,
  accountScopeUserId = null,
  viewerRole = "customer_admin",
  previewSim = "normal",
  statusBanner = null,
  locale,
  resolvedTheme,
  onChangeLocale,
  onChangeThemeMode,
  onBack,
  onOpenConversation,
  onSessionExpired,
}: MessagesListScreenProps) {
  const palette = getPalette(resolvedTheme)
  const heroBg = resolvedTheme === "dark" ? "#1e1c1a" : "#161616"
  const heroText = "#f2eee6"
  const heroMuted = "#b8b0a4"
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"
  const textAlign = rtl ? "right" : "left"
  const ar = locale === "ar"

  const [conversations, setConversations] = useState<ChatConversationSummary[]>(() => {
    if (Platform.OS === "web") {
      return previewSim === "empty"
        ? []
        : createIsolatedWebPreviewConversations(locale).conversations
    }
    return []
  })
  const [draftSnippets, setDraftSnippets] = useState<Record<string, string>>({})
  const [searchQuery, setSearchQuery] = useState("")
  const [loading, setLoading] = useState(Platform.OS !== "web")
  const [refreshing, setRefreshing] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)

  const effectiveUserId =
    accountScopeUserId ?? apiClient.scopeGuard.getScope()?.userId ?? "usr_prev_customer_a"

  const hydrateDraftSnippets = useCallback(
    async (list: readonly ChatConversationSummary[]) => {
      if (!effectiveUserId || list.length === 0) {
        setDraftSnippets({})
        return
      }
      const pairs = await Promise.all(
        list.map(async (c) => [c.id, await mobileChatDraftStore.readDraft(effectiveUserId, c.id)] as const),
      )
      const map: Record<string, string> = {}
      for (const [id, text] of pairs) {
        if (text.trim()) map[id] = text.trim()
      }
      setDraftSnippets(map)
    },
    [effectiveUserId],
  )

  const fetchConversations = useCallback(
    async (opts: { isRefresh?: boolean } = {}) => {
      if (opts.isRefresh) setRefreshing(true)
      setLoadError(null)

      if (Platform.OS === "web") {
        await new Promise((r) => setTimeout(r, 120))
        const next =
          previewSim === "empty"
            ? []
            : createIsolatedWebPreviewConversations(locale).conversations
        setConversations(next)
        await hydrateDraftSnippets(next)
        setLoading(false)
        setRefreshing(false)
        return
      }

      try {
        const raw = await apiClient.listChatConversations()
        const parsed = parseChatConversationsResponse(raw, viewerRole)
        setConversations(parsed.conversations)
        await hydrateDraftSnippets(parsed.conversations)
      } catch (err) {
        if (err instanceof NileLinkApiError && err.code === "session_expired") {
          onSessionExpired?.()
          setLoadError(
            ar
              ? "انتهت الجلسة — يرجى تسجيل الدخول مجددًا لعرض محادثاتك."
              : "Session expired — please sign in again to view your messages.",
          )
          return
        }
        setLoadError(
          ar
            ? "تعذر تحميل المحادثات حاليًا. تحقق من الاتصال وأعد المحاولة."
            : "Could not load conversations right now. Check your connection and retry.",
        )
      } finally {
        setLoading(false)
        setRefreshing(false)
      }
    },
    [apiClient, ar, hydrateDraftSnippets, locale, onSessionExpired, previewSim, viewerRole],
  )

  useEffect(() => {
    void fetchConversations()
  }, [fetchConversations])

  useConnectivityRefresh({
    onReconnectOrForeground: () => {
      if (Platform.OS !== "web") {
        void fetchConversations({ isRefresh: true })
      }
    },
  })

  useEffect(() => {
    if (Platform.OS === "web") return
    const stop = subscribePortalLiveEvents({
      url: apiClient.getPortalEventsUrl(),
      onEvent: (evtType) => {
        if (evtType === "notification" || evtType === "request_updated") {
          void fetchConversations({ isRefresh: true })
        }
      },
      onReconnectRefetch: () => {
        void fetchConversations({ isRefresh: true })
      },
    })
    return () => stop()
  }, [apiClient, fetchConversations])

  const filteredConversations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return conversations
    return conversations.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.lastMessage.toLowerCase().includes(q) ||
        (draftSnippets[c.id]?.toLowerCase().includes(q) ?? false),
    )
  }, [conversations, draftSnippets, searchQuery])

  const totalUnread = useMemo(
    () => conversations.reduce((sum, c) => sum + c.unread, 0),
    [conversations],
  )

  return (
    <View style={[styles.root, { backgroundColor: palette.canvas }]}>
      <FigmaBackHeader
        title={ar ? "المحادثات" : "Messages"}
        locale={locale}
        resolvedTheme={resolvedTheme}
        onBackPress={onBack}
        trailingIcon={resolvedTheme === "dark" ? "sun" : "moon"}
        trailingLabel={resolvedTheme === "dark" ? "Light theme" : "Dark theme"}
        onTrailingPress={() => onChangeThemeMode(resolvedTheme === "dark" ? "light" : "dark")}
      />

      <View
        style={[
          styles.toolbarStrip,
          { flexDirection: rowDirection, borderBottomColor: palette.border },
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
          <AppIcon name="search" size={16} color={palette.textTertiary} />
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder={
              ar ? "ابحث في محادثات فريق نايل لينك..." : "Search NileLink team messages..."
            }
            placeholderTextColor={palette.textTertiary}
            style={[styles.searchInput, { color: palette.textPrimary, textAlign }]}
          />
          {searchQuery ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => setSearchQuery("")}
              hitSlop={8}
            >
              <AppIcon name="x" size={15} color={palette.textTertiary} />
            </Pressable>
          ) : null}
        </View>

        <Pressable
          accessibilityRole="button"
          onPress={() => onChangeLocale(ar ? "en" : "ar")}
          style={[
            styles.langPill,
            { backgroundColor: palette.card, borderColor: palette.borderStrong },
          ]}
        >
          <AppText variant="caption" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
            {ar ? "EN" : "ع"}
          </AppText>
        </Pressable>
      </View>

      <ScrollView
        style={styles.root}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void fetchConversations({ isRefresh: true })}
            tintColor={palette.accent}
          />
        }
      >
        {statusBanner ? (
          <StateBanner
            tone="warning"
            message={statusBanner}
            locale={locale}
            resolvedTheme={resolvedTheme}
          />
        ) : null}

        {/* Unread summary banner */}
        {!loading && !loadError && totalUnread > 0 ? (
          <View style={[styles.unreadHero, { backgroundColor: heroBg, flexDirection: rowDirection }]}>
            <View style={styles.heroIconWrap}>
              <AppIcon name="message-square" size={20} color="#df7b4f" />
            </View>
            <View style={styles.flexOne}>
              <AppText variant="bodyStrong" locale={locale} resolvedTheme="dark" style={{ color: heroText }}>
                {ar
                  ? `لديك ${totalUnread} رسائل غير مقروءة`
                  : `You have ${totalUnread} unread messages`}
              </AppText>
              <AppText variant="caption" locale={locale} resolvedTheme="dark" style={{ color: heroMuted }}>
                {ar
                  ? "تتم مزامنة الردود وحالة القراءة فوريًا بين التطبيق والموقع."
                  : "Replies and read receipts stay synced live between mobile & web."}
              </AppText>
            </View>
          </View>
        ) : null}

        {loading ? (
          <LoadingSkeletonState resolvedTheme={resolvedTheme} variant="list" rows={4} />
        ) : loadError ? (
          <ErrorStateView
            title={ar ? "تعذر تحميل المحادثات" : "Unable to load messages"}
            description={loadError}
            retryLabel={ar ? "إعادة المحاولة" : "Retry"}
            locale={locale}
            resolvedTheme={resolvedTheme}
            onRetry={() => void fetchConversations({ isRefresh: true })}
          />
        ) : filteredConversations.length === 0 ? (
          <EmptyStateView
            title={
              searchQuery.trim()
                ? ar
                  ? "لا توجد نتائج مطابقة"
                  : "No matching conversations"
                : ar
                  ? "لا توجد محادثات حالية"
                  : "No messages yet"
            }
            description={
              searchQuery.trim()
                ? ar
                  ? "جرّب كلمة بحث أخرى أو امسح مربع البحث."
                  : "Try a different keyword or clear the search input."
                : ar
                  ? "عندما يتواصل معك فريق العمليات أو التخليص الجمركي بخصوص طلباتك ستظهر المحادثة هنا مباشرة."
                  : "When our operations or customs team messages you about your requests, the conversation will appear here."
            }
            actionLabel={searchQuery.trim() ? (ar ? "مسح البحث" : "Clear search") : undefined}
            onActionPress={searchQuery.trim() ? () => setSearchQuery("") : undefined}
            locale={locale}
            resolvedTheme={resolvedTheme}
          />
        ) : (
          filteredConversations.map((conv) => {
            const draft = draftSnippets[conv.id]
            const previewText = draft || conv.lastMessage || (ar ? "لا توجد رسائل بعد" : "No messages yet")
            const bidi = detectMessageTextDirection(previewText, locale)
            const hasUnread = conv.unread > 0

            return (
              <Pressable
                key={conv.id}
                accessibilityRole="button"
                onPress={() => onOpenConversation(conv)}
                style={[
                  styles.threadCard,
                  {
                    flexDirection: rowDirection,
                    backgroundColor: palette.card,
                    borderColor: hasUnread ? palette.accent : palette.border,
                  },
                ]}
              >
                <View
                  style={[
                    styles.avatarCircle,
                    {
                      backgroundColor: hasUnread ? palette.accentSoft : palette.surface,
                      borderColor: hasUnread ? palette.accent : palette.border,
                    },
                  ]}
                >
                  <AppText
                    variant="bodyStrong"
                    tone={hasUnread ? "accent" : "primary"}
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                  >
                    {initialsFromTitle(conv.title)}
                  </AppText>
                </View>

                <View style={styles.flexOne}>
                  <View style={[styles.rowBetween, { flexDirection: rowDirection }]}>
                    <AppText
                      variant="bodyStrong"
                      tone="primary"
                      locale={locale}
                      resolvedTheme={resolvedTheme}
                      numberOfLines={1}
                      style={styles.flexOne}
                    >
                      {conv.title}
                    </AppText>
                    <AppText
                      variant="caption"
                      tone={hasUnread ? "accent" : "tertiary"}
                      locale={locale}
                      resolvedTheme={resolvedTheme}
                      latinDigits
                    >
                      {formatRelativeTime(conv.updatedAt, locale)}
                    </AppText>
                  </View>

                  <View style={[styles.previewRow, { flexDirection: rowDirection }]}>
                    <AppText
                      variant="caption"
                      tone={draft ? "accent" : hasUnread ? "primary" : "secondary"}
                      locale={bidi.direction === "rtl" ? "ar" : "en"}
                      resolvedTheme={resolvedTheme}
                      numberOfLines={2}
                      style={[
                        styles.flexOne,
                        {
                          textAlign: bidi.direction === "rtl" ? "right" : "left",
                          writingDirection: bidi.direction,
                        },
                      ]}
                    >
                      {draft ? `${ar ? "مسودة: " : "Draft: "}${draft}` : previewText}
                    </AppText>

                    {hasUnread ? (
                      <View style={[styles.unreadBadge, { backgroundColor: palette.accent }]}>
                        <AppText
                          variant="caption"
                          locale="en"
                          resolvedTheme="dark"
                          latinDigits
                          style={styles.unreadBadgeText}
                        >
                          {conv.unread > 99 ? "99+" : conv.unread}
                        </AppText>
                      </View>
                    ) : null}
                  </View>
                </View>
              </Pressable>
            )
          })
        )}
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  toolbarStrip: {
    paddingHorizontal: LAYOUT.screenPadding,
    paddingBottom: 10,
    gap: 8,
    alignItems: "center",
    borderBottomWidth: 1,
  },
  searchBox: {
    flex: 1,
    minHeight: 42,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    alignItems: "center",
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 8,
  },
  langPill: {
    minHeight: 42,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  scrollContent: {
    paddingHorizontal: LAYOUT.screenPadding,
    paddingTop: 12,
    paddingBottom: 28,
    gap: 12,
  },
  unreadHero: {
    borderRadius: 20,
    padding: 15,
    alignItems: "center",
    gap: 12,
  },
  heroIconWrap: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: "rgba(223, 123, 79, 0.16)",
    alignItems: "center",
    justifyContent: "center",
  },
  threadCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 14,
    alignItems: "center",
    gap: 12,
  },
  avatarCircle: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  rowBetween: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  previewRow: {
    alignItems: "center",
    gap: 8,
    marginTop: 4,
  },
  unreadBadge: {
    minWidth: 24,
    height: 24,
    paddingHorizontal: 7,
    borderRadius: RADIUS.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  unreadBadgeText: {
    color: "#ffffff",
    fontSize: 11,
    fontWeight: "700",
  },
  flexOne: {
    flex: 1,
  },
})
