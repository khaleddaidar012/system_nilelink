/**
 * MOB-044 / MOB-045 / MOB-046 — Company WhatsApp Inbox, Auto-Sync, Counters,
 * Text Replies & Message Quoting (Separate from MOB-026 Internal/Portal Chat).
 *
 * Strictly matches `v1.0` (`lib/whatsapp/inbox.ts`, `WhatsAppInbox.tsx`, `ReplyBox.tsx`):
 * - Separate entry & route (`staff_whatsapp_inbox`) from MOB-026 (`portal_messages` / `portal_chat`).
 * - Search by contact name, company name, or phone number (Arabic-Indic `٠-٩` & Latin normalized).
 * - Exact 6 queue filters: All, Mine, Unassigned, Unread, Awaiting reply, Closed.
 * - Live auto-sync (`4s` queue / `2s` thread), deduplication, and per-user read tracking.
 * - MOB-046 text replies + specific-message quoting (`x-quote-id`), strict `canReply` & 24h
 *   `replyUntil` enforcement, and ZERO automatic retry on uncertain network outcomes.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  AppState,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  TextInput,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native"
import {
  AudioQuality,
  IOSOutputFormat,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  type RecordingOptions,
} from "expo-audio"
import {
  TeamBottomNav,
  type TeamTabKey,
} from "../components/navigation/TeamBottomNav"
import {
  WhatsAppVoiceBubblePlayer,
  WhatsAppVoiceRecorderBar,
} from "../components/staff/WhatsAppVoiceComponents"
import {
  WhatsAppAttachmentPickerSheet,
  WhatsAppMediaBubble,
  WhatsAppMediaPreviewSheet,
  WhatsAppStagedAttachmentBar,
} from "../components/staff/WhatsAppAttachmentComponents"
import { WhatsAppExtendedMessageBubble } from "../components/staff/WhatsAppExtendedMessageCards"
import {
  buildVCardFromParsedContact,
  createExtendedWhatsAppPreviewMessages,
  type WhatsAppParsedContactCard,
} from "../staff/whatsappExtendedMessagesCore"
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
  applyHiddenWhatsAppMessageForMe,
  applyIncomingMessageWithoutDuplicate,
  buildWhatsAppCorrectionPayload,
  buildWhatsAppCorrectionTarget,
  buildWhatsAppDeliveryDiagnostics,
  buildWhatsAppQuoteTarget,
  canCorrectWhatsAppMessage,
  canHideWhatsAppMessageForMe,
  canQuoteWhatsAppMessage,
  createIsolatedWebPreviewWhatsAppDetail,
  createIsolatedWebPreviewWhatsAppQueue,
  dedupeWhatsAppMessages,
  formatWhatsAppDepartment,
  formatWhatsAppDisplayTitle,
  formatWhatsAppPreviewLine,
  formatWhatsAppReplyWindowRemaining,
  formatWhatsAppTimeLabel,
  getWhatsAppCorrectionDisclosure,
  getWhatsAppCorrectionMaxInputLength,
  getWhatsAppHideForMeDisclosure,
  getWhatsAppReplyStatusLabel,
  insertWhatsAppEmojiAtSelection,
  mergeWhatsAppConversationPages,
  mergeWhatsAppQueueSync,
  parseWhatsAppConversationResponse,
  parseWhatsAppQueueResponse,
  PerUserWhatsAppReadTracker,
  resolveWhatsAppAssigneeLabel,
  resolveWhatsAppConversationStatusMeta,
  resolveWhatsAppDeliveryMark,
  resolveWhatsAppReplyBlockReason,
  shouldShowWhatsAppShortcut,
  validateWhatsAppReplyText,
  WHATSAPP_BRAND_GREEN,
  WHATSAPP_BRAND_GREEN_DARK,
  WHATSAPP_DEFAULT_LIMIT,
  WHATSAPP_INBOX_FILTERS,
  WHATSAPP_MAX_LIMIT,
  WHATSAPP_MAX_QUERY_LENGTH,
  WHATSAPP_MAX_REPLY_LENGTH,
  WHATSAPP_QUEUE_POLL_MS,
  WHATSAPP_QUICK_EMOJIS,
  WHATSAPP_THREAD_POLL_MS,
  WhatsAppReplyController,
  type PreservedWhatsAppInboxSnapshot,
  type WhatsAppActionPreviewSim,
  type WhatsAppConversationDetail,
  type WhatsAppConversationRow,
  type WhatsAppCorrectionTarget,
  type WhatsAppInboxFilter,
  type WhatsAppInboxPreviewSim,
  type WhatsAppMessageItem,
  type WhatsAppQueuePage,
  type WhatsAppQuoteTarget,
  type WhatsAppReplyPreviewSim,
} from "../staff/whatsappInboxCore"
import {
  createMinimalValidMp4VoiceBytes,
  getWhatsAppVoiceErrorMessage,
  normalizeMeteringDbToLevel,
  WhatsAppVoiceRecorderStateMachine,
  WhatsAppVoiceSendController,
  type WhatsAppRecordedVoiceClip,
  type WhatsAppVoicePreviewSim,
  type WhatsAppVoiceRecorderSnapshot,
} from "../staff/whatsappVoiceCore"
import {
  createSampleValidMp3Bytes,
  createSampleValidMp4VideoBytes,
  createSampleValidPdfBytes,
  createSampleValidPngBytes,
  createSampleValidWebpStickerBytes,
  getWhatsAppAttachmentErrorMessage,
  validateWhatsAppAttachment,
  WhatsAppAttachmentSendController,
  type WhatsAppAttachmentPreviewSim,
  type WhatsAppSelectedAttachment,
  type WhatsAppTransferProgress,
} from "../staff/whatsappAttachmentCore"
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
  initialOpenConversationId?: string | null
  initialReplyPreviewSim?: WhatsAppReplyPreviewSim
  initialDiagnosticMessageId?: number | null
  initialVoicePreviewSim?: WhatsAppVoicePreviewSim
  initialAttachmentPreviewSim?: WhatsAppAttachmentPreviewSim
  initialActionPreviewSim?: WhatsAppActionPreviewSim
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

const WHATSAPP_NATIVE_RECORDING_OPTIONS: RecordingOptions = {
  extension: ".m4a",
  sampleRate: 44100,
  numberOfChannels: 1,
  bitRate: 64000,
  isMeteringEnabled: true,
  android: {
    outputFormat: "mpeg4",
    audioEncoder: "aac",
  },
  ios: {
    outputFormat: IOSOutputFormat.MPEG4AAC,
    audioQuality: AudioQuality.MEDIUM,
  },
  web: {
    mimeType: "audio/mp4",
    bitsPerSecond: 64000,
  },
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

const REPLY_SIM_OPTIONS: readonly {
  id: WhatsAppReplyPreviewSim
  ar: string
  en: string
}[] = [
  { id: "normal", ar: "رد مفتوح", en: "Open (24h)" },
  { id: "uncertain_network", ar: "شبكة غير مؤكدة", en: "Uncertain" },
  { id: "window_expired", ar: "مهلة منتهية", en: "Expired" },
  { id: "denied", ar: "بدون صلاحية", en: "No Reply" },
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
  initialOpenConversationId = null,
  initialReplyPreviewSim = "normal",
  initialDiagnosticMessageId = null,
  initialVoicePreviewSim = "normal",
  initialAttachmentPreviewSim = "normal",
  initialActionPreviewSim = "normal",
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
  const [replyPreviewSim, setReplyPreviewSim] =
    useState<WhatsAppReplyPreviewSim>(initialReplyPreviewSim)
  const [filter, setFilter] = useState<WhatsAppInboxFilter>(preservedState.filter)
  const [searchInput, setSearchInput] = useState<string>(preservedState.searchQuery)
  const [debouncedQuery, setDebouncedQuery] = useState<string>(preservedState.searchQuery)
  const [limit, setLimit] = useState<number>(preservedState.limit || WHATSAPP_DEFAULT_LIMIT)
  const [selectedId, setSelectedId] = useState<string | null>(
    initialOpenConversationId ?? preservedState.selectedConversationId,
  )
  const [openConversationId, setOpenConversationId] = useState<string | null>(
    initialOpenConversationId ?? null,
  )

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
  const [replyDraft, setReplyDraft] = useState<string>("")
  const [quotedTarget, setQuotedTarget] = useState<WhatsAppQuoteTarget | null>(null)
  const [sendingReply, setSendingReply] = useState<boolean>(false)
  const [replyNotice, setReplyNotice] = useState<{
    tone: "positive" | "warning" | "danger" | "info"
    message: string
  } | null>(null)
  const [diagnosticMessage, setDiagnosticMessage] = useState<WhatsAppMessageItem | null>(null)
  const [copiedDiagnosticReport, setCopiedDiagnosticReport] = useState<boolean>(false)
  const initialDiagAppliedRef = useRef<number | null>(null)

  // MOB-048: Voice recorder state machine + native expo-audio recorder
  const audioRecorder = useAudioRecorder(WHATSAPP_NATIVE_RECORDING_OPTIONS)
  const [voiceMachine] = useState(() => {
    const m = new WhatsAppVoiceRecorderStateMachine()
    if (Platform.OS === "web") {
      if (initialVoicePreviewSim === "recording") {
        m.startRecording()
        for (const lvl of [0.25, 0.42, 0.68, 0.52, 0.84, 0.61, 0.35, 0.74, 0.9, 0.48, 0.58, 0.32, 0.78, 0.64, 0.44]) {
          m.tick(750, lvl)
        }
      } else if (initialVoicePreviewSim === "paused") {
        m.startRecording()
        for (const lvl of [0.3, 0.55, 0.78, 0.62, 0.45, 0.82, 0.51, 0.38, 0.71, 0.64]) {
          m.tick(1100, lvl)
        }
        m.pause()
      } else if (initialVoicePreviewSim === "interrupted") {
        m.startRecording()
        for (const lvl of [0.32, 0.66, 0.85, 0.52, 0.4, 0.76, 0.58, 0.44]) {
          m.tick(1000, lvl)
        }
        m.interrupt()
      } else if (initialVoicePreviewSim === "permission_denied") {
        m.onPermissionDenied()
      } else if (initialVoicePreviewSim === "ready") {
        m.startRecording()
        const bars = [0.24, 0.48, 0.76, 0.62, 0.91, 0.55, 0.38, 0.84, 0.69, 0.44, 0.72, 0.58, 0.35, 0.66, 0.42, 0.3]
        for (const lvl of bars) m.tick(900, lvl)
        m.beginPreparing()
        m.setReadyClip({
          mimeType: "audio/mp4",
          bytes: createMinimalValidMp4VoiceBytes(2048),
          durationMs: 14_000,
          uri: null,
          waveformSnapshot: bars,
        })
      }
    }
    return m
  })
  const voiceMachineRef = useRef(voiceMachine)
  const [voiceState, setVoiceState] = useState<WhatsAppVoiceRecorderSnapshot>(() =>
    voiceMachine.getSnapshot(),
  )
  const [sendingVoice, setSendingVoice] = useState<boolean>(false)
  const webWavePhaseRef = useRef<number>(0)

  // MOB-049 & MOB-061: Staged attachment, picker sheet, media preview modal, upload/download progress & consent state
  const [stagedAttachment, setStagedAttachment] = useState<WhatsAppSelectedAttachment | null>(() => {
    if (Platform.OS !== "web") return null
    if (initialAttachmentPreviewSim === "staged_pdf") {
      const r = validateWhatsAppAttachment({
        name: "Customs_Release_NL20260049.pdf",
        mimeType: "application/pdf",
        bytes: createSampleValidPdfBytes(1420 * 1024),
      })
      return r.valid ? r.attachment : null
    }
    if (initialAttachmentPreviewSim === "staged_image") {
      const r = validateWhatsAppAttachment({
        name: "container_seal_photo.png",
        mimeType: "image/png",
        bytes: createSampleValidPngBytes(480 * 1024),
      })
      return r.valid ? r.attachment : null
    }
    if (initialAttachmentPreviewSim === "staged_video" || initialAttachmentPreviewSim === "uploading") {
      const r = validateWhatsAppAttachment({
        name: "Container_Inspection_Alex.mp4",
        mimeType: "video/mp4",
        bytes: createSampleValidMp4VideoBytes(3_400_000),
      })
      return r.valid ? r.attachment : null
    }
    if (initialAttachmentPreviewSim === "staged_sticker") {
      const r = validateWhatsAppAttachment({
        name: "nilelink_approved.webp",
        mimeType: "image/webp",
        bytes: createSampleValidWebpStickerBytes(38 * 1024),
      })
      return r.valid ? r.attachment : null
    }
    if (initialAttachmentPreviewSim === "staged_audio") {
      const r = validateWhatsAppAttachment({
        name: "Gate_Clearance_Note.mp3",
        mimeType: "audio/mpeg",
        bytes: createSampleValidMp3Bytes(640 * 1024),
      })
      return r.valid ? r.attachment : null
    }
    return null
  })
  const [attachmentPickerOpen, setAttachmentPickerOpen] = useState<boolean>(false)
  const [sendingAttachment, setSendingAttachment] = useState<boolean>(
    Platform.OS === "web" && initialAttachmentPreviewSim === "uploading",
  )
  const [uploadProgress, setUploadProgress] = useState<WhatsAppTransferProgress | null>(
    Platform.OS === "web" && initialAttachmentPreviewSim === "uploading"
      ? { loaded: 2_176_000, total: 3_400_000, percent: 64 }
      : null,
  )
  const [downloadingMedia, setDownloadingMedia] = useState<boolean>(false)
  const [downloadProgress, setDownloadProgress] = useState<WhatsAppTransferProgress | null>(null)
  const [pendingContactConsent, setPendingContactConsent] = useState<{
    type: "call" | "email" | "save_vcard"
    card: WhatsAppParsedContactCard
    value?: string
  } | null>(null)
  const [richPreviewEnabled, setRichPreviewEnabled] = useState<boolean>(
    Platform.OS === "web" &&
      (initialAttachmentPreviewSim === "rich_thread" || initialAttachmentPreviewSim === "preview_video"),
  )
  const uploadAbortRef = useRef<AbortController | null>(null)
  const downloadAbortRef = useRef<AbortController | null>(null)
  const [mediaPreviewTarget, setMediaPreviewTarget] = useState<{
    message: WhatsAppMessageItem
    url: string
  } | null>(null)
  const initialAttachSimAppliedRef = useRef<boolean>(false)

  // MOB-050: Separate correction review, hide-for-me confirmation, and cursor-aware quick emojis
  const [correctionTarget, setCorrectionTarget] = useState<WhatsAppCorrectionTarget | null>(null)
  const [correctionDraft, setCorrectionDraft] = useState<string>("")
  const [hideConfirmMessage, setHideConfirmMessage] = useState<WhatsAppMessageItem | null>(null)
  const [hidingMessage, setHidingMessage] = useState<boolean>(false)
  const [emojiOpen, setEmojiOpen] = useState<boolean>(
    Platform.OS === "web" && initialActionPreviewSim === "emoji_open",
  )
  const [composerSelection, setComposerSelection] = useState<{ start: number; end: number }>({
    start: 0,
    end: 0,
  })
  const initialActionSimAppliedRef = useRef<boolean>(false)

  const listScrollRef = useRef<React.ComponentRef<typeof ScrollView> | null>(null)
  const threadScrollRef = useRef<React.ComponentRef<typeof ScrollView> | null>(null)
  const draftsByConvRef = useRef<Record<string, string>>({})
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

  // Abort pending requests & clean up temporary preview blob URLs on unmount
  useEffect(() => {
    const guard = requestGuardRef.current
    return () => {
      guard.abortAll()
      uploadAbortRef.current?.abort()
      downloadAbortRef.current?.abort()
    }
  }, [])

  const releaseAttachmentTempUri = useCallback((att: WhatsAppSelectedAttachment | null) => {
    if (att?.isObjectUrl && att.previewUri && typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function") {
      try {
        URL.revokeObjectURL(att.previewUri)
      } catch {
        // Ignore blob cleanup errors
      }
    }
  }, [])

  const replaceStagedAttachment = useCallback(
    (next: WhatsAppSelectedAttachment | null) => {
      setStagedAttachment((prev) => {
        if (prev && prev !== next) releaseAttachmentTempUri(prev)
        return next
      })
    },
    [releaseAttachmentTempUri],
  )

  // Track foreground/background state so auto-sync pauses in background & resumes immediately
  useEffect(() => {
    const sub = AppState.addEventListener("change", (nextState) => {
      setAppIsActive(nextState === "active")
    })
    return () => sub.remove()
  }, [])

  // Reset per-user read cursors cleanly if active user changes
  useEffect(() => {
    const tracker = readTrackerRef.current
    return () => {
      tracker.clearUser(activeUserId)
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
        const withRich = richPreviewEnabled
          ? {
              ...built,
              messages: dedupeWhatsAppMessages([
                ...createExtendedWhatsAppPreviewMessages(Date.now(), locale),
                ...built.messages,
              ]),
            }
          : built
        setThreadDetail((prev) => mergeWhatsAppConversationPages(prev, withRich))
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
    [apiClient, ar, locale, onSessionExpired, richPreviewEnabled],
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
        setQueue((prev) => applyConfirmedReadToQueue(prev, openConversationId!))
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
    openConversationId,
    readRetryNonce,
    threadDetail,
    threadError,
  ])

  // Sync unread counter cleanly outside state updaters (React 19 strict safety)
  useEffect(() => {
    if (denied) {
      onUnreadCountChange?.(0)
    } else if (queue) {
      onUnreadCountChange?.(queue.unreadTotal)
    }
  }, [denied, onUnreadCountChange, queue])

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
    setQuotedTarget(null)
    setReplyNotice(null)
    setReplyDraft(draftsByConvRef.current[row.id] ?? "")
    void loadConversationDetail(row.id)
  }

  const handleBackToList = () => {
    shouldRestoreScrollRef.current = true
    if (Platform.OS !== "web" && audioRecorder.isRecording) {
      void audioRecorder.stop().catch(() => {})
    }
    setVoiceState(voiceMachineRef.current.discard())
    uploadAbortRef.current?.abort()
    downloadAbortRef.current?.abort()
    replaceStagedAttachment(null)
    setUploadProgress(null)
    setSendingAttachment(false)
    setDownloadingMedia(false)
    setDownloadProgress(null)
    setPendingContactConsent(null)
    setAttachmentPickerOpen(false)
    setMediaPreviewTarget(null)
    setCorrectionTarget(null)
    setCorrectionDraft("")
    setHideConfirmMessage(null)
    setEmojiOpen(false)
    setOpenConversationId(null)
    setDetailsSheetOpen(false)
    setDiagnosticMessage(null)
    setCopiedDiagnosticReport(false)
    setThreadError(null)
    setQuotedTarget(null)
    setReplyNotice(null)
  }

  const handleOpenDiagnostics = (msg: WhatsAppMessageItem) => {
    setCopiedDiagnosticReport(false)
    setDiagnosticMessage(msg)
  }

  const handleCopyDiagnosticReport = async (reportText: string) => {
    try {
      const nav = (globalThis as unknown as { navigator?: { clipboard?: { writeText?: (t: string) => Promise<void> } } }).navigator
      if (nav?.clipboard?.writeText) {
        await nav.clipboard.writeText(reportText)
      }
      setCopiedDiagnosticReport(true)
    } catch {
      setCopiedDiagnosticReport(false)
    }
  }

  // Load thread automatically when opened directly via preview `?open=<conversationId>`
  const initialOpenLoadedRef = useRef<string | null>(null)
  useEffect(() => {
    if (
      initialOpenConversationId &&
      initialOpenLoadedRef.current !== initialOpenConversationId
    ) {
      initialOpenLoadedRef.current = initialOpenConversationId
      setOpenConversationId(initialOpenConversationId)
      setSelectedId(initialOpenConversationId)
      void loadConversationDetail(initialOpenConversationId)
    }
  }, [initialOpenConversationId, loadConversationDetail])

  // Apply isolated web preview reply-mode overlay without mutating real server fields on native
  const effectiveThreadDetail: WhatsAppConversationDetail | null = useMemo(() => {
    if (!threadDetail) return null
    if (Platform.OS !== "web") return threadDetail
    if (replyPreviewSim === "window_expired") {
      return { ...threadDetail, replyUntil: Date.now() - 3_600_000 }
    }
    if (replyPreviewSim === "denied") {
      return { ...threadDetail, canReply: false }
    }
    return threadDetail
  }, [replyPreviewSim, threadDetail])

  const replyBlockReason = useMemo(
    () => resolveWhatsAppReplyBlockReason(effectiveThreadDetail),
    [effectiveThreadDetail],
  )

  const replyWindowSummary = useMemo(() => {
    if (!effectiveThreadDetail || effectiveThreadDetail.state === "closed") return null
    if (!effectiveThreadDetail.canReply) return null
    return formatWhatsAppReplyWindowRemaining(effectiveThreadDetail.replyUntil, locale)
  }, [effectiveThreadDetail, locale])

  useEffect(() => {
    if (replyBlockReason !== null && quotedTarget) {
      setQuotedTarget(null)
    }
  }, [quotedTarget, replyBlockReason])

  const replyController = useMemo(
    () =>
      new WhatsAppReplyController(async (params) => {
        if (Platform.OS === "web") {
          await new Promise((r) => setTimeout(r, 140))
          if (replyPreviewSim === "uncertain_network") {
            throw new Error("Simulated mid-flight network drop")
          }
          if (replyPreviewSim === "window_expired") {
            return { result: "stale" }
          }
          if (replyPreviewSim === "denied") {
            return { result: "denied" }
          }
          return { result: "accepted" }
        }
        return apiClient.sendWhatsAppTextReply(params)
      }),
    [apiClient, replyPreviewSim],
  )

  const voiceSendController = useMemo(
    () =>
      new WhatsAppVoiceSendController(async (params) => {
        if (Platform.OS === "web") {
          await new Promise((r) => setTimeout(r, 150))
          if (replyPreviewSim === "uncertain_network") {
            throw new Error("Simulated voice upload network drop")
          }
          if (replyPreviewSim === "window_expired") return { result: "stale" }
          if (replyPreviewSim === "denied") return { result: "denied" }
          return { result: "accepted" }
        }
        return apiClient.sendWhatsAppVoiceReply(params)
      }),
    [apiClient, replyPreviewSim],
  )

  const attachmentSendController = useMemo(
    () =>
      new WhatsAppAttachmentSendController(async (params) => {
        if (Platform.OS === "web") {
          const total = params.bytes.byteLength
          for (const pct of [25, 65, 100]) {
            if (params.signal?.aborted) {
              throw Object.assign(new Error("Aborted"), { name: "AbortError" })
            }
            params.onProgress?.({
              loaded: Math.round((total * pct) / 100),
              total,
              percent: pct,
            })
            await new Promise((r) => setTimeout(r, 70))
          }
          if (
            replyPreviewSim === "uncertain_network" ||
            initialAttachmentPreviewSim === "network_error"
          ) {
            throw new Error("Simulated attachment upload network drop")
          }
          if (replyPreviewSim === "window_expired") return { result: "stale" }
          if (replyPreviewSim === "denied") return { result: "denied" }
          return { result: "accepted" }
        }
        return apiClient.sendWhatsAppAttachmentReply(params)
      }),
    [apiClient, initialAttachmentPreviewSim, replyPreviewSim],
  )

  const handleCancelStagedOrUploadingAttachment = () => {
    if (sendingAttachment) {
      uploadAbortRef.current?.abort()
      uploadAbortRef.current = null
      setSendingAttachment(false)
      setUploadProgress(null)
      setReplyNotice({
        tone: "info",
        message: getWhatsAppAttachmentErrorMessage("cancelled", locale),
      })
      return
    }
    replaceStagedAttachment(null)
    setUploadProgress(null)
  }

  const handleSendStagedAttachment = async () => {
    if (!effectiveThreadDetail || !stagedAttachment || sendingAttachment || sendingReply || sendingVoice) {
      return
    }
    const activeQuote = quotedTarget
    const activeFile = stagedAttachment
    const controller = new AbortController()
    uploadAbortRef.current = controller
    setSendingAttachment(true)
    setUploadProgress({ loaded: 0, total: activeFile.sizeBytes, percent: 0 })
    setReplyNotice(null)
    try {
      const submission = await attachmentSendController.submit({
        detail: effectiveThreadDetail,
        attachment: activeFile,
        quote: activeQuote,
        signal: controller.signal,
        onProgress: (p) => setUploadProgress(p),
      })

      if ("blocked" in submission) {
        setReplyNotice({
          tone: "warning",
          message: getWhatsAppReplyStatusLabel(submission.blocked, locale),
        })
        return
      }
      if ("invalid" in submission) {
        if (submission.invalid !== "busy") {
          setReplyNotice({
            tone: "danger",
            message: getWhatsAppAttachmentErrorMessage(
              submission.invalid,
              locale,
              submission.details,
            ),
          })
        }
        return
      }

      if (submission.outcome === "cancelled") {
        setReplyNotice({
          tone: "info",
          message: getWhatsAppAttachmentErrorMessage("cancelled", locale),
        })
        return
      }

      if (submission.shouldClearAttachment) {
        replaceStagedAttachment(null)
      }
      if (submission.shouldClearQuote) {
        setQuotedTarget(null)
      }

      if (Platform.OS === "web") {
        const now = Date.now()
        previewNextIncomingIdRef.current += 1
        const newId = previewNextIncomingIdRef.current
        if (submission.outcome === "accepted" || submission.outcome === "unknown") {
          const outgoingMedia: WhatsAppMessageItem = {
            messageId: newId,
            direction: "out",
            kind: activeFile.kind,
            body: activeFile.sanitizedName,
            sentAt: now,
            delivery: submission.outcome === "accepted" ? "accepted" : "unknown",
            events: [
              { state: "queued", at: now - 500 },
              { state: submission.outcome === "accepted" ? "accepted" : "unknown", at: now },
            ],
            quotedReply: activeQuote
              ? {
                  messageId: activeQuote.messageId,
                  direction: activeQuote.direction,
                  preview: activeQuote.label,
                }
              : null,
          }
          setThreadDetail((prev) =>
            prev && prev.id === effectiveThreadDetail.id
              ? { ...prev, messages: dedupeWhatsAppMessages([outgoingMedia, ...prev.messages]) }
              : prev,
          )
          setQueue((prev) => {
            if (!prev) return prev
            return {
              ...prev,
              rows: prev.rows.map((row) =>
                row.id === effectiveThreadDetail.id
                  ? {
                      ...row,
                      updatedAt: now,
                      direction: "out",
                      kind: activeFile.kind,
                      preview: "[Media]",
                    }
                  : row,
              ),
            }
          })
          setTimeout(() => {
            threadScrollRef.current?.scrollToEnd({ animated: true })
          }, 60)
        }
      } else {
        await loadConversationDetail(effectiveThreadDetail.id, { silent: true })
        void fetchQueue(filter, debouncedQuery, limit, { silent: true })
      }

      setReplyNotice({
        tone:
          submission.outcome === "accepted"
            ? "positive"
            : submission.outcome === "unknown" || submission.outcome === "stale"
              ? "warning"
              : "danger",
        message: getWhatsAppReplyStatusLabel(submission.outcome, locale),
      })
    } finally {
      uploadAbortRef.current = null
      setSendingAttachment(false)
      setUploadProgress(null)
    }
  }

  const handleCancelMediaDownload = () => {
    downloadAbortRef.current?.abort()
    downloadAbortRef.current = null
    setDownloadingMedia(false)
    setDownloadProgress(null)
    setReplyNotice({
      tone: "info",
      message: getWhatsAppAttachmentErrorMessage("cancelled", locale),
    })
  }

  const handleMediaDownloadOrOpen = async (
    msg: WhatsAppMessageItem,
    url: string,
    action: "download" | "open" | "share",
  ) => {
    if (denied || !authorizedForShortcut) {
      setReplyNotice({
        tone: "danger",
        message: getWhatsAppAttachmentErrorMessage("unauthorized", locale),
      })
      return
    }
    if (action === "download") {
      const controller = new AbortController()
      downloadAbortRef.current = controller
      setDownloadingMedia(true)
      setDownloadProgress({ loaded: 0, total: 100, percent: 15 })
      try {
        if (Platform.OS === "web") {
          for (const pct of [40, 80, 100]) {
            if (controller.signal.aborted) return
            setDownloadProgress({ loaded: pct, total: 100, percent: pct })
            await new Promise((r) => setTimeout(r, 70))
          }
          setReplyNotice({
            tone: "positive",
            message: ar
              ? `معاينة محلية: اكتمل تنزيل المرفق المؤمّن (${msg.body || "ملف"}) للموظف المصرح له.`
              : `Local preview: authorized download completed for ${msg.body || "file"}.`,
          })
          return
        }
        await apiClient.downloadWhatsAppMedia({
          conversationId: effectiveThreadDetail?.id ?? "",
          messageId: msg.messageId,
          queryKey: msg.kind === "audio" ? "audio" : "media",
          signal: controller.signal,
          onProgress: (p) => setDownloadProgress(p),
        })
        await Linking.openURL(url).catch(() => {})
        setReplyNotice({
          tone: "positive",
          message: ar ? "تم تنزيل المرفق المؤمّن بنجاح." : "Authorized attachment downloaded.",
        })
      } catch (err) {
        if (controller.signal.aborted) {
          setReplyNotice({
            tone: "info",
            message: getWhatsAppAttachmentErrorMessage("cancelled", locale),
          })
        } else if (err instanceof NileLinkApiError && err.httpStatus === 403) {
          setReplyNotice({
            tone: "danger",
            message: getWhatsAppAttachmentErrorMessage("unauthorized", locale),
          })
        } else {
          setReplyNotice({
            tone: "danger",
            message: getWhatsAppAttachmentErrorMessage("download_failed", locale),
          })
        }
      } finally {
        downloadAbortRef.current = null
        setDownloadingMedia(false)
        setDownloadProgress(null)
      }
      return
    }
    if (action === "share") {
      if (Platform.OS === "web") {
        setReplyNotice({
          tone: "info",
          message: ar
            ? `معاينة محلية: تم تجهيز مشاركة المرفق المؤمّن (${msg.body || "ملف"}) عبر نظام الجهاز.`
            : `Local preview: system share ready for authorized attachment (${msg.body || "file"}).`,
        })
        return
      }
      void Share.share({
        title: msg.body || "NileLink Media",
        message: `${msg.body || "NileLink Media"}\n${url}`,
        url,
      }).catch(() => {})
      return
    }
    if (Platform.OS === "web") {
      setReplyNotice({
        tone: "info",
        message: ar
          ? `معاينة محلية: فتح المرفق المؤمّن (${msg.body || "ملف"}) بنجاح.`
          : `Local preview: opened authorized attachment ${msg.body || "file"}.`,
      })
      return
    }
    void Linking.openURL(url).catch(() => {
      setReplyNotice({
        tone: "danger",
        message: getWhatsAppAttachmentErrorMessage("download_failed", locale),
      })
    })
  }

  const handleOpenLocationMaps = (mapsUrl: string, coordsText: string) => {
    if (Platform.OS === "web") {
      setReplyNotice({
        tone: "info",
        message: ar
          ? `معاينة محلية: فتح الموقع الجغرافي (${coordsText}) في تطبيق الخرائط.`
          : `Local preview: opening location (${coordsText}) in Maps app.`,
      })
      return
    }
    const nativeUrl =
      Platform.OS === "ios"
        ? `https://maps.apple.com/?q=${encodeURIComponent(coordsText)}`
        : mapsUrl
    void Linking.openURL(nativeUrl).catch(() => {
      void Linking.openURL(mapsUrl).catch(() => {})
    })
  }

  const handleConfirmContactConsentAction = async () => {
    if (!pendingContactConsent) return
    const action = pendingContactConsent
    setPendingContactConsent(null)
    if (action.type === "call" && action.value) {
      const cleanTel = action.value.replace(/[^\d+]/g, "")
      if (Platform.OS === "web") {
        setReplyNotice({
          tone: "info",
          message: ar
            ? `بعد موافقتك: فتح تطبيق الهاتف للاتصال بـ ${cleanTel}.`
            : `Confirmed: opening phone dialer for ${cleanTel}.`,
        })
        return
      }
      void Linking.openURL(`tel:${cleanTel}`).catch(() => {})
      return
    }
    if (action.type === "email" && action.value) {
      if (Platform.OS === "web") {
        setReplyNotice({
          tone: "info",
          message: ar
            ? `بعد موافقتك: فتح تطبيق البريد لـ ${action.value}.`
            : `Confirmed: opening mail client for ${action.value}.`,
        })
        return
      }
      void Linking.openURL(`mailto:${action.value}`).catch(() => {})
      return
    }
    const vcard = buildVCardFromParsedContact(action.card)
    if (Platform.OS === "web") {
      setReplyNotice({
        tone: "positive",
        message: ar
          ? `تم تجهيز بطاقة جهة الاتصال (${action.card.name}) للحفظ بعد موافقتك.`
          : `Prepared vCard for ${action.card.name} after your confirmation.`,
      })
      return
    }
    void Share.share({
      title: `${action.card.name}.vcf`,
      message: vcard,
    }).catch(() => {})
  }

  // MOB-048: Handle OS call / background interruption gracefully while recording
  useEffect(() => {
    if (!appIsActive && voiceState.mode === "recording") {
      if (Platform.OS !== "web") {
        try {
          audioRecorder.pause()
        } catch {
          // Ignore platform pause errors on abrupt interruption
        }
      }
      setVoiceState(voiceMachineRef.current.interrupt())
    }
  }, [appIsActive, audioRecorder, voiceState.mode])

  // MOB-048: Cleanup active native recording on unmount
  useEffect(() => {
    return () => {
      if (Platform.OS !== "web") {
        void audioRecorder.stop().catch(() => {})
      }
    }
  }, [audioRecorder])

  const finalizeNativeOrWebClip = useCallback(async (): Promise<WhatsAppRecordedVoiceClip | null> => {
    const snap = voiceMachineRef.current.getSnapshot()
    if (snap.clip) return snap.clip
    setVoiceState(voiceMachineRef.current.beginPreparing())

    if (Platform.OS === "web") {
      await new Promise((r) => setTimeout(r, 90))
      const clip: WhatsAppRecordedVoiceClip = {
        mimeType: "audio/mp4",
        bytes: createMinimalValidMp4VoiceBytes(2048),
        durationMs: Math.max(1000, snap.elapsedMs),
        uri: null,
        waveformSnapshot: snap.waveform.length > 0 ? snap.waveform : [0.35, 0.65, 0.5, 0.72, 0.44],
      }
      setVoiceState(voiceMachineRef.current.setReadyClip(clip))
      return clip
    }

    try {
      await audioRecorder.stop()
      const uri = audioRecorder.uri
      if (!uri) {
        setVoiceState(voiceMachineRef.current.failRecording())
        return null
      }
      const res = await fetch(uri)
      const ab = await res.arrayBuffer()
      const bytes = new Uint8Array(ab)
      const clip: WhatsAppRecordedVoiceClip = {
        mimeType: "audio/mp4",
        bytes,
        durationMs: Math.max(1000, snap.elapsedMs),
        uri,
        waveformSnapshot: snap.waveform,
      }
      const readySnap = voiceMachineRef.current.setReadyClip(clip)
      setVoiceState(readySnap)
      return readySnap.mode === "ready" ? readySnap.clip : null
    } catch {
      setVoiceState(voiceMachineRef.current.failRecording())
      return null
    }
  }, [audioRecorder])

  // MOB-048: Live waveform + timer tick loop (auto-stops at 2:00)
  useEffect(() => {
    if (voiceState.mode !== "recording") return
    const intervalMs = 150
    const timer = setInterval(() => {
      let level = 0.28
      if (Platform.OS === "web") {
        webWavePhaseRef.current += 0.55
        const wave = Math.abs(Math.sin(webWavePhaseRef.current)) * 0.55 + Math.abs(Math.cos(webWavePhaseRef.current * 0.41)) * 0.35
        level = Math.max(0.18, Math.min(0.95, wave))
      } else {
        try {
          const st = audioRecorder.getStatus()
          level = normalizeMeteringDbToLevel(st.metering)
        } catch {
          level = 0.26
        }
      }
      const next = voiceMachineRef.current.tick(intervalMs, level)
      setVoiceState(next)
      if (next.autoStoppedAtLimit) {
        void finalizeNativeOrWebClip()
      }
    }, intervalMs)
    return () => clearInterval(timer)
  }, [audioRecorder, finalizeNativeOrWebClip, voiceState.mode])

  const handleStartVoiceRecording = async () => {
    if (replyBlockReason !== null || sendingReply || sendingVoice) return
    setReplyNotice(null)
    setVoiceState(voiceMachineRef.current.beginPermissionRequest())

    if (Platform.OS === "web") {
      if (initialVoicePreviewSim === "permission_denied") {
        setVoiceState(voiceMachineRef.current.onPermissionDenied())
        return
      }
      setVoiceState(voiceMachineRef.current.startRecording())
      return
    }

    try {
      const perm = await requestRecordingPermissionsAsync()
      if (!perm.granted) {
        setVoiceState(voiceMachineRef.current.onPermissionDenied())
        return
      }
      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
      })
      await audioRecorder.prepareToRecordAsync()
      audioRecorder.record()
      setVoiceState(voiceMachineRef.current.startRecording())
    } catch {
      setVoiceState(voiceMachineRef.current.failRecording())
    }
  }

  const handlePauseVoiceRecording = () => {
    if (Platform.OS !== "web") {
      try {
        audioRecorder.pause()
      } catch {
        // Ignore platform pause error
      }
    }
    setVoiceState(voiceMachineRef.current.pause())
  }

  const handleResumeVoiceRecording = () => {
    if (Platform.OS !== "web") {
      try {
        audioRecorder.record()
      } catch {
        setVoiceState(voiceMachineRef.current.failRecording())
        return
      }
    }
    setVoiceState(voiceMachineRef.current.resume())
  }

  const handleDiscardVoiceRecording = () => {
    if (sendingVoice) return
    if (Platform.OS !== "web" && audioRecorder.isRecording) {
      void audioRecorder.stop().catch(() => {})
    }
    setVoiceState(voiceMachineRef.current.discard())
  }

  const handleSendVoiceRecording = async () => {
    if (!effectiveThreadDetail || sendingVoice || sendingReply) return
    const clip =
      voiceState.mode === "ready" && voiceState.clip
        ? voiceState.clip
        : await finalizeNativeOrWebClip()
    if (!clip) return

    const activeQuote = quotedTarget
    setSendingVoice(true)
    setReplyNotice(null)
    try {
      const submission = await voiceSendController.submit({
        detail: effectiveThreadDetail,
        clip,
        quote: activeQuote,
      })

      if ("blocked" in submission) {
        setReplyNotice({
          tone: "warning",
          message: getWhatsAppReplyStatusLabel(submission.blocked, locale),
        })
        return
      }
      if ("invalid" in submission) {
        if (submission.invalid !== "busy") {
          setReplyNotice({
            tone: "danger",
            message: getWhatsAppVoiceErrorMessage(submission.invalid, locale),
          })
        }
        return
      }

      if (submission.shouldClearClip) {
        setVoiceState(voiceMachineRef.current.discard())
      }
      if (submission.shouldClearQuote) {
        setQuotedTarget(null)
      }

      if (Platform.OS === "web") {
        const now = Date.now()
        previewNextIncomingIdRef.current += 1
        const newId = previewNextIncomingIdRef.current
        if (submission.outcome === "accepted" || submission.outcome === "unknown") {
          const outgoingVoice: WhatsAppMessageItem = {
            messageId: newId,
            direction: "out",
            kind: "audio",
            body: "[Media]",
            sentAt: now,
            delivery: submission.outcome === "accepted" ? "accepted" : "unknown",
            events: [
              { state: "queued", at: now - 500 },
              { state: submission.outcome === "accepted" ? "accepted" : "unknown", at: now },
            ],
            quotedReply: activeQuote
              ? {
                  messageId: activeQuote.messageId,
                  direction: activeQuote.direction,
                  preview: activeQuote.label,
                }
              : null,
          }
          setThreadDetail((prev) =>
            prev && prev.id === effectiveThreadDetail.id
              ? { ...prev, messages: dedupeWhatsAppMessages([outgoingVoice, ...prev.messages]) }
              : prev,
          )
          setQueue((prev) => {
            if (!prev) return prev
            return {
              ...prev,
              rows: prev.rows.map((row) =>
                row.id === effectiveThreadDetail.id
                  ? {
                      ...row,
                      updatedAt: now,
                      direction: "out",
                      kind: "audio",
                      preview: "[Media]",
                    }
                  : row,
              ),
            }
          })
          setTimeout(() => {
            threadScrollRef.current?.scrollToEnd({ animated: true })
          }, 60)
        }
      } else {
        await loadConversationDetail(effectiveThreadDetail.id, { silent: true })
        void fetchQueue(filter, debouncedQuery, limit, { silent: true })
      }

      setReplyNotice({
        tone:
          submission.outcome === "accepted"
            ? "positive"
            : submission.outcome === "unknown" || submission.outcome === "stale"
              ? "warning"
              : "danger",
        message: getWhatsAppReplyStatusLabel(submission.outcome, locale),
      })
    } finally {
      setSendingVoice(false)
    }
  }

  const handleReplyDraftChange = (val: string) => {
    const clipped = val.slice(0, WHATSAPP_MAX_REPLY_LENGTH)
    setReplyDraft(clipped)
    if (openConversationId) {
      draftsByConvRef.current[openConversationId] = clipped
    }
    if (replyNotice?.tone === "warning" || replyNotice?.tone === "danger") {
      setReplyNotice(null)
    }
  }

  const handleQuoteMessage = (msg: WhatsAppMessageItem) => {
    if (!canQuoteWhatsAppMessage(effectiveThreadDetail, msg)) return
    setCorrectionTarget(null)
    setCorrectionDraft("")
    setQuotedTarget(buildWhatsAppQuoteTarget(msg, locale))
    setReplyNotice(null)
  }

  const handleStartCorrection = (msg: WhatsAppMessageItem) => {
    if (!canCorrectWhatsAppMessage(effectiveThreadDetail, msg)) return
    const target = buildWhatsAppCorrectionTarget(msg)
    setStagedAttachment(null)
    setQuotedTarget(null)
    setEmojiOpen(false)
    setCorrectionTarget(target)
    setCorrectionDraft(target.originalBody)
    setComposerSelection({
      start: target.originalBody.length,
      end: target.originalBody.length,
    })
    setReplyNotice(null)
  }

  const handleCancelCorrection = () => {
    setCorrectionTarget(null)
    setCorrectionDraft("")
    setEmojiOpen(false)
  }

  const handleInsertQuickEmoji = (symbol: string) => {
    const isCorrecting = Boolean(correctionTarget)
    const currentText = isCorrecting ? correctionDraft : replyDraft
    const maxLen = isCorrecting
      ? getWhatsAppCorrectionMaxInputLength(locale)
      : WHATSAPP_MAX_REPLY_LENGTH
    const fallbackPos = currentText.length
    const start =
      composerSelection.start >= 0 && composerSelection.start <= currentText.length
        ? composerSelection.start
        : fallbackPos
    const end =
      composerSelection.end >= start && composerSelection.end <= currentText.length
        ? composerSelection.end
        : start
    const result = insertWhatsAppEmojiAtSelection({
      text: currentText,
      symbol,
      selectionStart: start,
      selectionEnd: end,
      maxLength: maxLen,
    })
    if (!result.inserted) return
    if (isCorrecting) {
      setCorrectionDraft(result.text)
    } else {
      setReplyDraft(result.text)
      if (openConversationId) {
        draftsByConvRef.current[openConversationId] = result.text
      }
    }
    setComposerSelection(result.nextSelection)
    setEmojiOpen(false)
  }

  const handleConfirmHideForMe = async () => {
    if (!effectiveThreadDetail || !hideConfirmMessage || hidingMessage) return
    const targetMid = hideConfirmMessage.messageId
    setHidingMessage(true)
    setReplyNotice(null)
    try {
      if (Platform.OS !== "web") {
        await apiClient.hideWhatsAppMessageForMe(effectiveThreadDetail.id, targetMid)
      }
      setThreadDetail((prev) => applyHiddenWhatsAppMessageForMe(prev, targetMid))
      if (quotedTarget?.messageId === targetMid) setQuotedTarget(null)
      if (correctionTarget?.messageId === targetMid) {
        setCorrectionTarget(null)
        setCorrectionDraft("")
      }
      setHideConfirmMessage(null)
      if (Platform.OS !== "web") {
        void loadConversationDetail(effectiveThreadDetail.id, { silent: true })
        void fetchQueue(filter, debouncedQuery, limit, { silent: true })
      }
    } catch {
      setHideConfirmMessage(null)
      setReplyNotice({
        tone: "danger",
        message: ar
          ? "تعذّر إخفاء الرسالة لديّ. حاول مجددًا."
          : "Could not hide message for you. Please try again.",
      })
    } finally {
      setHidingMessage(false)
    }
  }

  const handleSendReply = async () => {
    if (!effectiveThreadDetail || sendingReply) return

    const activeCorrection = correctionTarget
    let textToSend = ""
    let activeQuote = quotedTarget

    if (activeCorrection) {
      const built = buildWhatsAppCorrectionPayload(correctionDraft, locale)
      if (!built.valid) return
      textToSend = built.fullText
      activeQuote = {
        messageId: activeCorrection.messageId,
        direction: "out",
        label: activeCorrection.previewLabel,
      }
    } else {
      const check = validateWhatsAppReplyText(replyDraft)
      if (!check.valid) return
      textToSend = check.trimmed
    }

    setSendingReply(true)
    setReplyNotice(null)

    try {
      const submission = await replyController.submit({
        detail: effectiveThreadDetail,
        text: textToSend,
        quote: activeQuote,
      })

      if ("blocked" in submission) {
        setReplyNotice({
          tone: "warning",
          message: getWhatsAppReplyStatusLabel(submission.blocked, locale),
        })
        return
      }
      if ("invalid" in submission) {
        return
      }

      if (submission.shouldClearDraft) {
        if (activeCorrection) {
          setCorrectionTarget(null)
          setCorrectionDraft("")
        } else {
          setReplyDraft("")
          draftsByConvRef.current[effectiveThreadDetail.id] = ""
        }
      }
      if (submission.shouldClearQuote) {
        setQuotedTarget(null)
      }
      setEmojiOpen(false)

      if (Platform.OS === "web") {
        const now = Date.now()
        previewNextIncomingIdRef.current += 1
        const newId = previewNextIncomingIdRef.current
        if (submission.outcome === "accepted" || submission.outcome === "unknown") {
          const outgoingItem: WhatsAppMessageItem = {
            messageId: newId,
            direction: "out",
            kind: "text",
            body: textToSend,
            sentAt: now,
            delivery: submission.outcome === "accepted" ? "accepted" : "unknown",
            events: [
              {
                state: submission.outcome === "accepted" ? "accepted" : "unknown",
                at: now,
              },
            ],
            quotedReply: activeQuote
              ? {
                  messageId: activeQuote.messageId,
                  direction: activeQuote.direction,
                  preview: activeQuote.label,
                }
              : null,
          }
          setThreadDetail((prev) =>
            prev && prev.id === effectiveThreadDetail.id
              ? { ...prev, messages: dedupeWhatsAppMessages([outgoingItem, ...prev.messages]) }
              : prev,
          )
          setQueue((prev) => {
            if (!prev) return prev
            return {
              ...prev,
              rows: prev.rows.map((row) =>
                row.id === effectiveThreadDetail.id
                  ? {
                      ...row,
                      updatedAt: now,
                      direction: "out",
                      kind: "text",
                      preview: textToSend,
                      awaitingReply: false,
                    }
                  : row,
              ),
            }
          })
          setTimeout(() => {
            threadScrollRef.current?.scrollToEnd({ animated: true })
          }, 60)
        }
      } else {
        // Refresh from server to reflect authoritative status & never fabricate delivery
        await loadConversationDetail(effectiveThreadDetail.id, { silent: true })
        void fetchQueue(filter, debouncedQuery, limit, { silent: true })
      }

      setReplyNotice({
        tone:
          submission.outcome === "accepted"
            ? "positive"
            : submission.outcome === "unknown" || submission.outcome === "stale"
              ? "warning"
              : "danger",
        message: getWhatsAppReplyStatusLabel(submission.outcome, locale),
      })
    } finally {
      setSendingReply(false)
    }
  }

  // Chronological oldest -> newest for reader display
  const chronologicalMessages = useMemo(
    () => (effectiveThreadDetail ? [...effectiveThreadDetail.messages].reverse() : []),
    [effectiveThreadDetail],
  )

  const autoScrolledConvRef = useRef<string | null>(null)
  useEffect(() => {
    if (!openConversationId) {
      autoScrolledConvRef.current = null
      return
    }
    if (
      effectiveThreadDetail &&
      effectiveThreadDetail.id === openConversationId &&
      !loadingThread &&
      autoScrolledConvRef.current !== openConversationId
    ) {
      autoScrolledConvRef.current = openConversationId
      setTimeout(() => {
        threadScrollRef.current?.scrollToEnd({ animated: false })
      }, 60)
    }
  }, [effectiveThreadDetail, loadingThread, openConversationId])

  // Support direct preview URL `?diag_msg=<id>` for MOB-047 English diagnostics timeline inspection
  useEffect(() => {
    if (
      initialDiagnosticMessageId &&
      effectiveThreadDetail &&
      initialDiagAppliedRef.current !== initialDiagnosticMessageId
    ) {
      const match = effectiveThreadDetail.messages.find(
        (m) => m.messageId === initialDiagnosticMessageId && m.direction === "out",
      )
      if (match) {
        initialDiagAppliedRef.current = initialDiagnosticMessageId
        setDiagnosticMessage(match)
      }
    }
  }, [effectiveThreadDetail, initialDiagnosticMessageId])

  // Support direct preview URL `?attach_sim=rejected_file|preview_image` for MOB-049 inspection
  useEffect(() => {
    if (
      Platform.OS !== "web" ||
      !effectiveThreadDetail ||
      initialAttachSimAppliedRef.current
    ) {
      return
    }
    if (initialAttachmentPreviewSim === "rejected_file") {
      initialAttachSimAppliedRef.current = true
      setReplyNotice({
        tone: "danger",
        message: getWhatsAppAttachmentErrorMessage("unsupported_type", locale),
      })
    } else if (initialAttachmentPreviewSim === "preview_image") {
      const imgMsg = effectiveThreadDetail.messages.find((m) => m.kind === "image")
      if (imgMsg) {
        initialAttachSimAppliedRef.current = true
        setMediaPreviewTarget({
          message: imgMsg,
          url: apiClient.getWhatsAppMediaUrl(effectiveThreadDetail.id, imgMsg.messageId),
        })
      }
    } else if (initialAttachmentPreviewSim === "preview_video") {
      const vidMsg = effectiveThreadDetail.messages.find((m) => m.kind === "video")
      if (vidMsg) {
        initialAttachSimAppliedRef.current = true
        setMediaPreviewTarget({
          message: vidMsg,
          url: apiClient.getWhatsAppMediaUrl(effectiveThreadDetail.id, vidMsg.messageId),
        })
      }
    } else if (initialAttachmentPreviewSim === "network_error") {
      initialAttachSimAppliedRef.current = true
      setReplyNotice({
        tone: "warning",
        message: getWhatsAppReplyStatusLabel("unknown", locale),
      })
    }
  }, [apiClient, effectiveThreadDetail, initialAttachmentPreviewSim, locale])

  // Support direct preview URL `?action_sim=correction|hide_confirm|emoji_open|hidden_msg` for MOB-050 inspection
  useEffect(() => {
    if (
      Platform.OS !== "web" ||
      !effectiveThreadDetail ||
      initialActionSimAppliedRef.current
    ) {
      return
    }
    if (initialActionPreviewSim === "correction") {
      const targetMsg = effectiveThreadDetail.messages.find((m) =>
        canCorrectWhatsAppMessage(effectiveThreadDetail, m),
      )
      if (targetMsg) {
        initialActionSimAppliedRef.current = true
        const target = buildWhatsAppCorrectionTarget(targetMsg)
        setCorrectionTarget(target)
        setCorrectionDraft(target.originalBody)
        setComposerSelection({
          start: target.originalBody.length,
          end: target.originalBody.length,
        })
      }
    } else if (initialActionPreviewSim === "hide_confirm") {
      const targetMsg = effectiveThreadDetail.messages.find((m) =>
        canHideWhatsAppMessageForMe(m),
      )
      if (targetMsg) {
        initialActionSimAppliedRef.current = true
        setHideConfirmMessage(targetMsg)
      }
    } else if (initialActionPreviewSim === "emoji_open") {
      initialActionSimAppliedRef.current = true
      setReplyDraft(ar ? "تم تأكيد الشحنة " : "Shipment confirmed ")
      setEmojiOpen(true)
    } else if (initialActionPreviewSim === "hidden_msg") {
      const targetMsg = effectiveThreadDetail.messages.find((m) => m.messageId === 109) ?? effectiveThreadDetail.messages[0]
      if (targetMsg) {
        initialActionSimAppliedRef.current = true
        setThreadDetail((prev) => applyHiddenWhatsAppMessageForMe(prev, targetMsg.messageId))
      }
    }
  }, [ar, effectiveThreadDetail, initialActionPreviewSim])

  const activeDiagnostics = useMemo(
    () => (diagnosticMessage ? buildWhatsAppDeliveryDiagnostics(diagnosticMessage) : null),
    [diagnosticMessage],
  )

  // ── Thread View ─────────────────────────────────────────────────────────────
  if (openConversationId) {
    const title = effectiveThreadDetail
      ? formatWhatsAppDisplayTitle(effectiveThreadDetail)
      : ar
        ? "محادثة واتساب"
        : "WhatsApp Conversation"
    const isClosed = effectiveThreadDetail?.state === "closed"
    const oldestId = chronologicalMessages[0]?.messageId
    const isCorrectionMode = Boolean(correctionTarget)
    const activeComposerText = isCorrectionMode ? correctionDraft : replyDraft
    const activeMaxLength = isCorrectionMode
      ? getWhatsAppCorrectionMaxInputLength(locale)
      : WHATSAPP_MAX_REPLY_LENGTH
    const replyValid = isCorrectionMode
      ? buildWhatsAppCorrectionPayload(correctionDraft, locale).valid
      : validateWhatsAppReplyText(replyDraft).valid
    const anySending = sendingReply || sendingVoice || sendingAttachment || hidingMessage
    const canSubmitComposer =
      replyBlockReason === null &&
      !anySending &&
      (stagedAttachment !== null || replyValid)

    return (
      <KeyboardAvoidingView
        style={[styles.root, { backgroundColor: palette.canvas }]}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? 12 : 0}
      >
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
                {effectiveThreadDetail
                  ? `${formatWhatsAppDepartment(effectiveThreadDetail.department, locale)} · ${
                      replyWindowSummary ??
                      (isClosed ? (ar ? "مغلقة" : "Closed") : ar ? "مفتوحة" : "Open")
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
        {effectiveThreadDetail ? (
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
              {`${effectiveThreadDetail.company || (ar ? "غير مرتبطة بشركة" : "No company linked")} · ${
                effectiveThreadDetail.assigneeName ||
                (effectiveThreadDetail.assigneeId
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

        {/* Isolated Web Preview Reply-Window & Network Mode Switcher */}
        {Platform.OS === "web" ? (
          <View
            style={[
              styles.replySimWrap,
              {
                flexDirection: rowDirection,
                backgroundColor: palette.surface,
                borderBottomColor: palette.border,
              },
            ]}
          >
              {REPLY_SIM_OPTIONS.map((opt) => {
                const active = replyPreviewSim === opt.id
                return (
                  <Pressable
                    key={opt.id}
                    onPress={() => {
                      setReplyPreviewSim(opt.id)
                      setReplyNotice(null)
                    }}
                    style={[
                      styles.replySimChip,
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
                        fontSize: 11,
                        color: active ? "#ffffff" : palette.textSecondary,
                        fontWeight: active ? "700" : "500",
                      }}
                    >
                      {ar ? opt.ar : opt.en}
                    </AppText>
                  </Pressable>
                )
              })}
              <Pressable
                onPress={() => {
                  const nextRich = !richPreviewEnabled
                  setRichPreviewEnabled(nextRich)
                  if (openConversationId) {
                    const built = createIsolatedWebPreviewWhatsAppDetail(openConversationId, locale)
                    setThreadDetail(
                      nextRich
                        ? {
                            ...built,
                            messages: dedupeWhatsAppMessages([
                              ...createExtendedWhatsAppPreviewMessages(Date.now(), locale),
                              ...built.messages,
                            ]),
                          }
                        : built,
                    )
                  }
                }}
                style={[
                  styles.replySimChip,
                  {
                    backgroundColor: richPreviewEnabled ? WHATSAPP_BRAND_GREEN : palette.card,
                    borderColor: richPreviewEnabled ? WHATSAPP_BRAND_GREEN : palette.borderStrong,
                  },
                ]}
              >
                <AppText
                  variant="caption"
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                  latinDigits
                  style={{
                    fontSize: 11,
                    color: richPreviewEnabled ? "#ffffff" : palette.textSecondary,
                    fontWeight: richPreviewEnabled ? "700" : "500",
                  }}
                >
                  {ar ? "كل الأنواع (13+)" : "All Types (13+)"}
                </AppText>
              </Pressable>
          </View>
        ) : null}

        {loadingThread ? (
          <View style={styles.stateWrap}>
            <LoadingSkeletonState resolvedTheme={resolvedTheme} variant="list" rows={4} />
          </View>
        ) : threadError || !effectiveThreadDetail ? (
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
          <ScrollView ref={threadScrollRef} contentContainerStyle={styles.threadScroll}>
            {effectiveThreadDetail.more && oldestId ? (
              <Pressable
                disabled={loadingOlder}
                onPress={() =>
                  void loadConversationDetail(effectiveThreadDetail.id, { before: oldestId })
                }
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
                const isHiddenForMe = msg.kind === "hidden"
                const quotable = canQuoteWhatsAppMessage(effectiveThreadDetail, msg)
                const correctable = canCorrectWhatsAppMessage(effectiveThreadDetail, msg)
                const hideable = canHideWhatsAppMessageForMe(msg)
                const isBeingQuoted =
                  quotedTarget?.messageId === msg.messageId ||
                  correctionTarget?.messageId === msg.messageId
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
                          backgroundColor:
                            msg.kind === "sticker"
                              ? "transparent"
                              : isHiddenForMe
                                ? palette.surface
                                : outgoing
                                  ? resolvedTheme === "dark"
                                    ? "#16382b"
                                    : "#e7f7ef"
                                  : palette.card,
                          borderColor:
                            msg.kind === "sticker"
                              ? "transparent"
                              : isBeingQuoted
                                ? palette.accent
                                : outgoing
                                  ? "rgba(22, 163, 108, 0.35)"
                                  : palette.border,
                          borderWidth: msg.kind === "sticker" ? 0 : isBeingQuoted ? 1.5 : 1,
                        },
                      ]}
                    >
                      {/* Quoted Message Reference inside Sent/Received Bubble */}
                      {!isHiddenForMe && msg.quotedReply ? (
                        <View
                          style={[
                            styles.quoteCardInBubble,
                            {
                              backgroundColor:
                                resolvedTheme === "dark"
                                  ? "rgba(255,255,255,0.06)"
                                  : "rgba(13, 12, 11, 0.05)",
                              borderRightWidth: rtl ? 3 : 0,
                              borderLeftWidth: rtl ? 0 : 3,
                              borderRightColor: WHATSAPP_BRAND_GREEN,
                              borderLeftColor: WHATSAPP_BRAND_GREEN,
                            },
                          ]}
                        >
                          <AppText
                            variant="caption"
                            locale={locale}
                            resolvedTheme={resolvedTheme}
                            align={textAlign}
                            style={{ color: WHATSAPP_BRAND_GREEN, fontWeight: "700" }}
                          >
                            {msg.quotedReply.direction === "in"
                              ? ar
                                ? "اقتباس من العميل"
                                : "Quoted customer"
                              : ar
                                ? "اقتباس من الفريق"
                                : "Quoted team"}
                          </AppText>
                          <AppText
                            variant="caption"
                            tone="secondary"
                            locale={locale}
                            resolvedTheme={resolvedTheme}
                            align={textAlign}
                            numberOfLines={2}
                          >
                            {msg.quotedReply.preview}
                          </AppText>
                        </View>
                      ) : null}

                      {isHiddenForMe ? (
                        <View style={[styles.hiddenBubbleRow, { flexDirection: rowDirection }]}>
                          <AppIcon name="eye-off" size={14} color={palette.textTertiary} />
                          <AppText
                            variant="caption"
                            tone="tertiary"
                            locale={locale}
                            resolvedTheme={resolvedTheme}
                            align={textAlign}
                            style={{ fontStyle: "italic" }}
                          >
                            {ar ? "أُخفيت لديك فقط" : "Hidden for you only"}
                          </AppText>
                        </View>
                      ) : msg.kind === "audio" ? (
                        <WhatsAppVoiceBubblePlayer
                          conversationId={effectiveThreadDetail.id}
                          messageId={msg.messageId}
                          apiClient={apiClient}
                          outgoing={outgoing}
                          fileLabel={msg.body}
                          expired={
                            Platform.OS === "web" &&
                            initialVoicePreviewSim === "audio_expired" &&
                            !outgoing
                          }
                          locale={locale}
                          resolvedTheme={resolvedTheme}
                        />
                      ) : msg.kind === "image" ||
                        msg.kind === "video" ||
                        msg.kind === "sticker" ||
                        msg.kind === "document" ? (
                        <WhatsAppMediaBubble
                          baseUrl={apiClient.getBaseUrl()}
                          isAuthorizedStaff={authorizedForShortcut}
                          denied={denied}
                          conversationId={effectiveThreadDetail.id}
                          message={msg}
                          outgoing={outgoing}
                          locale={locale}
                          resolvedTheme={resolvedTheme}
                          onOpenPreview={(targetMsg, url) =>
                            setMediaPreviewTarget({ message: targetMsg, url })
                          }
                          onDownloadOrOpen={(targetMsg, url, action) =>
                            void handleMediaDownloadOrOpen(targetMsg, url, action)
                          }
                        />
                      ) : msg.kind === "text" ? (
                        <AppText
                          variant="body"
                          tone="primary"
                          locale={locale}
                          resolvedTheme={resolvedTheme}
                          align={textAlign}
                        >
                          {msg.body}
                        </AppText>
                      ) : (
                        <WhatsAppExtendedMessageBubble
                          message={msg}
                          locale={locale}
                          resolvedTheme={resolvedTheme}
                          onOpenMaps={handleOpenLocationMaps}
                          onRequestContactAction={setPendingContactConsent}
                        />
                      )}

                      <View style={[styles.bubbleFooterRow, { flexDirection: rowDirection }]}>
                        <View style={[styles.bubbleActionsGroup, { flexDirection: rowDirection }]}>
                          {quotable ? (
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel={ar ? "اقتباس هذه الرسالة" : "Quote this message"}
                              onPress={() => handleQuoteMessage(msg)}
                              style={[
                                styles.quoteActionBtn,
                                {
                                  borderColor:
                                    quotedTarget?.messageId === msg.messageId
                                      ? palette.accent
                                      : palette.borderStrong,
                                  backgroundColor:
                                    quotedTarget?.messageId === msg.messageId
                                      ? "rgba(164, 73, 42, 0.12)"
                                      : "transparent",
                                },
                              ]}
                            >
                              <AppText
                                variant="caption"
                                locale={locale}
                                resolvedTheme={resolvedTheme}
                                style={{
                                  fontSize: 11,
                                  color:
                                    quotedTarget?.messageId === msg.messageId
                                      ? palette.accent
                                      : palette.textSecondary,
                                  fontWeight: "600",
                                }}
                              >
                                {ar ? "اقتباس" : "Quote"}
                              </AppText>
                            </Pressable>
                          ) : null}

                          {correctable ? (
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel={
                                ar ? "إرسال تصحيح منفصل" : "Send a separate correction"
                              }
                              onPress={() => handleStartCorrection(msg)}
                              style={[
                                styles.quoteActionBtn,
                                styles.iconActionPill,
                                {
                                  borderColor:
                                    correctionTarget?.messageId === msg.messageId
                                      ? palette.accent
                                      : palette.borderStrong,
                                  backgroundColor:
                                    correctionTarget?.messageId === msg.messageId
                                      ? "rgba(164, 73, 42, 0.12)"
                                      : "transparent",
                                },
                              ]}
                            >
                              <AppIcon
                                name="pencil"
                                size={11}
                                color={
                                  correctionTarget?.messageId === msg.messageId
                                    ? palette.accent
                                    : palette.textSecondary
                                }
                              />
                              <AppText
                                variant="caption"
                                locale={locale}
                                resolvedTheme={resolvedTheme}
                                style={{
                                  fontSize: 11,
                                  color:
                                    correctionTarget?.messageId === msg.messageId
                                      ? palette.accent
                                      : palette.textSecondary,
                                  fontWeight: "600",
                                }}
                              >
                                {ar ? "تصحيح" : "Correct"}
                              </AppText>
                            </Pressable>
                          ) : null}

                          {hideable ? (
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel={
                                ar ? "إخفاء لديّ فقط" : "Hide for me only"
                              }
                              onPress={() => setHideConfirmMessage(msg)}
                              style={[
                                styles.hideIconBtn,
                                { borderColor: palette.borderStrong },
                              ]}
                            >
                              <AppIcon name="trash-2" size={12} color={palette.textTertiary} />
                            </Pressable>
                          ) : null}
                        </View>

                        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                          <AppText
                            variant="caption"
                            tone="tertiary"
                            locale="en"
                            resolvedTheme={resolvedTheme}
                            latinDigits
                          >
                            {formatWhatsAppTimeLabel(msg.sentAt, locale, false)}
                          </AppText>
                          {outgoing
                            ? (() => {
                                const mark = resolveWhatsAppDeliveryMark(
                                  msg.delivery,
                                  resolvedTheme,
                                  locale,
                                )
                                return (
                                  <Pressable
                                    accessibilityRole="button"
                                    accessibilityLabel={mark.label}
                                    onPress={() => handleOpenDiagnostics(msg)}
                                    style={[
                                      styles.deliveryMarkBtn,
                                      {
                                        backgroundColor:
                                          mark.state === "failed"
                                            ? resolvedTheme === "dark"
                                              ? "rgba(255, 144, 144, 0.14)"
                                              : "rgba(185, 28, 28, 0.08)"
                                            : mark.state === "unknown"
                                              ? resolvedTheme === "dark"
                                                ? "rgba(255, 186, 113, 0.14)"
                                                : "rgba(164, 72, 0, 0.08)"
                                              : "transparent",
                                      },
                                    ]}
                                  >
                                    <AppIcon
                                      name={mark.icon}
                                      size={15}
                                      color={mark.color}
                                      strokeWidth={2.2}
                                    />
                                    {mark.state === "failed" || mark.state === "unknown" ? (
                                      <AppText
                                        variant="caption"
                                        locale={locale}
                                        resolvedTheme={resolvedTheme}
                                        style={{
                                          fontSize: 11,
                                          color: mark.color,
                                          fontWeight: "700",
                                        }}
                                      >
                                        {mark.state === "failed"
                                          ? ar
                                            ? "فشل"
                                            : "Failed"
                                          : ar
                                            ? "غير مؤكد"
                                            : "Uncertain"}
                                      </AppText>
                                    ) : null}
                                  </Pressable>
                                )
                              })()
                            : null}
                        </View>
                      </View>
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

        {/* MOB-046: Reply Status Notice + Guarded Composer (Strict canReply & 24h replyUntil) */}
        <View
          style={[
            styles.composerWrap,
            { backgroundColor: palette.surface, borderTopColor: palette.border },
          ]}
        >
          {replyNotice ? (
            <StateBanner
              tone={replyNotice.tone}
              message={replyNotice.message}
              locale={locale}
              resolvedTheme={resolvedTheme}
            />
          ) : null}

          {replyBlockReason !== null ? (
            <StateBanner
              tone={
                replyBlockReason === "unknown" || replyBlockReason === "expired"
                  ? "warning"
                  : "info"
              }
              message={getWhatsAppReplyStatusLabel(replyBlockReason, locale)}
              locale={locale}
              resolvedTheme={resolvedTheme}
            />
          ) : (
            <>
              {correctionTarget ? (
                <View style={{ gap: 6 }}>
                  <StateBanner
                    tone="warning"
                    message={getWhatsAppCorrectionDisclosure(locale)}
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                  />
                  <View
                    style={[
                      styles.composerQuoteBar,
                      {
                        flexDirection: rowDirection,
                        backgroundColor: palette.card,
                        borderColor: palette.accent,
                        borderRightWidth: rtl ? 3 : 1,
                        borderLeftWidth: rtl ? 1 : 3,
                        borderRightColor: rtl ? palette.accent : palette.borderStrong,
                        borderLeftColor: rtl ? palette.borderStrong : palette.accent,
                      },
                    ]}
                  >
                    <View style={{ flex: 1, alignItems: rtl ? "flex-end" : "flex-start" }}>
                      <AppText
                        variant="caption"
                        locale={locale}
                        resolvedTheme={resolvedTheme}
                        style={{ color: palette.accent, fontWeight: "700" }}
                      >
                        {ar
                          ? "تصحيح منفصل مرتبط بالأصل"
                          : "Separate correction linked to original"}
                      </AppText>
                      <AppText
                        variant="caption"
                        tone="secondary"
                        locale={locale}
                        resolvedTheme={resolvedTheme}
                        numberOfLines={1}
                        align={textAlign}
                      >
                        {correctionTarget.previewLabel}
                      </AppText>
                    </View>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={ar ? "إلغاء التصحيح" : "Cancel correction"}
                      onPress={handleCancelCorrection}
                      style={styles.quoteCloseBtn}
                    >
                      <AppIcon name="x" size={16} color={palette.textSecondary} />
                    </Pressable>
                  </View>
                </View>
              ) : null}

              {quotedTarget && !correctionTarget ? (
                <View
                  style={[
                    styles.composerQuoteBar,
                    {
                      flexDirection: rowDirection,
                      backgroundColor: palette.card,
                      borderColor: palette.borderStrong,
                      borderRightWidth: rtl ? 3 : 1,
                      borderLeftWidth: rtl ? 1 : 3,
                      borderRightColor: rtl ? WHATSAPP_BRAND_GREEN : palette.borderStrong,
                      borderLeftColor: rtl ? palette.borderStrong : WHATSAPP_BRAND_GREEN,
                    },
                  ]}
                >
                  <View style={{ flex: 1, alignItems: rtl ? "flex-end" : "flex-start" }}>
                    <AppText
                      variant="caption"
                      locale={locale}
                      resolvedTheme={resolvedTheme}
                      style={{ color: WHATSAPP_BRAND_GREEN, fontWeight: "700" }}
                    >
                      {quotedTarget.direction === "in"
                        ? ar
                          ? "رد بالاقتباس على رسالة العميل"
                          : "Quoting customer message"
                        : ar
                          ? "رد بالاقتباس على رسالة الفريق"
                          : "Quoting team message"}
                    </AppText>
                    <AppText
                      variant="caption"
                      tone="secondary"
                      locale={locale}
                      resolvedTheme={resolvedTheme}
                      numberOfLines={1}
                      align={textAlign}
                    >
                      {quotedTarget.label}
                    </AppText>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={ar ? "إلغاء الاقتباس" : "Cancel quote"}
                    onPress={() => setQuotedTarget(null)}
                    style={styles.quoteCloseBtn}
                  >
                    <AppIcon name="x" size={16} color={palette.textSecondary} />
                  </Pressable>
                </View>
              ) : null}

              {stagedAttachment ? (
                <WhatsAppStagedAttachmentBar
                  attachment={stagedAttachment}
                  uploading={sendingAttachment}
                  uploadProgress={uploadProgress}
                  disabled={anySending}
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                  onCancel={handleCancelStagedOrUploadingAttachment}
                />
              ) : null}

              {emojiOpen && !stagedAttachment && voiceState.mode === "idle" ? (
                <View
                  style={[
                    styles.emojiBar,
                    {
                      backgroundColor: palette.card,
                      borderColor: palette.borderStrong,
                    },
                  ]}
                  accessibilityLabel={ar ? "رموز سريعة" : "Quick emojis"}
                >
                  {WHATSAPP_QUICK_EMOJIS.map((symbol) => (
                    <Pressable
                      key={symbol}
                      accessibilityRole="button"
                      accessibilityLabel={symbol}
                      onPress={() => handleInsertQuickEmoji(symbol)}
                      style={[
                        styles.emojiBtn,
                        { backgroundColor: palette.surface },
                      ]}
                    >
                      <AppText
                        variant="title"
                        locale="en"
                        resolvedTheme={resolvedTheme}
                        style={{ fontSize: 20, lineHeight: 24 }}
                      >
                        {symbol}
                      </AppText>
                    </Pressable>
                  ))}
                </View>
              ) : null}

              {voiceState.mode !== "idle" ? (
                <WhatsAppVoiceRecorderBar
                  mode={voiceState.mode}
                  elapsedMs={voiceState.elapsedMs}
                  waveform={voiceState.waveform}
                  clip={voiceState.clip}
                  errorReason={voiceState.errorReason}
                  busy={anySending}
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                  onPause={handlePauseVoiceRecording}
                  onResume={handleResumeVoiceRecording}
                  onFinishForPreview={() => void finalizeNativeOrWebClip()}
                  onDiscard={handleDiscardVoiceRecording}
                  onSendNow={() => void handleSendVoiceRecording()}
                  onRetryPermission={() => void handleStartVoiceRecording()}
                  onOpenSettings={() => void Linking.openSettings().catch(() => {})}
                />
              ) : (
                <>
                  <View style={[styles.composerInputRow, { flexDirection: rowDirection }]}>
                    {!stagedAttachment && !isCorrectionMode ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={ar ? "تسجيل رسالة صوتية" : "Record voice message"}
                        disabled={anySending}
                        onPress={() => void handleStartVoiceRecording()}
                        style={[
                          styles.micBtn,
                          {
                            backgroundColor: palette.card,
                            borderColor: palette.borderStrong,
                            opacity: anySending ? 0.5 : 1,
                          },
                        ]}
                      >
                        <AppIcon name="mic" size={18} color={WHATSAPP_BRAND_GREEN} />
                      </Pressable>
                    ) : null}
                    {!isCorrectionMode ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={ar ? "إرفاق صورة أو ملف" : "Attach image or file"}
                        disabled={anySending}
                        onPress={() => setAttachmentPickerOpen(true)}
                        style={[
                          styles.micBtn,
                          {
                            backgroundColor: stagedAttachment
                              ? "rgba(22, 163, 108, 0.14)"
                              : palette.card,
                            borderColor: stagedAttachment
                              ? WHATSAPP_BRAND_GREEN
                              : palette.borderStrong,
                            opacity: anySending ? 0.5 : 1,
                          },
                        ]}
                      >
                        <AppIcon
                          name="paperclip"
                          size={18}
                          color={stagedAttachment ? WHATSAPP_BRAND_GREEN : palette.textSecondary}
                        />
                      </Pressable>
                    ) : null}
                    {!stagedAttachment ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={ar ? "إدراج رمز سريع" : "Insert quick emoji"}
                        disabled={anySending}
                        onPress={() => setEmojiOpen((prev) => !prev)}
                        style={[
                          styles.micBtn,
                          {
                            backgroundColor: emojiOpen
                              ? "rgba(164, 73, 42, 0.14)"
                              : palette.card,
                            borderColor: emojiOpen ? palette.accent : palette.borderStrong,
                            opacity: anySending ? 0.5 : 1,
                          },
                        ]}
                      >
                        <AppIcon
                          name="sparkles"
                          size={17}
                          color={emojiOpen ? palette.accent : palette.textSecondary}
                        />
                      </Pressable>
                    ) : null}
                    <TextInput
                      value={stagedAttachment ? "" : activeComposerText}
                      onChangeText={(val) => {
                        if (isCorrectionMode) {
                          setCorrectionDraft(val.slice(0, activeMaxLength))
                        } else {
                          handleReplyDraftChange(val)
                        }
                      }}
                      onSelectionChange={(e) => {
                        setComposerSelection(e.nativeEvent.selection)
                      }}
                      editable={!anySending && !stagedAttachment}
                      multiline
                      maxLength={activeMaxLength}
                      placeholder={
                        stagedAttachment
                          ? ar
                            ? "إرسال المرفق"
                            : "Send attachment"
                          : isCorrectionMode
                            ? ar
                              ? "راجع نص التصحيح المنفصل"
                              : "Review separate correction text..."
                            : ar
                              ? "اكتب ردك على العميل"
                              : "Write a reply to the customer..."
                      }
                      placeholderTextColor={palette.textTertiary}
                      style={[
                        styles.composerInput,
                        {
                          backgroundColor: palette.card,
                          borderColor: isCorrectionMode
                            ? palette.accent
                            : palette.borderStrong,
                          color: palette.textPrimary,
                          textAlign,
                          opacity: stagedAttachment ? 0.7 : 1,
                        },
                      ]}
                    />
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={
                        stagedAttachment
                          ? ar
                            ? "إرسال المرفق"
                            : "Send attachment"
                          : isCorrectionMode
                            ? ar
                              ? "إرسال التصحيح"
                              : "Send correction"
                            : ar
                              ? "إرسال الرد"
                              : "Send reply"
                      }
                      disabled={!canSubmitComposer}
                      onPress={() =>
                        stagedAttachment
                          ? void handleSendStagedAttachment()
                          : void handleSendReply()
                      }
                      style={[
                        styles.sendReplyBtn,
                        {
                          backgroundColor: canSubmitComposer
                            ? isCorrectionMode
                              ? palette.accent
                              : WHATSAPP_BRAND_GREEN_DARK
                            : palette.borderStrong,
                          opacity: anySending ? 0.7 : 1,
                        },
                      ]}
                    >
                      <AppText
                        variant="caption"
                        locale={locale}
                        resolvedTheme="dark"
                        style={{ color: "#ffffff", fontWeight: "700" }}
                      >
                        {anySending
                          ? ar
                            ? "جارٍ..."
                            : "..."
                          : isCorrectionMode
                            ? ar
                              ? "إرسال التصحيح"
                              : "Send correction"
                            : ar
                              ? "إرسال"
                              : "Send"}
                      </AppText>
                    </Pressable>
                  </View>
                  {!stagedAttachment && activeComposerText.length > activeMaxLength - 300 ? (
                    <AppText
                      variant="caption"
                      tone="tertiary"
                      locale="en"
                      resolvedTheme={resolvedTheme}
                      latinDigits
                      align={textAlign}
                    >
                      {`${activeComposerText.length}/${activeMaxLength}`}
                    </AppText>
                  ) : null}
                </>
              )}
            </>
          )}
        </View>

        {/* Conversation Details Bottom Sheet (Exact v1.0 4-field Profile + 24h Window) */}
        <BottomSheet
          visible={detailsSheetOpen}
          title={ar ? "ملف محادثة واتساب" : "Conversation Details"}
          onClose={() => setDetailsSheetOpen(false)}
          locale={locale}
          resolvedTheme={resolvedTheme}
        >
          {effectiveThreadDetail ? (
            <View style={{ gap: 12 }}>
              <View style={[styles.detailCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
                <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                  {ar ? "العميل ورقم واتساب" : "Contact & WhatsApp Number"}
                </AppText>
                <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                  {formatWhatsAppDisplayTitle(effectiveThreadDetail)}
                </AppText>
                <AppText variant="caption" tone="secondary" locale="en" resolvedTheme={resolvedTheme} latinDigits align={textAlign}>
                  {`+${effectiveThreadDetail.contactWaId}`}
                </AppText>
              </View>

              <View style={[styles.detailCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
                <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                  {ar ? "الشركة" : "Company"}
                </AppText>
                <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                  {effectiveThreadDetail.company || (ar ? "غير مرتبطة بشركة" : "Not linked")}
                </AppText>
              </View>

              <View style={[styles.detailCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
                <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                  {ar ? "القسم" : "Department"}
                </AppText>
                <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                  {formatWhatsAppDepartment(effectiveThreadDetail.department, locale)}
                </AppText>
              </View>

              <View style={[styles.detailCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
                <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                  {ar ? "الموظف المسؤول" : "Assigned Employee"}
                </AppText>
                <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                  {effectiveThreadDetail.assigneeName ||
                    (effectiveThreadDetail.assigneeId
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
                  {ar ? "حالة المحادثة ونافذة الرد (24 ساعة)" : "Status & 24h Reply Window"}
                </AppText>
                <View style={{ alignItems: rtl ? "flex-end" : "flex-start", gap: 6, marginTop: 2 }}>
                  <StatusBadge
                    label={isClosed ? (ar ? "مغلقة" : "Closed") : ar ? "مفتوحة" : "Open"}
                    tone={isClosed ? "neutral" : "positive"}
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                  />
                  <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                    {replyBlockReason !== null
                      ? getWhatsAppReplyStatusLabel(replyBlockReason, locale)
                      : formatWhatsAppReplyWindowRemaining(effectiveThreadDetail.replyUntil, locale)}
                  </AppText>
                </View>
              </View>
            </View>
          ) : null}
        </BottomSheet>

        {/* MOB-047: Strictly English LTR Message Delivery & Error Diagnostics Sheet */}
        <BottomSheet
          visible={Boolean(activeDiagnostics)}
          title="Message details"
          onClose={() => {
            setDiagnosticMessage(null)
            setCopiedDiagnosticReport(false)
          }}
          locale="en"
          resolvedTheme={resolvedTheme}
        >
          {activeDiagnostics
            ? (() => {
                const headerMark = resolveWhatsAppDeliveryMark(
                  activeDiagnostics.state,
                  resolvedTheme,
                  "en",
                )
                return (
                  <View style={{ gap: 12 }}>
                    {/* Summary Headline Card (English LTR) */}
                    <View
                      style={[
                        styles.diagSummaryCard,
                        {
                          backgroundColor: palette.surface,
                          borderColor:
                            activeDiagnostics.state === "failed"
                              ? palette.danger
                              : activeDiagnostics.state === "unknown"
                                ? palette.warning
                                : palette.border,
                        },
                      ]}
                    >
                      <View style={styles.diagSummaryHeader}>
                        <AppIcon
                          name={headerMark.icon}
                          size={18}
                          color={headerMark.color}
                          strokeWidth={2.2}
                        />
                        <AppText
                          variant="bodyStrong"
                          locale="en"
                          resolvedTheme={resolvedTheme}
                          align="left"
                          style={{ color: headerMark.color, flex: 1 }}
                        >
                          {activeDiagnostics.summary}
                        </AppText>
                      </View>
                      {!activeDiagnostics.provesDelivery && activeDiagnostics.hasMetaAcceptance ? (
                        <AppText
                          variant="caption"
                          tone="secondary"
                          locale="en"
                          resolvedTheme={resolvedTheme}
                          align="left"
                        >
                          Meta acceptance alone does not confirm handset delivery.
                        </AppText>
                      ) : null}
                    </View>

                    {/* Chronological English Delivery Timeline */}
                    <View
                      style={[
                        styles.diagTimelineCard,
                        { backgroundColor: palette.surface, borderColor: palette.border },
                      ]}
                    >
                      <AppText
                        variant="caption"
                        tone="tertiary"
                        locale="en"
                        resolvedTheme={resolvedTheme}
                        align="left"
                        style={{ fontWeight: "700", letterSpacing: 0.4 }}
                      >
                        DELIVERY TIMELINE (UTC)
                      </AppText>

                      {activeDiagnostics.timeline.length === 0 ? (
                        <AppText
                          variant="caption"
                          tone="secondary"
                          locale="en"
                          resolvedTheme={resolvedTheme}
                          align="left"
                        >
                          No provider confirmation receipt recorded yet.
                        </AppText>
                      ) : (
                        activeDiagnostics.timeline.map((step, idx) => {
                          const stepMark = resolveWhatsAppDeliveryMark(
                            step.state,
                            resolvedTheme,
                            "en",
                          )
                          const isLast = idx === activeDiagnostics.timeline.length - 1
                          return (
                            <View key={`${step.state}-${step.at}-${idx}`} style={styles.diagStepRow}>
                              <View style={styles.diagRailCol}>
                                <View
                                  style={[
                                    styles.diagStepIconWrap,
                                    {
                                      borderColor: stepMark.color,
                                      backgroundColor: palette.card,
                                    },
                                  ]}
                                >
                                  <AppIcon
                                    name={stepMark.icon}
                                    size={12}
                                    color={stepMark.color}
                                    strokeWidth={2.2}
                                  />
                                </View>
                                {!isLast ? (
                                  <View
                                    style={[styles.diagRailLine, { backgroundColor: palette.borderStrong }]}
                                  />
                                ) : null}
                              </View>
                              <View style={{ flex: 1, paddingBottom: isLast ? 0 : 10, gap: 2 }}>
                                <AppText
                                  variant="bodyStrong"
                                  tone="primary"
                                  locale="en"
                                  resolvedTheme={resolvedTheme}
                                  align="left"
                                  style={{ fontSize: 13 }}
                                >
                                  {step.stageLabelEn}
                                </AppText>
                                <AppText
                                  variant="caption"
                                  tone="tertiary"
                                  locale="en"
                                  resolvedTheme={resolvedTheme}
                                  latinDigits
                                  align="left"
                                >
                                  {step.isoTimestamp}
                                </AppText>
                                {step.safeCode ? (
                                  <View
                                    style={[
                                      styles.diagErrorPill,
                                      {
                                        backgroundColor: palette.dangerSoft,
                                        borderColor: palette.danger,
                                      },
                                    ]}
                                  >
                                    <AppText
                                      variant="caption"
                                      tone="danger"
                                      locale="en"
                                      resolvedTheme={resolvedTheme}
                                      latinDigits
                                      align="left"
                                      style={{ fontWeight: "700" }}
                                    >
                                      {`Code: ${step.safeCode}`}
                                    </AppText>
                                  </View>
                                ) : null}
                              </View>
                            </View>
                          )
                        })
                      )}
                    </View>

                    {activeDiagnostics.advisory ? (
                      <StateBanner
                        tone={activeDiagnostics.state === "failed" ? "danger" : "warning"}
                        message={activeDiagnostics.advisory}
                        locale="en"
                        resolvedTheme={resolvedTheme}
                      />
                    ) : null}

                    {/* Actions: Copy sanitized English report & Close */}
                    <View style={styles.diagActionsRow}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Copy details"
                        onPress={() =>
                          void handleCopyDiagnosticReport(activeDiagnostics.plainTextReport)
                        }
                        style={[
                          styles.diagActionBtn,
                          {
                            backgroundColor: "rgba(22, 163, 108, 0.14)",
                            borderColor: WHATSAPP_BRAND_GREEN,
                          },
                        ]}
                      >
                        <AppIcon name="copy" size={14} color={WHATSAPP_BRAND_GREEN} />
                        <AppText
                          variant="caption"
                          locale="en"
                          resolvedTheme={resolvedTheme}
                          style={{ color: WHATSAPP_BRAND_GREEN, fontWeight: "700" }}
                        >
                          {copiedDiagnosticReport ? "Copied" : "Copy details"}
                        </AppText>
                      </Pressable>

                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Close"
                        onPress={() => {
                          setDiagnosticMessage(null)
                          setCopiedDiagnosticReport(false)
                        }}
                        style={[
                          styles.diagActionBtn,
                          {
                            backgroundColor: palette.card,
                            borderColor: palette.borderStrong,
                          },
                        ]}
                      >
                        <AppText
                          variant="caption"
                          tone="primary"
                          locale="en"
                          resolvedTheme={resolvedTheme}
                          style={{ fontWeight: "700" }}
                        >
                          Close
                        </AppText>
                      </Pressable>
                    </View>
                  </View>
                )
              })()
            : null}
        </BottomSheet>

        {/* MOB-049 & MOB-061: Extended Media & Document Picker BottomSheet */}
        <WhatsAppAttachmentPickerSheet
          visible={attachmentPickerOpen}
          locale={locale}
          resolvedTheme={resolvedTheme}
          onClose={() => setAttachmentPickerOpen(false)}
          onSelectValidated={(attachment) => {
            replaceStagedAttachment(attachment)
            setReplyNotice(null)
          }}
          onValidationError={(msg) => {
            setReplyNotice({ tone: "danger", message: msg })
          }}
        />

        {/* MOB-049 & MOB-061: Authorized Image Zoom / Fullscreen Video / Sticker / Document Preview Modal */}
        <WhatsAppMediaPreviewSheet
          visible={Boolean(mediaPreviewTarget)}
          message={mediaPreviewTarget?.message ?? null}
          mediaUrl={mediaPreviewTarget?.url ?? null}
          downloading={downloadingMedia}
          downloadProgress={downloadProgress}
          locale={locale}
          resolvedTheme={resolvedTheme}
          onClose={() => setMediaPreviewTarget(null)}
          onCancelDownload={handleCancelMediaDownload}
          onDownloadOrOpen={(targetMsg, url, action) =>
            void handleMediaDownloadOrOpen(targetMsg, url, action)
          }
        />

        {/* MOB-061: Explicit User Consent Sheet before Contact Call, Email, or vCard Save */}
        <BottomSheet
          visible={Boolean(pendingContactConsent)}
          title={
            pendingContactConsent?.type === "call"
              ? ar
                ? "تأكيد الاتصال الهاتفي"
                : "Confirm Phone Call"
              : pendingContactConsent?.type === "email"
                ? ar
                  ? "تأكيد مراسلة البريد"
                  : "Confirm Email Action"
                : ar
                  ? "تأكيد حفظ جهة الاتصال"
                  : "Confirm Save Contact"
          }
          onClose={() => setPendingContactConsent(null)}
          locale={locale}
          resolvedTheme={resolvedTheme}
        >
          {pendingContactConsent ? (
            <View style={{ gap: 12 }}>
              <StateBanner
                tone="info"
                message={
                  pendingContactConsent.type === "call"
                    ? ar
                      ? `سيتم فتح تطبيق الهاتف للاتصال بـ ${pendingContactConsent.card.name} (${pendingContactConsent.value}) فقط بعد موافقتك.`
                      : `Your phone dialer will open to call ${pendingContactConsent.card.name} (${pendingContactConsent.value}) only after your confirmation.`
                    : pendingContactConsent.type === "email"
                      ? ar
                        ? `سيتم فتح تطبيق البريد لمراسلة ${pendingContactConsent.value}.`
                        : `Your email app will open to compose to ${pendingContactConsent.value}.`
                      : ar
                        ? `سيتم تجهيز بطاقة vCard لحفظ «${pendingContactConsent.card.name}» في جهات اتصال جهازك بعد موافقتك.`
                        : `A vCard for "${pendingContactConsent.card.name}" will be prepared to save to your device contacts after your confirmation.`
                }
                locale={locale}
                resolvedTheme={resolvedTheme}
              />
              <View style={styles.diagActionsRow}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => void handleConfirmContactConsentAction()}
                  style={[
                    styles.diagActionBtn,
                    {
                      backgroundColor: WHATSAPP_BRAND_GREEN_DARK,
                      borderColor: WHATSAPP_BRAND_GREEN_DARK,
                    },
                  ]}
                >
                  <AppText
                    variant="caption"
                    locale={locale}
                    resolvedTheme="dark"
                    style={{ color: "#ffffff", fontWeight: "700" }}
                  >
                    {ar ? "موافقة والمتابعة" : "Confirm & Continue"}
                  </AppText>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setPendingContactConsent(null)}
                  style={[
                    styles.diagActionBtn,
                    { backgroundColor: palette.card, borderColor: palette.borderStrong },
                  ]}
                >
                  <AppText
                    variant="caption"
                    tone="primary"
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    style={{ fontWeight: "700" }}
                  >
                    {ar ? "إلغاء" : "Cancel"}
                  </AppText>
                </Pressable>
              </View>
            </View>
          ) : null}
        </BottomSheet>

        {/* MOB-050: Honest Hide-For-Me-Only Confirmation Sheet (Original stays with customer & audit log) */}
        <BottomSheet
          visible={Boolean(hideConfirmMessage)}
          title={ar ? "إخفاء لديّ فقط؟" : "Hide for you only?"}
          onClose={() => {
            if (!hidingMessage) setHideConfirmMessage(null)
          }}
          locale={locale}
          resolvedTheme={resolvedTheme}
        >
          {hideConfirmMessage ? (
            <View style={{ gap: 12 }}>
              <StateBanner
                tone="warning"
                message={getWhatsAppHideForMeDisclosure(locale)}
                locale={locale}
                resolvedTheme={resolvedTheme}
              />
              <View style={styles.diagActionsRow}>
                <Pressable
                  accessibilityRole="button"
                  disabled={hidingMessage}
                  onPress={() => void handleConfirmHideForMe()}
                  style={[
                    styles.diagActionBtn,
                    {
                      backgroundColor: palette.danger,
                      borderColor: palette.danger,
                      opacity: hidingMessage ? 0.6 : 1,
                    },
                  ]}
                >
                  <AppIcon name="eye-off" size={14} color="#ffffff" />
                  <AppText
                    variant="caption"
                    locale={locale}
                    resolvedTheme="dark"
                    style={{ color: "#ffffff", fontWeight: "700" }}
                  >
                    {hidingMessage
                      ? ar
                        ? "جارٍ الإخفاء..."
                        : "Hiding..."
                      : ar
                        ? "إخفاء لديّ فقط"
                        : "Hide for me only"}
                  </AppText>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  disabled={hidingMessage}
                  onPress={() => setHideConfirmMessage(null)}
                  style={[
                    styles.diagActionBtn,
                    {
                      backgroundColor: palette.card,
                      borderColor: palette.borderStrong,
                    },
                  ]}
                >
                  <AppText
                    variant="caption"
                    tone="primary"
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    style={{ fontWeight: "700" }}
                  >
                    {ar ? "إلغاء" : "Cancel"}
                  </AppText>
                </Pressable>
              </View>
            </View>
          ) : null}
        </BottomSheet>
      </KeyboardAvoidingView>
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

                    {/* Message Preview Line + Outgoing Delivery Mark + Unread Count */}
                    <View style={[styles.previewRow, { flexDirection: rowDirection }]}>
                      {row.direction === "out"
                        ? (() => {
                            const rowMark = resolveWhatsAppDeliveryMark(
                              row.delivery,
                              resolvedTheme,
                              locale,
                            )
                            return (
                              <AppIcon
                                name={rowMark.icon}
                                size={14}
                                color={rowMark.color}
                                strokeWidth={2.2}
                              />
                            )
                          })()
                        : null}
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
    gap: 6,
  },
  quoteCardInBubble: {
    borderRadius: 10,
    paddingHorizontal: 9,
    paddingVertical: 6,
    gap: 2,
  },
  replySimWrap: {
    flexWrap: "wrap",
    alignItems: "center",
    paddingHorizontal: LAYOUT.screenPadding,
    paddingVertical: 8,
    gap: 6,
    borderBottomWidth: 1,
  },
  replySimChip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  bubbleFooterRow: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    marginTop: 2,
  },
  quoteActionBtn: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  bubbleActionsGroup: {
    alignItems: "center",
    gap: 5,
    flexWrap: "wrap",
  },
  iconActionPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  hideIconBtn: {
    width: 24,
    height: 22,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  hiddenBubbleRow: {
    alignItems: "center",
    gap: 6,
    paddingVertical: 2,
  },
  emojiBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 6,
    gap: 6,
  },
  emojiBtn: {
    width: 40,
    height: 36,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  composerWrap: {
    paddingHorizontal: LAYOUT.screenPadding,
    paddingVertical: 10,
    borderTopWidth: 1,
    gap: 8,
  },
  composerQuoteBar: {
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
  },
  quoteCloseBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  composerInputRow: {
    alignItems: "flex-end",
    gap: 8,
  },
  micBtn: {
    width: 42,
    height: 42,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  composerInput: {
    flex: 1,
    minHeight: 42,
    maxHeight: 112,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  sendReplyBtn: {
    minWidth: 68,
    height: 42,
    paddingHorizontal: 14,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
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
  deliveryMarkBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: RADIUS.pill,
  },
  diagSummaryCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    gap: 6,
  },
  diagSummaryHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  diagTimelineCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    gap: 8,
  },
  diagStepRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
  },
  diagRailCol: {
    width: 24,
    alignItems: "center",
  },
  diagStepIconWrap: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  diagRailLine: {
    width: 2,
    minHeight: 20,
    flex: 1,
    marginTop: 2,
  },
  diagErrorPill: {
    alignSelf: "flex-start",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    marginTop: 3,
  },
  diagActionsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  diagActionBtn: {
    flex: 1,
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
})
