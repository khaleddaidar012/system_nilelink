/**
 * MOB-026 — Live Chat Thread Screen
 * (Matched to Official Figma `Chat` `4:64864`, `4:64933`, `4:65002`, `4:65071`).
 *
 * Guarantees:
 * - Re-verifies active server membership on EVERY open; if membership was revoked (403/404),
 *   immediately clears local draft & state and displays ZERO previous messages (MOB-026 AC #2).
 * - Loads older paginated messages (`before=<oldestSequence>`) smoothly WITHOUT scroll jump.
 * - Sends text (1..4000 chars) with a FIXED UUID v4 `clientMessageId` per message attempt;
 *   on network failure shows failed state + inline Retry reusing the EXACT SAME UUID so
 *   retrying NEVER creates two duplicate messages (MOB-026 AC #1).
 * - Saves unsent draft strictly scoped to `(userId, conversationId)` encrypted at rest.
 * - Handles mixed Arabic + English (BiDi) text naturally per message bubble.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native"
import { SafeAreaView } from "react-native-safe-area-context"
import { FigmaBackHeader } from "../components/navigation/GuestHeader"
import { FigmaActionButton } from "../components/navigation/StickyActionBar"
import {
  ErrorStateView,
  LoadingSkeletonState,
} from "../components/states/SharedStates"
import { StateBanner } from "../components/ui"
import { AppIcon } from "../components/ui/AppIcon"
import { AppText } from "../components/ui/AppText"
import { subscribePortalLiveEvents } from "../notifications/portalEventsClient"
import { useConnectivityRefresh } from "../offline/useConnectivityRefresh"
import {
  ChatSendController,
  computeChatMessageDeliveryState,
  createIsolatedWebPreviewThreadMessages,
  detectMessageTextDirection,
  MAX_CHAT_MESSAGE_LENGTH,
  mergeIncomingChatMessages,
  mergeOlderChatMessages,
  openConversationWithMembershipCheck,
  parseChatMessagesResponse,
  validateChatMessageText,
  type ChatMessageItem,
  type ChatParticipant,
  type ChatReadReceipt,
  type ChatReplyPreview,
} from "../portal/chatCore"
import { mobileChatDraftStore } from "../portal/chatStorage"
import { isRtlLocale, type AppLocale } from "../i18n/translations"
import type { NileLinkMobileApiClient } from "../services/apiClient"
import {
  getPalette,
  LAYOUT,
  RADIUS,
  type ResolvedTheme,
  type ThemeMode,
} from "../theme/tokens"

export type ChatThreadPreviewSim = "normal" | "send_fail" | "revoked"

export interface ChatThreadScreenProps {
  apiClient: NileLinkMobileApiClient
  conversationId: string
  conversationTitle?: string
  accountScopeUserId?: string | null
  currentUserName?: string | null
  previewSim?: ChatThreadPreviewSim
  locale: AppLocale
  themeMode: ThemeMode
  resolvedTheme: ResolvedTheme
  onChangeLocale: (locale: AppLocale) => void
  onChangeThemeMode: (mode: ThemeMode) => void
  onBack: () => void
  onSessionExpired?: () => void
}

function formatMessageClock(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ""
  const hh = String(d.getHours()).padStart(2, "0")
  const mm = String(d.getMinutes()).padStart(2, "0")
  return `${hh}:${mm}`
}

export function ChatThreadScreen({
  apiClient,
  conversationId,
  conversationTitle,
  accountScopeUserId = null,
  currentUserName = null,
  previewSim = "normal",
  locale,
  resolvedTheme,
  onChangeLocale,
  onChangeThemeMode,
  onBack,
  onSessionExpired,
}: ChatThreadScreenProps) {
  const palette = getPalette(resolvedTheme)
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"
  const ar = locale === "ar"

  const effectiveUserId =
    accountScopeUserId ?? apiClient.scopeGuard.getScope()?.userId ?? "usr_prev_customer_a"

  const currentSender: ChatParticipant = useMemo(
    () => ({
      id: effectiveUserId,
      name: currentUserName || (ar ? "حساب الشركة" : "Company Account"),
      username: "",
      role: "customer_admin",
      status: "active",
    }),
    [ar, currentUserName, effectiveUserId],
  )

  const [accessState, setAccessState] = useState<
    "verifying" | "authorized" | "membership_revoked" | "error"
  >(() => (Platform.OS === "web" && previewSim === "revoked" ? "membership_revoked" : "verifying"))
  const [loadError, setLoadError] = useState<string | null>(null)
  const [messages, setMessages] = useState<ChatMessageItem[]>([])
  const [readBy, setReadBy] = useState<ChatReadReceipt[]>([])
  const [hasMoreOlder, setHasMoreOlder] = useState(false)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [draftText, setDraftText] = useState("")
  const [replyTarget, setReplyTarget] = useState<ChatReplyPreview | null>(null)
  const [composerNotice, setComposerNotice] = useState<string | null>(null)

  const scrollRef = useRef<React.ComponentRef<typeof ScrollView> | null>(null)
  const scrollOffsetYRef = useRef(0)
  const contentHeightRef = useRef(0)
  const pendingPrependCompensationRef = useRef(false)
  const previewSeqRef = useRef(14)
  const previewFailOnceRef = useRef(previewSim === "send_fail")
  const previewOlderLoadedRef = useRef(false)
  const lastSequenceRef = useRef(0)

  const sendController = useMemo(() => {
    if (Platform.OS === "web") {
      return new ChatSendController(async ({ conversationId: convId, text, clientMessageId, replyTo }) => {
        await new Promise((r) => setTimeout(r, 260))
        if (previewFailOnceRef.current) {
          previewFailOnceRef.current = false
          throw new Error(
            ar
              ? "تعذر الإرسال — انقطع الاتصال مؤقتًا. أعد المحاولة بنفس المعرّف دون تكرار."
              : "Delivery failed — temporary network drop. Tap Retry with the same UUID (no duplicate).",
          )
        }
        previewSeqRef.current += 1
        const seq = previewSeqRef.current
        const replyMsg = replyTo ? messages.find((m) => m.id === replyTo) : null
        return {
          replayed: previewSim === "send_fail",
          message: {
            _id: `msg_prev_${seq}`,
            conversationId: convId,
            senderId: currentSender.id,
            sender: currentSender,
            recipientIds: ["usr_prev_staff_ops"],
            clientMessageId,
            text,
            sequence: seq,
            createdAt: new Date().toISOString(),
            replyTo: replyMsg
              ? { id: replyMsg.id, name: replyMsg.sender.name, text: replyMsg.text.slice(0, 120) }
              : null,
          },
        }
      })
    }
    return new ChatSendController((payload) => apiClient.sendChatMessage(payload))
  }, [apiClient, ar, currentSender, messages, previewSim])

  // Verify membership FIRST on every mount/conversation switch (NEVER show cached text if revoked!)
  const verifyAndOpen = useCallback(async () => {
    setAccessState("verifying")
    setLoadError(null)
    setMessages([])

    if (Platform.OS === "web") {
      await new Promise((r) => setTimeout(r, 120))
      if (previewSim === "revoked") {
        await mobileChatDraftStore.clearDraft(effectiveUserId, conversationId)
        setMessages([])
        setDraftText("")
        setAccessState("membership_revoked")
        return
      }
      const { initialPage } = createIsolatedWebPreviewThreadMessages(conversationId, locale)
      previewOlderLoadedRef.current = false
      previewSeqRef.current = initialPage.lastSequence
      lastSequenceRef.current = initialPage.lastSequence
      setMessages(initialPage.messages)
      setReadBy(initialPage.readBy)
      setHasMoreOlder(initialPage.hasMore)
      const savedDraft = await mobileChatDraftStore.readDraft(effectiveUserId, conversationId)
      setDraftText(savedDraft)
      setAccessState("authorized")
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: false }), 50)
      return
    }

    const outcome = await openConversationWithMembershipCheck({
      userId: effectiveUserId,
      conversationId,
      draftStore: mobileChatDraftStore,
      fetchMessages: (id) => apiClient.listChatMessages({ conversationId: id }),
    })

    if (outcome.status === "session_expired") {
      onSessionExpired?.()
      setAccessState("error")
      setLoadError(ar ? "انتهت الجلسة — يرجى تسجيل الدخول مجددًا." : "Session expired — please sign in again.")
      return
    }
    if (outcome.status === "membership_revoked") {
      setMessages([])
      setDraftText("")
      setAccessState("membership_revoked")
      return
    }
    if (outcome.status === "error") {
      setAccessState("error")
      setLoadError(outcome.errorMessage)
      return
    }

    setMessages(outcome.page.messages)
    setReadBy(outcome.page.readBy)
    setHasMoreOlder(outcome.page.hasMore)
    lastSequenceRef.current = outcome.page.lastSequence
    const savedDraft = await mobileChatDraftStore.readDraft(effectiveUserId, conversationId)
    setDraftText(savedDraft)
    setAccessState("authorized")

    if (outcome.page.lastSequence > 0) {
      void apiClient
        .markChatRead({ conversationId, sequence: outcome.page.lastSequence })
        .catch(() => undefined)
    }
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: false }), 60)
  }, [apiClient, ar, conversationId, effectiveUserId, locale, onSessionExpired, previewSim])

  useEffect(() => {
    void verifyAndOpen()
  }, [verifyAndOpen])

  // Incremental sync (`after=<lastSequence>`) for live web <-> mobile replies
  const syncNewerMessages = useCallback(async () => {
    if (accessState !== "authorized" || Platform.OS === "web") return
    try {
      const raw = await apiClient.listChatMessages({
        conversationId,
        after: lastSequenceRef.current > 0 ? lastSequenceRef.current : undefined,
      })
      const parsed = parseChatMessagesResponse(raw)
      if (parsed.messages.length > 0) {
        setMessages((prev) => mergeIncomingChatMessages(prev, parsed.messages))
        lastSequenceRef.current = Math.max(lastSequenceRef.current, parsed.lastSequence)
        void apiClient
          .markChatRead({ conversationId, sequence: lastSequenceRef.current })
          .catch(() => undefined)
      }
      if (parsed.readBy.length > 0) {
        setReadBy(parsed.readBy)
      }
    } catch (err) {
      // If membership was revoked mid-session, immediately lock out and wipe previous messages!
      const status =
        err && typeof err === "object" && "httpStatus" in err
          ? Number((err as { httpStatus?: number }).httpStatus)
          : 0
      if (status === 403 || status === 404) {
        await mobileChatDraftStore.clearDraft(effectiveUserId, conversationId)
        setMessages([])
        setDraftText("")
        setAccessState("membership_revoked")
      }
    }
  }, [accessState, apiClient, conversationId, effectiveUserId])

  useConnectivityRefresh({
    onReconnectOrForeground: () => {
      void syncNewerMessages()
    },
  })

  useEffect(() => {
    if (Platform.OS === "web" || accessState !== "authorized") return
    const stop = subscribePortalLiveEvents({
      url: apiClient.getPortalEventsUrl(),
      onEvent: () => {
        void syncNewerMessages()
      },
      onReconnectRefetch: () => {
        void syncNewerMessages()
      },
    })
    const poll = setInterval(() => {
      void syncNewerMessages()
    }, 12_000)
    return () => {
      stop()
      clearInterval(poll)
    }
  }, [accessState, apiClient, syncNewerMessages])

  // Load older messages (`before=<oldestSequence>`) WITHOUT scroll jump!
  const handleLoadOlder = async () => {
    if (loadingOlder || !hasMoreOlder || accessState !== "authorized") return
    const oldestSeq = messages.find((m) => m.sequence > 0)?.sequence ?? 0
    if (oldestSeq <= 1) {
      setHasMoreOlder(false)
      return
    }

    setLoadingOlder(true)
    pendingPrependCompensationRef.current = true

    try {
      if (Platform.OS === "web") {
        await new Promise((r) => setTimeout(r, 200))
        if (previewOlderLoadedRef.current) {
          setHasMoreOlder(false)
          pendingPrependCompensationRef.current = false
          return
        }
        const { olderPage } = createIsolatedWebPreviewThreadMessages(conversationId, locale)
        previewOlderLoadedRef.current = true
        setMessages((prev) => mergeOlderChatMessages(prev, olderPage).messages)
        setHasMoreOlder(false)
        return
      }

      const raw = await apiClient.listChatMessages({
        conversationId,
        before: oldestSeq,
      })
      const parsed = parseChatMessagesResponse(raw)
      setMessages((prev) => mergeOlderChatMessages(prev, parsed.messages).messages)
      setHasMoreOlder(parsed.hasMore && parsed.messages.length > 0)
    } catch {
      pendingPrependCompensationRef.current = false
      setComposerNotice(
        ar ? "تعذر تحميل الرسائل الأقدم الآن." : "Could not load older messages right now.",
      )
    } finally {
      setLoadingOlder(false)
    }
  }

  const handleScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    scrollOffsetYRef.current = e.nativeEvent.contentOffset.y
  }

  const handleContentSizeChange = (_w: number, nextHeight: number) => {
    const prevHeight = contentHeightRef.current
    contentHeightRef.current = nextHeight
    if (pendingPrependCompensationRef.current && prevHeight > 0 && nextHeight > prevHeight) {
      pendingPrependCompensationRef.current = false
      const delta = nextHeight - prevHeight
      scrollRef.current?.scrollTo({
        y: scrollOffsetYRef.current + delta,
        animated: false,
      })
    }
  }

  const handleDraftChange = (val: string) => {
    setDraftText(val)
    if (composerNotice) setComposerNotice(null)
    void mobileChatDraftStore.saveDraft(effectiveUserId, conversationId, val)
  }

  const transmitOptimisticBubble = async (optimistic: ChatMessageItem) => {
    const result = await sendController.transmit(optimistic)
    if (result.ok) {
      setMessages((prev) => mergeIncomingChatMessages(prev, [result.message]))
      lastSequenceRef.current = Math.max(lastSequenceRef.current, result.message.sequence)
      if (result.replayed) {
        setComposerNotice(
          ar
            ? "تم الإرسال بنفس معرّف المحاولة (UUID) بدون أي رسالة مكررة."
            : "Retried cleanly with the same UUID (zero duplicate messages).",
        )
      }
      return
    }

    setMessages((prev) =>
      prev.map((m) =>
        m.clientMessageId === optimistic.clientMessageId ? result.failedMessage : m,
      ),
    )
  }

  const handleSendNew = async () => {
    const check = validateChatMessageText(draftText)
    if (!check.valid) {
      if (check.reason === "too_long") {
        setComposerNotice(
          ar
            ? `الحد الأقصى للرسالة هو ${MAX_CHAT_MESSAGE_LENGTH} حرف.`
            : `Messages cannot exceed ${MAX_CHAT_MESSAGE_LENGTH} characters.`,
        )
      }
      return
    }

    const optimistic = sendController.createOptimisticMessage({
      conversationId,
      sender: currentSender,
      text: check.trimmed,
      replyTo: replyTarget,
    })

    setDraftText("")
    setReplyTarget(null)
    setComposerNotice(null)
    await mobileChatDraftStore.clearDraft(effectiveUserId, conversationId)

    setMessages((prev) => [...prev, optimistic])
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 40)
    await transmitOptimisticBubble(optimistic)
  }

  const handleRetryFailed = async (failed: ChatMessageItem) => {
    // Strictly reuse the EXACT SAME UUID `clientMessageId` so server never duplicates!
    const retrying: ChatMessageItem = {
      ...failed,
      localStatus: "sending",
      localError: null,
    }
    setMessages((prev) =>
      prev.map((m) => (m.clientMessageId === failed.clientMessageId ? retrying : m)),
    )
    await transmitOptimisticBubble(retrying)
  }

  const handleDiscardFailed = (clientMessageId: string) => {
    setMessages((prev) => prev.filter((m) => m.clientMessageId !== clientMessageId))
  }

  const draftBidi = detectMessageTextDirection(draftText, locale)
  const remainingChars = MAX_CHAT_MESSAGE_LENGTH - draftText.length
  const canSend =
    accessState === "authorized" &&
    draftText.trim().length > 0 &&
    draftText.trim().length <= MAX_CHAT_MESSAGE_LENGTH

  return (
    <KeyboardAvoidingView
      style={[styles.root, { backgroundColor: palette.canvas }]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <FigmaBackHeader
        title={
          conversationTitle || (ar ? "أحمد محمود · عمليات الشحن" : "Ahmed Mahmoud · Operations")
        }
        locale={locale}
        resolvedTheme={resolvedTheme}
        onBackPress={onBack}
        trailingIcon={resolvedTheme === "dark" ? "sun" : "moon"}
        trailingLabel={resolvedTheme === "dark" ? "Light theme" : "Dark theme"}
        onTrailingPress={() => onChangeThemeMode(resolvedTheme === "dark" ? "light" : "dark")}
      />

      <View
        style={[
          styles.subHeader,
          { flexDirection: rowDirection, borderBottomColor: palette.border },
        ]}
      >
        <View style={[styles.liveDotRow, { flexDirection: rowDirection }]}>
          <View
            style={[
              styles.statusDot,
              {
                backgroundColor:
                  accessState === "membership_revoked" ? palette.danger : palette.positive,
              },
            ]}
          />
          <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
            {accessState === "membership_revoked"
              ? ar
                ? "تم إلغاء عضوية المحادثة"
                : "Conversation access revoked"
              : ar
                ? "متزامن مباشرة مع فريق نايل لينك على الويب"
                : "Synced live with NileLink team on web"}
          </AppText>
        </View>

        <Pressable
          accessibilityRole="button"
          onPress={() => onChangeLocale(ar ? "en" : "ar")}
          style={[
            styles.langChip,
            { backgroundColor: palette.card, borderColor: palette.borderStrong },
          ]}
        >
          <AppText variant="caption" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
            {ar ? "EN" : "ع"}
          </AppText>
        </Pressable>
      </View>

      {/* ── MEMBERSHIP REVOKED STATE (ZERO previous message text shown!) ── */}
      {accessState === "membership_revoked" ? (
        <View style={styles.revokedCenter}>
          <View style={[styles.revokedCircle, { backgroundColor: palette.dangerSoft }]}>
            <AppIcon name="shield-check" size={44} color={palette.danger} />
          </View>
          <AppText
            variant="h2"
            tone="primary"
            locale={locale}
            resolvedTheme={resolvedTheme}
            align="center"
          >
            {ar ? "هذه المحادثة غير متاحة لحسابك" : "Conversation unavailable"}
          </AppText>
          <AppText
            variant="body"
            tone="secondary"
            locale={locale}
            resolvedTheme={resolvedTheme}
            align="center"
            style={styles.revokedBody}
          >
            {ar
              ? "تم إلغاء عضويتك أو لم تعد تملك صلاحية الوصول إلى هذه المحادثة. لحماية الخصوصية، لا يتم عرض أي رسائل سابقة وتم حذف أي مسودة محلية."
              : "Your membership in this conversation was revoked or access is no longer permitted. For security, no prior messages are displayed and any local draft has been cleared."}
          </AppText>
          <View style={styles.revokedBtnWrap}>
            <FigmaActionButton
              label={ar ? "العودة إلى المحادثات" : "Back to Messages"}
              variant="primary"
              locale={locale}
              resolvedTheme={resolvedTheme}
              onPress={onBack}
            />
          </View>
        </View>
      ) : accessState === "verifying" ? (
        <View style={styles.paddedContainer}>
          <LoadingSkeletonState resolvedTheme={resolvedTheme} variant="list" rows={4} />
        </View>
      ) : accessState === "error" ? (
        <View style={styles.paddedContainer}>
          <ErrorStateView
            title={ar ? "تعذر فتح المحادثة" : "Could not open conversation"}
            description={
              loadError ||
              (ar ? "تحقق من اتصال الإنترنت وأعد المحاولة." : "Check your connection and retry.")
            }
            retryLabel={ar ? "إعادة المحاولة" : "Retry"}
            locale={locale}
            resolvedTheme={resolvedTheme}
            onRetry={() => void verifyAndOpen()}
          />
        </View>
      ) : (
        <>
          <ScrollView
            ref={scrollRef}
            style={styles.root}
            contentContainerStyle={styles.messagesContent}
            showsVerticalScrollIndicator={false}
            maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
            onScroll={handleScroll}
            scrollEventThrottle={16}
            onContentSizeChange={handleContentSizeChange}
          >
            {/* Load older messages without scroll jump */}
            {hasMoreOlder ? (
              <Pressable
                accessibilityRole="button"
                disabled={loadingOlder}
                onPress={() => void handleLoadOlder()}
                style={[
                  styles.loadOlderPill,
                  { backgroundColor: palette.card, borderColor: palette.borderStrong },
                ]}
              >
                <AppIcon name="refresh-cw" size={14} color={palette.accent} />
                <AppText variant="caption" tone="accent" locale={locale} resolvedTheme={resolvedTheme}>
                  {loadingOlder
                    ? ar
                      ? "جارٍ تحميل الرسائل الأقدم..."
                      : "Loading earlier messages..."
                    : ar
                      ? "تحميل الرسائل الأقدم"
                      : "Load earlier messages"}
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
                {ar ? "بداية المحادثة" : "Beginning of conversation"}
              </AppText>
            )}

            {messages.map((msg) => {
              const isMine = msg.senderId === effectiveUserId
              const delivery = isMine ? computeChatMessageDeliveryState(msg, readBy) : null
              const isFailed = delivery === "failed"
              const isSending = delivery === "sending"
              const bidi = detectMessageTextDirection(msg.text || " ", locale)

              const bubbleAlign = isMine
                ? rtl
                  ? "flex-start"
                  : "flex-end"
                : rtl
                  ? "flex-end"
                  : "flex-start"

              const bubbleBg = isMine
                ? isFailed
                  ? palette.dangerSoft
                  : resolvedTheme === "dark"
                    ? "#c7683e"
                    : "#df7b4f"
                : palette.card

              const bubbleBorder = isMine
                ? isFailed
                  ? palette.danger
                  : "transparent"
                : palette.border

              const textColor = isMine
                ? isFailed
                  ? palette.danger
                  : "#ffffff"
                : palette.textPrimary

              const metaColor = isMine
                ? isFailed
                  ? palette.danger
                  : "rgba(255, 255, 255, 0.84)"
                : palette.textTertiary

              const statusLabel =
                delivery === "sending"
                  ? ar
                    ? "جارٍ الإرسال..."
                    : "Sending..."
                  : delivery === "failed"
                    ? ar
                      ? "فشل الإرسال"
                      : "Failed"
                    : delivery === "read"
                      ? ar
                        ? "مقروءة ✓✓"
                        : "Read ✓✓"
                      : delivery === "delivered"
                        ? ar
                          ? "تم التسليم ✓✓"
                          : "Delivered ✓✓"
                        : ar
                          ? "أُرسلت ✓"
                          : "Sent ✓"

              return (
                <View key={msg.clientMessageId || msg.id} style={[styles.bubbleRow, { alignItems: bubbleAlign }]}>
                  <Pressable
                    accessibilityRole="button"
                    onLongPress={() => {
                      if (!msg.isDeleted && msg.sequence > 0) {
                        setReplyTarget({
                          id: msg.id,
                          name: msg.sender.name,
                          text: msg.text.slice(0, 140),
                        })
                      }
                    }}
                    style={[
                      styles.bubble,
                      {
                        backgroundColor: bubbleBg,
                        borderColor: bubbleBorder,
                      },
                    ]}
                  >
                    {!isMine ? (
                      <AppText
                        variant="caption"
                        tone="accent"
                        locale={locale}
                        resolvedTheme={resolvedTheme}
                        style={styles.senderCaption}
                      >
                        {msg.sender.name}
                      </AppText>
                    ) : null}

                    {msg.replyTo ? (
                      <View
                        style={[
                          styles.replyQuote,
                          {
                            backgroundColor: isMine
                              ? "rgba(0, 0, 0, 0.16)"
                              : palette.surface,
                            borderLeftColor: isMine ? "#ffffff" : palette.accent,
                          },
                        ]}
                      >
                        <AppText
                          variant="caption"
                          locale={locale}
                          resolvedTheme={resolvedTheme}
                          style={{ color: isMine ? "#ffffff" : palette.accent, fontWeight: "600" }}
                        >
                          {msg.replyTo.name}
                        </AppText>
                        <AppText
                          variant="caption"
                          locale={locale}
                          resolvedTheme={resolvedTheme}
                          numberOfLines={2}
                          style={{ color: metaColor }}
                        >
                          {msg.replyTo.text}
                        </AppText>
                      </View>
                    ) : null}

                    <AppText
                      variant="body"
                      locale={bidi.direction === "rtl" ? "ar" : "en"}
                      resolvedTheme={resolvedTheme}
                      style={{
                        color: textColor,
                        textAlign: bidi.direction === "rtl" ? "right" : "left",
                        writingDirection: bidi.direction,
                        lineHeight: 22,
                      }}
                    >
                      {msg.isDeleted
                        ? ar
                          ? "تم حذف هذه الرسالة"
                          : "This message was deleted"
                        : msg.text}
                    </AppText>

                    <View style={[styles.bubbleMeta, { flexDirection: rowDirection }]}>
                      <AppText
                        variant="caption"
                        locale="en"
                        resolvedTheme={resolvedTheme}
                        latinDigits
                        style={{ color: metaColor, fontSize: 11 }}
                      >
                        {formatMessageClock(msg.createdAt)}
                      </AppText>
                      {isMine && delivery ? (
                        <AppText
                          variant="caption"
                          locale={locale}
                          resolvedTheme={resolvedTheme}
                          style={{ color: metaColor, fontSize: 11 }}
                        >
                          {statusLabel}
                        </AppText>
                      ) : null}
                    </View>
                  </Pressable>

                  {/* Inline Retry & Discard controls on Failed Outgoing Message (reuses exact UUID!) */}
                  {isFailed ? (
                    <View style={[styles.failedActionsRow, { flexDirection: rowDirection }]}>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => void handleRetryFailed(msg)}
                        style={[
                          styles.retryPill,
                          { backgroundColor: palette.accentSoft, borderColor: palette.accent },
                        ]}
                      >
                        <AppIcon name="refresh-cw" size={13} color={palette.accent} />
                        <AppText variant="caption" tone="accent" locale={locale} resolvedTheme={resolvedTheme}>
                          {ar ? "إعادة المحاولة" : "Retry"}
                        </AppText>
                      </Pressable>

                      <Pressable
                        accessibilityRole="button"
                        onPress={() => handleDiscardFailed(msg.clientMessageId)}
                        style={[
                          styles.retryPill,
                          { backgroundColor: palette.surface, borderColor: palette.border },
                        ]}
                      >
                        <AppIcon name="x" size={13} color={palette.textSecondary} />
                        <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                          {ar ? "حذف" : "Discard"}
                        </AppText>
                      </Pressable>
                    </View>
                  ) : null}

                  {isSending ? (
                    <AppText variant="caption" tone="tertiary" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                      UUID: {msg.clientMessageId.slice(0, 8)}…
                    </AppText>
                  ) : null}
                </View>
              )
            })}
          </ScrollView>

          {composerNotice ? (
            <View style={styles.noticeWrap}>
              <StateBanner
                tone="info"
                message={composerNotice}
                locale={locale}
                resolvedTheme={resolvedTheme}
              />
            </View>
          ) : null}

          {/* Reply Context Preview Strip */}
          {replyTarget ? (
            <View
              style={[
                styles.replyComposerBar,
                {
                  flexDirection: rowDirection,
                  backgroundColor: palette.card,
                  borderTopColor: palette.border,
                },
              ]}
            >
              <View style={styles.flexOne}>
                <AppText variant="caption" tone="accent" locale={locale} resolvedTheme={resolvedTheme}>
                  {ar ? `الرد على ${replyTarget.name}` : `Replying to ${replyTarget.name}`}
                </AppText>
                <AppText
                  variant="caption"
                  tone="secondary"
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                  numberOfLines={1}
                >
                  {replyTarget.text}
                </AppText>
              </View>
              <Pressable accessibilityRole="button" onPress={() => setReplyTarget(null)} hitSlop={8}>
                <AppIcon name="x" size={16} color={palette.textSecondary} />
              </Pressable>
            </View>
          ) : null}

          {/* Account-Scoped Composer Bar */}
          <SafeAreaView
            edges={["bottom"]}
            style={[
              styles.composerSafe,
              { backgroundColor: palette.surface, borderTopColor: palette.border },
            ]}
          >
            {draftText.length >= 3600 ? (
              <AppText
                variant="caption"
                tone={remainingChars < 0 ? "danger" : "warning"}
                locale="en"
                resolvedTheme={resolvedTheme}
                latinDigits
                style={styles.charCount}
              >
                {draftText.length} / {MAX_CHAT_MESSAGE_LENGTH}
              </AppText>
            ) : null}

            <View style={[styles.composerRow, { flexDirection: rowDirection }]}>
              <View
                style={[
                  styles.composerInputWrap,
                  { backgroundColor: palette.card, borderColor: palette.borderStrong },
                ]}
              >
                <TextInput
                  value={draftText}
                  onChangeText={handleDraftChange}
                  multiline
                  maxLength={MAX_CHAT_MESSAGE_LENGTH + 50}
                  placeholder={ar ? "اكتب رسالتك لفريق نايل لينك..." : "Write a message to NileLink team..."}
                  placeholderTextColor={palette.textTertiary}
                  style={[
                    styles.composerInput,
                    {
                      color: palette.textPrimary,
                      textAlign: draftBidi.direction === "rtl" ? "right" : "left",
                      writingDirection: draftBidi.direction,
                    },
                  ]}
                />
              </View>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel={ar ? "إرسال الرسالة" : "Send message"}
                disabled={!canSend}
                onPress={() => void handleSendNew()}
                style={[
                  styles.sendBtn,
                  {
                    backgroundColor: canSend ? palette.accent : palette.border,
                    opacity: canSend ? 1 : 0.65,
                  },
                ]}
              >
                <AppIcon name="send" size={18} color="#ffffff" />
              </Pressable>
            </View>
          </SafeAreaView>
        </>
      )}
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  subHeader: {
    paddingHorizontal: LAYOUT.screenPadding,
    paddingBottom: 10,
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    borderBottomWidth: 1,
  },
  liveDotRow: {
    flex: 1,
    alignItems: "center",
    gap: 8,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  langChip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  paddedContainer: {
    padding: LAYOUT.screenPadding,
  },
  messagesContent: {
    paddingHorizontal: LAYOUT.screenPadding,
    paddingTop: 14,
    paddingBottom: 18,
    gap: 10,
  },
  loadOlderPill: {
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    marginBottom: 4,
  },
  bubbleRow: {
    width: "100%",
    gap: 4,
  },
  bubble: {
    maxWidth: "84%",
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 6,
  },
  senderCaption: {
    fontWeight: "600",
  },
  replyQuote: {
    borderRadius: 10,
    borderLeftWidth: 3,
    paddingHorizontal: 10,
    paddingVertical: 6,
    gap: 2,
  },
  bubbleMeta: {
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 8,
    marginTop: 2,
  },
  failedActionsRow: {
    alignItems: "center",
    gap: 8,
  },
  retryPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  noticeWrap: {
    paddingHorizontal: LAYOUT.screenPadding,
    paddingBottom: 6,
  },
  replyComposerBar: {
    paddingHorizontal: LAYOUT.screenPadding,
    paddingVertical: 8,
    borderTopWidth: 1,
    alignItems: "center",
    gap: 10,
  },
  composerSafe: {
    borderTopWidth: 1,
    paddingHorizontal: LAYOUT.screenPadding,
    paddingTop: 8,
    paddingBottom: 8,
    gap: 4,
  },
  charCount: {
    alignSelf: "flex-end",
  },
  composerRow: {
    alignItems: "flex-end",
    gap: 8,
  },
  composerInputWrap: {
    flex: 1,
    minHeight: 44,
    maxHeight: 120,
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 12,
    justifyContent: "center",
  },
  composerInput: {
    fontSize: 15,
    paddingVertical: 10,
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  revokedCenter: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 28,
    gap: 14,
  },
  revokedCircle: {
    width: 88,
    height: 88,
    borderRadius: 44,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  revokedBody: {
    lineHeight: 23,
  },
  revokedBtnWrap: {
    width: "100%",
    marginTop: 8,
  },
  flexOne: {
    flex: 1,
  },
})
