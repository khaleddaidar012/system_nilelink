/**
 * MOB-051 — Employee Mailbox Screen (Own Work Email Connection, Folders, Unread Counter,
 * Webmail Launch, Back & Home Navigation, Threaded View & Single Message View).
 *
 * Strictly matches website `v1.0` (`MailboxPanel.tsx` + `lib/mailbox/handler.ts`):
 * - Connect / Disconnect own `@nilelinklogistics.com` mailbox (password encrypted server-side).
 * - Open Webmail (`https://webmail.nilelinklogistics.com/Mondo/lang/sys/login.aspx`).
 * - Back (`رجوع`) & Home (`الرئيسية`) navigation buttons, Refresh, Compose, Unread badge.
 * - Hides duplicate `Sent` tab when `Sent Items` exists while merging hidden `Sent` messages
 *   so ALL sent emails remain accessible!
 * - Groups `Deleted Items` and `Trash` under ONE Trash icon with `Primary` / `Other deleted messages`
 *   source switcher — strictly NEVER moves or deletes messages!
 * - Supports both Threaded (`محادثات`) and Single (`فردي`) modes.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  Linking,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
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
import { StateBanner, StatusBadge } from "../components/ui"
import { AppIcon } from "../components/ui/AppIcon"
import { AppText } from "../components/ui/AppText"
import { isRtlLocale, type AppLocale } from "../i18n/translations"
import { isStaffRole, type SessionBootstrapSnapshot } from "../navigation/routingCore"
import type { NileLinkMobileApiClient } from "../services/apiClient"
import { NileLinkApiError } from "../services/apiContract"
import {
  EmailPrintPreviewModal,
  FullScreenEmailModal,
  IsolatedEmailBody,
  type MailboxReadableMessage,
} from "../components/staff/MailboxEmailViewerComponents"
import { MailboxComposeSheet } from "../components/staff/MailboxComposeSheet"
import { MailboxPersonalDetailsControls } from "../components/staff/MailboxPersonalDetailsModal"
import { MailboxSendProgressBar } from "../components/staff/MailboxSendProgressBar"
import { MailEnableDeliveryModal } from "../components/staff/MailEnableDeliveryCard"
import {
  createPreviewMailEnableDeliveryReport,
  createUnconnectedMailEnableReport,
  type MailEnableDeliveryPreviewSim,
  type MailEnableDeliveryReport,
} from "../staff/mailEnableDeliveryCore"
import {
  getNileLinkMailboxSignature,
  type PersonalDetailsInput,
} from "../staff/mailboxSignatureCore"
import {
  createPreviewMailboxProgressStage,
  MailboxSendProgressController,
  type MailboxSendProgressPreviewSim,
  type MailboxSendProgressStage,
} from "../staff/mailboxSendProgressCore"
import {
  buildMailboxSendDraft,
  buildOptimisticSentThreadMessage,
  buildPreviewAcceptedSentBody,
  buildRecipientReviewSummary,
  getMailboxSendOutcomeNotice,
  isUncertainMailboxSendError,
  MailboxSendAttemptGuard,
  pickSavedReplySource,
  type MailboxComposeDraft,
} from "../staff/mailboxComposeCore"
import {
  shouldHideCompanySignature,
} from "../staff/mailboxEmailRenderCore"
import {
  buildMailThreads,
  createIsolatedWebPreviewMailboxBundle,
  formatMailboxDate,
  getMailboxErrorMessage,
  getMailboxFolderPresentation,
  isSentMailFolder,
  isViewingGroupedDeletedFolder,
  MAILBOX_COMPANY_DOMAIN,
  MAILBOX_WEBMAIL_URL,
  mergeMailboxListingsForFolder,
  normalizeMailboxConnectEmail,
  parseMailboxListingResponse,
  parseMailboxMessageResponse,
  parseMailboxStatusResponse,
  resolveVisibleMailboxFolders,
  stripQuotedEmailReply,
  type IndexedMailSummary,
  type MailListing,
  type MailMessage,
  type MailThread,
  type MailboxPreviewSim,
  type MailboxStatusSnapshot,
  type MailboxViewMode,
  type ThreadMessage,
} from "../staff/mailboxCore"
import {
  resolveStaffCapabilities,
  type StaffCapabilities,
  type StaffOverviewSnapshot,
} from "../staff/teamOverviewCore"
import {
  getPalette,
  LAYOUT,
  RADIUS,
  type ResolvedTheme,
  type ThemeMode,
} from "../theme/tokens"

export interface StaffMailboxScreenProps {
  apiClient: NileLinkMobileApiClient
  session: SessionBootstrapSnapshot
  staffOverview?: StaffOverviewSnapshot | null
  whatsAppUnreadCount?: number | null
  onUnreadCountChange?: (unreadCount: number) => void
  initialPreviewSim?: MailboxPreviewSim
  initialFolder?: string
  initialViewMode?: MailboxViewMode
  initialSettingsOpen?: boolean
  initialOpenUid?: number | null
  initialReaderOverlay?: "none" | "fullscreen" | "print"
  initialComposeMode?: "none" | "new" | "reply" | "reply_all"
  initialComposeSim?: "normal" | "two_replies" | "uncertain"
  initialSigPreviewOpen?: boolean
  initialPersonalActive?: boolean
  initialEditPersonalOpen?: boolean
  initialProgressSim?: MailboxSendProgressPreviewSim
  initialDeliverySim?: MailEnableDeliveryPreviewSim
  locale: AppLocale
  themeMode: ThemeMode
  resolvedTheme: ResolvedTheme
  onChangeLocale: (locale: AppLocale) => void
  onChangeThemeMode: (mode: ThemeMode) => void
  onBack: () => void
  onGoHome: () => void
  onSelectBottomTab: (tab: TeamTabKey) => void
  onSessionExpired?: () => void
  onUnauthorizedAccess?: () => void
}

const PREVIEW_SIM_OPTIONS: readonly {
  id: MailboxPreviewSim
  ar: string
  en: string
}[] = [
  { id: "connected", ar: "متصل", en: "Connected" },
  { id: "disconnected", ar: "غير مربوط", en: "Not Linked" },
  { id: "needs_setup", ar: "إعداد السيرفر", en: "Needs Setup" },
  { id: "empty", ar: "فارغ", en: "Empty" },
  { id: "unauthorized", ar: "غير مصرح (403)", en: "Unauthorized" },
]

export function StaffMailboxScreen({
  apiClient,
  session,
  staffOverview = null,
  whatsAppUnreadCount = null,
  onUnreadCountChange,
  initialPreviewSim = "connected",
  initialFolder = "INBOX",
  initialViewMode = "chat",
  initialSettingsOpen = false,
  initialOpenUid = null,
  initialReaderOverlay = "none",
  initialComposeMode = "none",
  initialComposeSim = "normal",
  initialSigPreviewOpen = false,
  initialPersonalActive = false,
  initialEditPersonalOpen = false,
  initialProgressSim = "none",
  initialDeliverySim = "none",
  locale,
  resolvedTheme,
  onChangeLocale,
  onChangeThemeMode,
  onBack,
  onGoHome,
  onSelectBottomTab,
  onSessionExpired,
  onUnauthorizedAccess,
}: StaffMailboxScreenProps) {
  const palette = getPalette(resolvedTheme)
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"
  const textAlign = rtl ? "right" : "left"
  const ar = locale === "ar"

  const [previewSim, setPreviewSim] = useState<MailboxPreviewSim>(initialPreviewSim)
  const previewBundle = useMemo(
    () =>
      Platform.OS === "web" && previewSim !== "unauthorized"
        ? createIsolatedWebPreviewMailboxBundle(previewSim, locale)
        : null,
    [locale, previewSim],
  )

  const [status, setStatus] = useState<MailboxStatusSnapshot | null>(() =>
    Platform.OS === "web" && previewBundle ? previewBundle.status : null,
  )
  const [denied, setDenied] = useState<boolean>(
    Platform.OS === "web" ? initialPreviewSim === "unauthorized" : !isStaffRole(session.role),
  )
  const [settingsOpen, setSettingsOpen] = useState<boolean>(initialSettingsOpen)
  const [connectEmailInput, setConnectEmailInput] = useState<string>(
    () => status?.email?.split("@")[0] ?? "",
  )
  const [connectPasswordInput, setConnectPasswordInput] = useState<string>("")
  const [connecting, setConnecting] = useState<boolean>(false)

  const [folder, setFolder] = useState<string>(initialFolder || "INBOX")
  const [page, setPage] = useState<number>(0)
  const [viewMode, setViewMode] = useState<MailboxViewMode>(initialViewMode)

  const [listing, setListing] = useState<MailListing | null>(() =>
    Platform.OS === "web" && previewBundle
      ? previewBundle.listingsByFolder[initialFolder || "INBOX"] ??
        previewBundle.listingsByFolder.INBOX ??
        null
      : null,
  )
  const [companionListings, setCompanionListings] = useState<MailListing[]>(() => {
    if (Platform.OS !== "web" || !previewBundle) return []
    const initFolder = initialFolder || "INBOX"
    if (initFolder.toLowerCase() === "inbox") {
      return [
        previewBundle.listingsByFolder["Sent Items"],
        previewBundle.listingsByFolder.Sent,
      ].filter((x): x is MailListing => Boolean(x))
    }
    if (/^sent items$/i.test(initFolder)) {
      return previewBundle.listingsByFolder.Sent ? [previewBundle.listingsByFolder.Sent] : []
    }
    return []
  })
  const [loadingList, setLoadingList] = useState<boolean>(Platform.OS !== "web")
  const [refreshingList, setRefreshingList] = useState<boolean>(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null)

  // Reader states (Threaded vs Single)
  const [activeThreadKey, setActiveThreadKey] = useState<string | null>(null)
  const [threadMessages, setThreadMessages] = useState<ThreadMessage[]>([])
  const [activeSingleMessage, setActiveSingleMessage] = useState<
    (MailMessage & { folder: string; uidValidity: string }) | null
  >(null)
  const [readingDetail, setReadingDetail] = useState<boolean>(false)
  const [expandedQuotes, setExpandedQuotes] = useState<Record<string, boolean>>({})
  const [fullScreenOpen, setFullScreenOpen] = useState<boolean>(false)
  const [printPreviewMessage, setPrintPreviewMessage] = useState<MailMessage | null>(null)
  const [composeDraft, setComposeDraft] = useState<MailboxComposeDraft | null>(null)
  const [composeSending, setComposeSending] = useState<boolean>(false)
  const [composeUncertain, setComposeUncertain] = useState<boolean>(false)
  const [composeError, setComposeError] = useState<string | null>(null)
  const [quickReplyText, setQuickReplyText] = useState<string>("")
  const [quickReplySig, setQuickReplySig] = useState<boolean>(true)
  const [quickSigPreviewOpen, setQuickSigPreviewOpen] = useState<boolean>(initialSigPreviewOpen)
  const [personalEnabled, setPersonalEnabled] = useState<boolean>(initialPersonalActive)
  const [quickReplySending, setQuickReplySending] = useState<boolean>(false)
  const [quickReplyUncertainId, setQuickReplyUncertainId] = useState<string | null>(null)
  const quickAttemptGuardRef = useRef<MailboxSendAttemptGuard>(new MailboxSendAttemptGuard())
  const sendProgressControllerRef = useRef<MailboxSendProgressController>(
    new MailboxSendProgressController(),
  )
  const [sendProgressStage, setSendProgressStage] = useState<MailboxSendProgressStage | null>(() => {
    if (Platform.OS !== "web" || initialProgressSim === "none") return null
    return createPreviewMailboxProgressStage(initialProgressSim)
  })
  useEffect(() => {
    if (Platform.OS === "web" && initialProgressSim !== "none") {
      const previewStage = createPreviewMailboxProgressStage(initialProgressSim)
      if (previewStage) sendProgressControllerRef.current.setPreviewStage(previewStage)
    }
  }, [initialProgressSim])
  const [deliveryPreviewSim, setDeliveryPreviewSim] = useState<MailEnableDeliveryPreviewSim>(
    Platform.OS === "web" ? initialDeliverySim : "none",
  )
  const [deliveryReport, setDeliveryReport] = useState<MailEnableDeliveryReport | null>(() =>
    Platform.OS === "web" && initialDeliverySim !== "none"
      ? createPreviewMailEnableDeliveryReport(initialDeliverySim)
      : null,
  )
  const [deliveryModalOpen, setDeliveryModalOpen] = useState<boolean>(
    Platform.OS === "web" && initialDeliverySim !== "none",
  )
  const [deliveryLoading, setDeliveryLoading] = useState<boolean>(false)
  const [lastSentDeliveryCtx, setLastSentDeliveryCtx] = useState<{
    sendRequestId: string
    messageId: string | null
    to: string[]
    cc: string[]
  } | null>(null)

  const handleOpenMailEnableTracking = async () => {
    setDeliveryModalOpen(true)
    if (Platform.OS === "web") {
      if (!deliveryReport) {
        const nextSim: MailEnableDeliveryPreviewSim =
          deliveryPreviewSim !== "none" ? deliveryPreviewSim : "unconnected"
        setDeliveryPreviewSim(nextSim)
        setDeliveryReport(
          lastSentDeliveryCtx
            ? createUnconnectedMailEnableReport({
                sendRequestId: lastSentDeliveryCtx.sendRequestId,
                messageId: lastSentDeliveryCtx.messageId,
                to: lastSentDeliveryCtx.to,
                cc: lastSentDeliveryCtx.cc,
                availability: "server_integration_required",
              })
            : createPreviewMailEnableDeliveryReport(nextSim),
        )
      }
      return
    }
    if (!lastSentDeliveryCtx) return
    setDeliveryLoading(true)
    try {
      const report = await apiClient.getMailboxDeliveryStatus({
        requestId: lastSentDeliveryCtx.sendRequestId,
        messageId: lastSentDeliveryCtx.messageId,
        to: lastSentDeliveryCtx.to,
        cc: lastSentDeliveryCtx.cc,
      })
      setDeliveryReport(report)
    } catch (err) {
      if (err instanceof NileLinkApiError && err.httpStatus === 401) {
        onSessionExpired?.()
        return
      }
      if (err instanceof NileLinkApiError && err.httpStatus === 403) {
        onUnauthorizedAccess?.()
        return
      }
      setDeliveryReport(
        createUnconnectedMailEnableReport({
          sendRequestId: lastSentDeliveryCtx.sendRequestId,
          messageId: lastSentDeliveryCtx.messageId,
          to: lastSentDeliveryCtx.to,
          cc: lastSentDeliveryCtx.cc,
          availability: "telemetry_unavailable",
        }),
      )
    } finally {
      setDeliveryLoading(false)
    }
  }
  const threadScrollRef = useRef<React.ComponentRef<typeof ScrollView> | null>(null)
  const [webReadKeys, setWebReadKeys] = useState<Set<string>>(() => new Set())
  const autoOpenedPreviewUidRef = useRef<string | null>(null)

  const listSeqRef = useRef<number>(0)
  const readSeqRef = useRef<number>(0)

  const capabilities: StaffCapabilities = useMemo(() => {
    if (Platform.OS === "web") {
      return resolveStaffCapabilities({
        role: previewSim === "unauthorized" ? "customer_admin" : "staff",
        rawPermissions: {
          staffCategory: "operations",
          canReviewDocuments: true,
          canViewShipmentData: true,
        },
      })
    }
    return staffOverview?.capabilities ?? resolveStaffCapabilities({ role: session.role })
  }, [previewSim, session.role, staffOverview?.capabilities])

  // Sync unread counter cleanly outside state updaters (React 19 strict safety)
  useEffect(() => {
    if (denied || !status?.connected) {
      onUnreadCountChange?.(0)
    } else {
      onUnreadCountChange?.(status.unread)
    }
  }, [denied, onUnreadCountChange, status?.connected, status?.unread])

  const loadStatus = useCallback(async () => {
    if (Platform.OS === "web") {
      if (previewSim === "unauthorized") {
        setDenied(true)
        setStatus(null)
        setListing(null)
        return
      }
      setDenied(false)
      const built = createIsolatedWebPreviewMailboxBundle(previewSim, locale)
      setStatus(built.status)
      setConnectEmailInput(built.status.email?.split("@")[0] ?? "")
      return
    }
    if (!isStaffRole(session.role)) {
      setDenied(true)
      setStatus(null)
      return
    }
    try {
      const raw = await apiClient.getMailboxStatus()
      const parsed = parseMailboxStatusResponse(raw)
      setStatus(parsed)
      setConnectEmailInput(parsed.email?.split("@")[0] ?? "")
      setDenied(false)
    } catch (err) {
      if (err instanceof NileLinkApiError) {
        if (err.httpStatus === 401 || err.code === "session_expired") {
          onSessionExpired?.()
          return
        }
        if (err.httpStatus === 403 || err.code === "forbidden") {
          setDenied(true)
          return
        }
        setErrorMsg(getMailboxErrorMessage(err.serverMessage || err.code, locale))
        return
      }
      setErrorMsg(getMailboxErrorMessage("MAIL_SERVER_UNAVAILABLE", locale))
    }
  }, [apiClient, locale, onSessionExpired, previewSim, session.role])

  useEffect(() => {
    void loadStatus()
  }, [loadStatus])

  const loadFolderListing = useCallback(
    async (
      targetFolder: string,
      targetPage: number,
      opts: { isRefresh?: boolean } = {},
    ) => {
      if (denied || !status?.available || !status.connected) {
        setListing(null)
        setCompanionListings([])
        setLoadingList(false)
        setRefreshingList(false)
        return
      }

      const seq = ++listSeqRef.current
      if (opts.isRefresh) setRefreshingList(true)
      else setLoadingList(true)
      setErrorMsg(null)

      if (Platform.OS === "web") {
        await new Promise((r) => setTimeout(r, 70))
        if (seq !== listSeqRef.current) return
        const built = createIsolatedWebPreviewMailboxBundle(previewSim, locale)
        const primary =
          built.listingsByFolder[targetFolder] ?? built.listingsByFolder.INBOX ?? null
        if (!primary) {
          setListing(null)
          setCompanionListings([])
          setLoadingList(false)
          setRefreshingList(false)
          return
        }
        const plan = resolveVisibleMailboxFolders(primary.folders)
        const companions: MailListing[] = []
        const lower = targetFolder.toLowerCase()
        if (lower === "inbox") {
          // Merge Sent Items + hidden duplicate Sent into INBOX threads
          for (const f of primary.folders) {
            if (isSentMailFolder(f) && f.path !== targetFolder) {
              const comp = built.listingsByFolder[f.path]
              if (comp) companions.push(comp)
            }
          }
        } else if (
          plan.sentItemsFolder &&
          targetFolder === plan.sentItemsFolder.path &&
          plan.hiddenDuplicateSentFolders.length > 0
        ) {
          // MOB-051 AC: Duplicate `Sent` tab is hidden, yet its messages stay merged & accessible inside `Sent Items`!
          for (const dup of plan.hiddenDuplicateSentFolders) {
            const comp = built.listingsByFolder[dup.path]
            if (comp) companions.push(comp)
          }
        }

        const adjustedPrimary: MailListing = {
          ...primary,
          messages: primary.messages.map((m) =>
            webReadKeys.has(`${primary.folder}:${m.uid}`) ? { ...m, seen: true } : m,
          ),
        }
        const unreadDelta = adjustedPrimary.messages.filter(
          (m) => !m.seen && targetFolder.toLowerCase() === "inbox",
        ).length
        setListing(adjustedPrimary)
        setCompanionListings(companions)
        if (targetFolder.toLowerCase() === "inbox") {
          setStatus((prev) => (prev ? { ...prev, unread: unreadDelta } : prev))
        }
        setLoadingList(false)
        setRefreshingList(false)
        return
      }

      try {
        const raw = await apiClient.listMailboxMessages({
          folder: targetFolder,
          page: targetPage,
        })
        if (seq !== listSeqRef.current) return
        const parsed = parseMailboxListingResponse(raw)
        setListing(parsed)
        setStatus((prev) => (prev ? { ...prev, unread: parsed.unread } : prev))

        const plan = resolveVisibleMailboxFolders(parsed.folders)
        const companionTargets: string[] = []
        if (targetFolder.toLowerCase() === "inbox") {
          for (const f of parsed.folders) {
            if (isSentMailFolder(f) && f.path !== targetFolder) {
              companionTargets.push(f.path)
            }
          }
        } else if (
          plan.sentItemsFolder &&
          targetFolder === plan.sentItemsFolder.path &&
          plan.hiddenDuplicateSentFolders.length > 0
        ) {
          for (const dup of plan.hiddenDuplicateSentFolders) {
            companionTargets.push(dup.path)
          }
        }

        if (companionTargets.length > 0) {
          const settled = await Promise.allSettled(
            companionTargets
              .slice(0, 2)
              .map((path) => apiClient.listMailboxMessages({ folder: path, page: 0 })),
          )
          if (seq !== listSeqRef.current) return
          const loaded = settled
            .filter((r): r is PromiseFulfilledResult<Record<string, unknown>> => r.status === "fulfilled")
            .map((r) => parseMailboxListingResponse(r.value))
          setCompanionListings(loaded)
        } else {
          setCompanionListings([])
        }
      } catch (err) {
        if (seq !== listSeqRef.current) return
        if (err instanceof NileLinkApiError && (err.httpStatus === 401 || err.code === "session_expired")) {
          onSessionExpired?.()
          return
        }
        const code = err instanceof NileLinkApiError ? err.serverMessage || err.code : "MAIL_SERVER_UNAVAILABLE"
        setErrorMsg(getMailboxErrorMessage(code, locale))
      } finally {
        if (seq === listSeqRef.current) {
          setLoadingList(false)
          setRefreshingList(false)
        }
      }
    },
    [apiClient, denied, locale, onSessionExpired, previewSim, status, webReadKeys],
  )

  useEffect(() => {
    void loadFolderListing(folder, page)
  }, [folder, loadFolderListing, page])

  const folderPlan = useMemo(
    () => resolveVisibleMailboxFolders(listing?.folders ?? previewBundle?.folders ?? []),
    [listing?.folders, previewBundle?.folders],
  )

  const viewingGroupedDeleted = useMemo(
    () => isViewingGroupedDeletedFolder(folderPlan, folder),
    [folder, folderPlan],
  )

  // Merged list for Single view (in `Sent Items`, includes messages from hidden duplicate `Sent`!)
  const singleMessages: IndexedMailSummary[] = useMemo(() => {
    if (!listing) return []
    const isSentItemsTarget =
      folderPlan.sentItemsFolder !== null && folder === folderPlan.sentItemsFolder.path
    const activeCompanions = isSentItemsTarget ? companionListings : []
    return mergeMailboxListingsForFolder(listing, activeCompanions, status?.email)
  }, [companionListings, folder, folderPlan.sentItemsFolder, listing, status?.email])

  // Merged conversation threads for Chat/Thread view (in `INBOX` merges Sent; in `Sent Items` merges hidden Sent!)
  const threads: MailThread[] = useMemo(() => {
    if (!listing) return []
    const merged = mergeMailboxListingsForFolder(listing, companionListings, status?.email)
    return buildMailThreads(merged, status?.email)
  }, [companionListings, listing, status?.email])

  const activeThread = useMemo(
    () => threads.find((t) => t.key === activeThreadKey) ?? null,
    [activeThreadKey, threads],
  )

  const handleSelectFolder = (nextFolder: string) => {
    readSeqRef.current += 1
    setActiveThreadKey(null)
    setThreadMessages([])
    setActiveSingleMessage(null)
    setExpandedQuotes({})
    setFolder(nextFolder)
    setPage(0)
    setErrorMsg(null)
  }

  const handleConnectMailbox = async () => {
    if (connecting || !status?.available) return
    const check = normalizeMailboxConnectEmail(connectEmailInput)
    if (!check.valid) {
      setErrorMsg(getMailboxErrorMessage(check.code, locale))
      return
    }
    if (!connectPasswordInput.trim()) {
      setErrorMsg(ar ? "أدخل كلمة مرور البريد." : "Enter your mailbox password.")
      return
    }

    setConnecting(true)
    setErrorMsg(null)
    setNoticeMsg(null)
    try {
      if (Platform.OS === "web") {
        await new Promise((r) => setTimeout(r, 120))
        setPreviewSim("connected")
        setStatus((prev) => ({
          available: true,
          connected: true,
          email: check.email,
          employeeName: prev?.employeeName ?? (ar ? "أحمد طارق" : "Ahmed Tarek"),
          unread: 2,
          needsServerSetup: false,
        }))
      } else {
        await apiClient.connectMailbox({
          email: check.email,
          password: connectPasswordInput,
        })
        await loadStatus()
      }
      setConnectPasswordInput("")
      setSettingsOpen(false)
      setFolder("INBOX")
      setPage(0)
      setNoticeMsg(ar ? "تم ربط صندوق البريد بحسابك بنجاح." : "Your work mailbox is now connected.")
    } catch (err) {
      const code =
        err instanceof NileLinkApiError
          ? err.serverMessage || err.code
          : "MAIL_SERVER_UNAVAILABLE"
      setErrorMsg(getMailboxErrorMessage(code, locale))
    } finally {
      setConnecting(false)
    }
  }

  const handleDisconnectMailbox = async () => {
    if (connecting) return
    setConnecting(true)
    setErrorMsg(null)
    setNoticeMsg(null)
    try {
      if (Platform.OS === "web") {
        await new Promise((r) => setTimeout(r, 100))
        setPreviewSim("disconnected")
        setStatus((prev) =>
          prev ? { ...prev, connected: false, email: null, unread: 0 } : prev,
        )
      } else {
        await apiClient.disconnectMailbox()
        await loadStatus()
      }
      listSeqRef.current += 1
      readSeqRef.current += 1
      setListing(null)
      setCompanionListings([])
      setActiveThreadKey(null)
      setThreadMessages([])
      setActiveSingleMessage(null)
      setConnectPasswordInput("")
      setSettingsOpen(false)
      setNoticeMsg(ar ? "تم فصل بريد العمل من حسابك." : "Work mailbox disconnected.")
    } catch (err) {
      const code =
        err instanceof NileLinkApiError
          ? err.serverMessage || err.code
          : "MAIL_SERVER_UNAVAILABLE"
      setErrorMsg(getMailboxErrorMessage(code, locale))
    } finally {
      setConnecting(false)
    }
  }

  const handleOpenWebmail = () => {
    if (Platform.OS === "web") {
      if (typeof window !== "undefined") {
        window.open(MAILBOX_WEBMAIL_URL, "_blank", "noopener,noreferrer")
      }
      return
    }
    void Linking.openURL(MAILBOX_WEBMAIL_URL).catch(() => {
      setErrorMsg(ar ? "تعذّر فتح رابط الويب ميل." : "Could not open webmail URL.")
    })
  }

  const handleOpenThread = async (thread: MailThread) => {
    const seq = ++readSeqRef.current
    setActiveThreadKey(thread.key)
    setActiveSingleMessage(null)
    setExpandedQuotes({})
    setReadingDetail(true)
    setThreadMessages([])
    setErrorMsg(null)

    const targetSlice = thread.messages.slice(-12)
    try {
      if (Platform.OS === "web") {
        await new Promise((r) => setTimeout(r, 60))
        if (seq !== readSeqRef.current) return
        const built = createIsolatedWebPreviewMailboxBundle(previewSim, locale)
        const loaded: ThreadMessage[] = targetSlice
          .map((item) => {
            const full = built.messagesByKey[`${item.folder}:${item.uid}`]
            if (!full) return null
            return {
              ...full,
              folder: item.folder,
              uidValidity: item.uidValidity,
              outgoing: item.outgoing,
            }
          })
          .filter((m): m is ThreadMessage => Boolean(m))
        setThreadMessages(loaded)
        const unreadKeys = targetSlice
          .filter((m) => !m.seen && !m.outgoing)
          .map((m) => `${m.folder}:${m.uid}`)
        if (unreadKeys.length > 0) {
          setWebReadKeys((prev) => {
            const next = new Set(prev)
            for (const k of unreadKeys) next.add(k)
            return next
          })
        }
        setReadingDetail(false)
        return
      }

      const settled = await Promise.allSettled(
        targetSlice.map(async (item): Promise<ThreadMessage | null> => {
          const raw = await apiClient.getMailboxMessage({
            folder: item.folder,
            uid: item.uid,
            uidValidity: item.uidValidity,
          })
          const parsed = parseMailboxMessageResponse(raw)
          if (!parsed) return null
          return {
            ...parsed,
            folder: item.folder,
            uidValidity: item.uidValidity,
            outgoing: item.outgoing,
          }
        }),
      )
      if (seq !== readSeqRef.current) return
      const loaded = settled
        .filter((r): r is PromiseFulfilledResult<ThreadMessage | null> => r.status === "fulfilled")
        .map((r) => r.value)
        .filter((m): m is ThreadMessage => Boolean(m))
        .sort((a, b) => (a.date ? Date.parse(a.date) : 0) - (b.date ? Date.parse(b.date) : 0))
      setThreadMessages(loaded)

      // Mark unread incoming messages in this thread read
      const unreadItems = targetSlice.filter((m) => !m.seen && !m.outgoing)
      for (const u of unreadItems) {
        try {
          const res = await apiClient.markMailboxMessageRead({
            folder: u.folder,
            uid: u.uid,
            uidValidity: u.uidValidity,
          })
          if (typeof res.unread === "number") {
            setStatus((prev) => (prev ? { ...prev, unread: res.unread! } : prev))
          }
        } catch {
          // Non-fatal individual mark-read error
        }
      }
    } catch (err) {
      if (seq === readSeqRef.current) {
        const code =
          err instanceof NileLinkApiError
            ? err.serverMessage || err.code
            : "MAIL_SERVER_UNAVAILABLE"
        setErrorMsg(getMailboxErrorMessage(code, locale))
      }
    } finally {
      if (seq === readSeqRef.current) setReadingDetail(false)
    }
  }

  const handleOpenSingleMessage = async (item: IndexedMailSummary) => {
    const seq = ++readSeqRef.current
    setActiveThreadKey(null)
    setThreadMessages([])
    setReadingDetail(true)
    setActiveSingleMessage(null)
    setErrorMsg(null)

    try {
      if (Platform.OS === "web") {
        await new Promise((r) => setTimeout(r, 60))
        if (seq !== readSeqRef.current) return
        const built = createIsolatedWebPreviewMailboxBundle(previewSim, locale)
        const full = built.messagesByKey[`${item.folder}:${item.uid}`]
        if (full) {
          setActiveSingleMessage({
            ...full,
            folder: item.folder,
            uidValidity: item.uidValidity,
          })
          if (!item.seen) {
            setWebReadKeys((prev) => {
              const next = new Set(prev)
              next.add(`${item.folder}:${item.uid}`)
              return next
            })
          }
        }
        setReadingDetail(false)
        return
      }

      const raw = await apiClient.getMailboxMessage({
        folder: item.folder,
        uid: item.uid,
        uidValidity: item.uidValidity,
      })
      if (seq !== readSeqRef.current) return
      const parsed = parseMailboxMessageResponse(raw)
      if (!parsed) {
        setErrorMsg(getMailboxErrorMessage("MESSAGE_NOT_FOUND", locale))
        return
      }
      setActiveSingleMessage({
        ...parsed,
        folder: item.folder,
        uidValidity: item.uidValidity,
      })
      if (!item.seen) {
        try {
          const res = await apiClient.markMailboxMessageRead({
            folder: item.folder,
            uid: item.uid,
            uidValidity: item.uidValidity,
          })
          if (typeof res.unread === "number") {
            setStatus((prev) => (prev ? { ...prev, unread: res.unread! } : prev))
          }
        } catch {
          // Non-fatal
        }
      }
    } catch (err) {
      if (seq === readSeqRef.current) {
        const code =
          err instanceof NileLinkApiError
            ? err.serverMessage || err.code
            : "MAIL_SERVER_UNAVAILABLE"
        setErrorMsg(getMailboxErrorMessage(code, locale))
      }
    } finally {
      if (seq === readSeqRef.current) setReadingDetail(false)
    }
  }

  const showMailbox = !denied && Boolean(status?.available && status.connected)
  const hasDetailOpen = Boolean(activeThread || activeSingleMessage || readingDetail)

  // MOB-052 + MOB-053: Direct web preview auto-open (`?open=501&reader=fullscreen|print&compose=reply_all|reply|new&compose_sim=two_replies|uncertain`)
  useEffect(() => {
    if (Platform.OS !== "web" || !showMailbox) return
    if (!initialOpenUid && initialComposeMode === "none") return
    const key = `${previewSim}:${folder}:${viewMode}:${initialOpenUid}:${initialReaderOverlay}:${initialComposeMode}:${initialComposeSim}`
    if (autoOpenedPreviewUidRef.current === key) return
    const bundle = createIsolatedWebPreviewMailboxBundle(previewSim, locale)

    if (!initialOpenUid && initialComposeMode === "new") {
      autoOpenedPreviewUidRef.current = key
      setComposeDraft(
        buildMailboxSendDraft({
          mode: "new",
          ownEmail: bundle.status.email,
        }),
      )
      setComposeUncertain(initialComposeSim === "uncertain")
      return
    }

    if (!initialOpenUid) return

    if (viewMode === "chat") {
      const targetThread = threads.find((th) =>
        th.messages.some((m) => m.uid === initialOpenUid),
      )
      if (!targetThread) return
      autoOpenedPreviewUidRef.current = key
      setActiveThreadKey(targetThread.key)
      setActiveSingleMessage(null)
      const loaded: ThreadMessage[] = targetThread.messages
        .map((m) => {
          const full = bundle.messagesByKey[`${m.folder}:${m.uid}`]
          if (!full) return null
          return {
            ...full,
            folder: m.folder,
            uidValidity: m.uidValidity,
            outgoing: m.outgoing,
          }
        })
        .filter((x): x is ThreadMessage => x !== null)

      if (initialComposeSim === "two_replies" && loaded.length > 0) {
        // Demonstrate MOB-053 acceptance test: 2 consecutive quick replies with immediate content + signature!
        const reply1Body = buildPreviewAcceptedSentBody({
          text: ar
            ? "الرد الأول: تم استلام المستندات المعدلة وجارٍ إدخالها على نافذة."
            : "Reply #1: Revised documents received and queued for Nafeza filing.",
          includeSignature: true,
          locale,
          employeeName: bundle.status.employeeName,
          employeeEmail: bundle.status.email,
        })
        const reply2Body = buildPreviewAcceptedSentBody({
          text: ar
            ? "الرد الثاني: تم تأكيد موعد الفحص الجمركي غدًا الساعة 10:00 صباحًا."
            : "Reply #2: Customs inspection confirmed for tomorrow at 10:00 AM.",
          includeSignature: true,
          locale,
          employeeName: bundle.status.employeeName,
          employeeEmail: bundle.status.email,
        })
        const nowMs = Date.now()
        loaded.push(
          buildOptimisticSentThreadMessage({
            subject: `Re: ${targetThread.subject}`,
            fromName: bundle.status.employeeName,
            fromEmail: bundle.status.email,
            to: [targetThread.counterpartEmail],
            cc: [],
            sentBody: reply1Body,
            nowMs: nowMs - 60_000,
          }),
          buildOptimisticSentThreadMessage({
            subject: `Re: ${targetThread.subject}`,
            fromName: bundle.status.employeeName,
            fromEmail: bundle.status.email,
            to: [targetThread.counterpartEmail],
            cc: [],
            sentBody: reply2Body,
            nowMs,
          }),
        )
      }

      setThreadMessages(loaded)

      if (initialReaderOverlay === "fullscreen") {
        setFullScreenOpen(true)
      } else if (initialReaderOverlay === "print" && loaded.length > 0) {
        const picked = loaded.find((m) => m.uid === initialOpenUid) ?? loaded[loaded.length - 1]
        setPrintPreviewMessage(picked)
      }

      if (initialComposeMode === "reply" || initialComposeMode === "reply_all") {
        const saved = pickSavedReplySource(loaded) ?? loaded[loaded.length - 1] ?? null
        const draft = buildMailboxSendDraft({
          mode: initialComposeMode,
          targetMessage: saved,
          ownEmail: bundle.status.email,
          fallbackFolder: folder,
          fallbackUidValidity: listing?.uidValidity,
        })
        setComposeDraft(draft)
        setComposeUncertain(initialComposeSim === "uncertain")
        if (initialComposeSim === "uncertain") {
          setComposeError(getMailboxErrorMessage("SEND_OUTCOME_UNKNOWN", locale))
        }
      }
      return
    }
    const targetItem = singleMessages.find((m) => m.uid === initialOpenUid)
    if (!targetItem) return
    const full = bundle.messagesByKey[`${targetItem.folder}:${targetItem.uid}`]
    if (!full) return
    autoOpenedPreviewUidRef.current = key
    setActiveThreadKey(null)
    setThreadMessages([])
    const singleWithMeta = {
      ...full,
      folder: targetItem.folder,
      uidValidity: targetItem.uidValidity,
    }
    setActiveSingleMessage(singleWithMeta)
    if (initialReaderOverlay === "fullscreen") {
      setFullScreenOpen(true)
    } else if (initialReaderOverlay === "print") {
      setPrintPreviewMessage(full)
    }
    if (initialComposeMode === "reply" || initialComposeMode === "reply_all") {
      const draft = buildMailboxSendDraft({
        mode: initialComposeMode,
        targetMessage: singleWithMeta,
        ownEmail: bundle.status.email,
        fallbackFolder: targetItem.folder,
        fallbackUidValidity: targetItem.uidValidity,
      })
      setComposeDraft(draft)
      setComposeUncertain(initialComposeSim === "uncertain")
      if (initialComposeSim === "uncertain") {
        setComposeError(getMailboxErrorMessage("SEND_OUTCOME_UNKNOWN", locale))
      }
    }
  }, [
    ar,
    folder,
    initialComposeMode,
    initialComposeSim,
    initialOpenUid,
    initialReaderOverlay,
    listing?.uidValidity,
    locale,
    previewSim,
    showMailbox,
    singleMessages,
    threads,
    viewMode,
  ])

  const handleSavePersonalDetails = useCallback(
    async (values: PersonalDetailsInput) => {
      if (Platform.OS === "web") {
        await new Promise((r) => setTimeout(r, 80))
        setStatus((prev) =>
          prev
            ? {
                ...prev,
                personal: {
                  ...values,
                  email: prev.email || undefined,
                  chatQuery: values.phone
                    ? "?staff=usr_staff_me&key=preview_signed_chat_token"
                    : "",
                },
              }
            : prev,
        )
        return
      }
      const res = await apiClient.saveMailboxPersonalDetails(values)
      if (res.personal) {
        setStatus((prev) => (prev ? { ...prev, personal: res.personal } : prev))
      }
    },
    [apiClient],
  )

  const quickPreviewSig = useMemo(
    () =>
      getNileLinkMailboxSignature({
        preview: true,
        employee: personalEnabled && quickReplySig ? status?.personal ?? null : null,
        fallbackEmail: status?.email ?? null,
      }),
    [personalEnabled, quickReplySig, status?.email, status?.personal],
  )

  const openComposeModal = (
    mode: "new" | "reply" | "reply_all",
    targetMsg?: (MailMessage & { folder?: string; uidValidity?: string; outgoing?: boolean }) | null,
  ) => {
    setComposeError(null)
    setComposeUncertain(false)
    setNoticeMsg(null)
    const savedTarget =
      targetMsg ??
      (activeThread
        ? pickSavedReplySource(threadMessages) ?? threadMessages[threadMessages.length - 1] ?? null
        : activeSingleMessage)
    setComposeDraft(
      buildMailboxSendDraft({
        mode,
        targetMessage: mode === "new" ? null : savedTarget,
        ownEmail: status?.email,
        fallbackFolder: folder,
        fallbackUidValidity: listing?.uidValidity,
        includePersonal: personalEnabled,
      }),
    )
  }

  const handleSubmitComposeDraft = async () => {
    if (!composeDraft || composeSending || composeUncertain) return
    const review = buildRecipientReviewSummary({
      toInput: composeDraft.to,
      ccInput: composeDraft.cc,
      ownEmail: status?.email,
      excludeOwnEmail: composeDraft.mode !== "new",
    })
    if (review.to.length === 0 || review.invalidAddresses.length > 0 || review.exceedsLimit) {
      setComposeError(
        ar
          ? "راجع عناوين المستلمين في To وCC قبل الإرسال."
          : "Please review To and CC recipient addresses before sending.",
      )
      return
    }
    const seq = readSeqRef.current
    const finishProgress = sendProgressControllerRef.current.start()
    setSendProgressStage(sendProgressControllerRef.current.getStage())
    setComposeSending(true)
    setComposeError(null)
    setNoticeMsg(null)

    try {
      if (Platform.OS === "web") {
        await new Promise((r) => setTimeout(r, 120))
        if (initialComposeSim === "uncertain") {
          setComposeUncertain(true)
          setComposeError(getMailboxErrorMessage("SEND_OUTCOME_UNKNOWN", locale))
          setSendProgressStage(finishProgress(undefined, "SEND_OUTCOME_UNKNOWN"))
          return
        }
        const previewBody = buildPreviewAcceptedSentBody({
          text: composeDraft.text,
          quote: composeDraft.quote,
          includeSignature: composeDraft.includeSignature,
          includePersonal: personalEnabled && composeDraft.includeSignature,
          personal: status?.personal ?? null,
          locale,
          employeeName: status?.employeeName,
          employeeEmail: status?.email,
        })
        if (composeDraft.reply && activeThread && seq === readSeqRef.current) {
          const optimistic = buildOptimisticSentThreadMessage({
            subject: composeDraft.subject,
            fromName: status?.employeeName,
            fromEmail: status?.email,
            to: review.to,
            cc: review.cc,
            sentBody: previewBody,
            attachments: composeDraft.attachments,
          })
          setThreadMessages((prev) => [...prev, optimistic])
          setTimeout(() => threadScrollRef.current?.scrollToEnd({ animated: true }), 80)
        }
        setComposeDraft(null)
        setLastSentDeliveryCtx({
          sendRequestId: composeDraft.requestId,
          messageId: null,
          to: review.to,
          cc: review.cc,
        })
        setDeliveryReport(
          createUnconnectedMailEnableReport({
            sendRequestId: composeDraft.requestId,
            to: review.to,
            cc: review.cc,
            availability: "server_integration_required",
          }),
        )
        setSendProgressStage(
          finishProgress({ accepted: true, partialDelivery: false, sentCopySaved: true }),
        )
        setNoticeMsg(
          getMailboxSendOutcomeNotice(
            { accepted: true, partialDelivery: false, sentCopySaved: true, sentBody: previewBody },
            locale,
          ).message,
        )
        return
      }

      const res = await apiClient.sendMailboxEmail({
        requestId: composeDraft.requestId,
        to: review.to,
        cc: review.cc,
        subject: composeDraft.subject.trim(),
        text: composeDraft.text,
        quote: composeDraft.quote,
        includeSignature: composeDraft.includeSignature,
        includePersonal: personalEnabled && composeDraft.includeSignature,
        locale: ar ? "ar" : "en",
        reply: composeDraft.reply,
        attachments: composeDraft.attachments.map((a) => ({
          name: a.name,
          contentType: a.contentType,
          base64: a.base64,
        })),
      })

      if (res.accepted) {
        const nextCtx = {
          sendRequestId: composeDraft.requestId,
          messageId: res.messageId ?? null,
          to: review.to,
          cc: review.cc,
        }
        setLastSentDeliveryCtx(nextCtx)
        setDeliveryReport(
          createUnconnectedMailEnableReport({
            sendRequestId: nextCtx.sendRequestId,
            messageId: nextCtx.messageId,
            to: nextCtx.to,
            cc: nextCtx.cc,
            availability: "server_integration_required",
          }),
        )
      }
      setSendProgressStage(
        finishProgress({
          accepted: Boolean(res.accepted),
          partialDelivery: Boolean(res.partialDelivery),
          sentCopySaved: res.sentCopySaved !== false,
        }),
      )

      if (composeDraft.reply && activeThread && seq === readSeqRef.current) {
        const optimistic = buildOptimisticSentThreadMessage({
          subject: composeDraft.subject,
          fromName: status?.employeeName,
          fromEmail: status?.email,
          to: review.to,
          cc: review.cc,
          sentBody: res.sentBody ?? { text: composeDraft.text },
          attachments: composeDraft.attachments,
        })
        setThreadMessages((prev) => [...prev, optimistic])
        setTimeout(() => threadScrollRef.current?.scrollToEnd({ animated: true }), 80)
      }
      setComposeDraft(null)
      const outcomeNotice = getMailboxSendOutcomeNotice(
        {
          accepted: Boolean(res.accepted),
          partialDelivery: Boolean(res.partialDelivery),
          sentCopySaved: res.sentCopySaved !== false,
          sentBody: res.sentBody,
        },
        locale,
      )
      setNoticeMsg(outcomeNotice.message)
      void loadFolderListing(folder, page, { isRefresh: true })
    } catch (err) {
      const code =
        err instanceof NileLinkApiError
          ? err.serverMessage || err.code
          : "SEND_OUTCOME_UNKNOWN"
      setSendProgressStage(finishProgress(undefined, code))
      const uncertain = isUncertainMailboxSendError(code)
      if (uncertain) setComposeUncertain(true)
      setComposeError(
        getMailboxErrorMessage(
          uncertain && code !== "REQUEST_CONFLICT" ? "SEND_OUTCOME_UNKNOWN" : code,
          locale,
        ),
      )
    } finally {
      setComposeSending(false)
    }
  }

  const handleSendQuickReply = async () => {
    if (!activeThread || quickReplySending) return
    const trimmed = quickReplyText.trim()
    if (!trimmed) return

    // Always reference a real saved IMAP message (`uidValidity > 0`) — NEVER an optimistic bubble!
    const savedSource = pickSavedReplySource(threadMessages)
    const recipient = savedSource
      ? savedSource.outgoing
        ? savedSource.to[0]?.address || activeThread.counterpartEmail
        : savedSource.replyTo[0]?.address ||
          savedSource.from[0]?.address ||
          activeThread.counterpartEmail
      : activeThread.counterpartEmail

    if (!recipient) {
      setErrorMsg(
        ar ? "لا يوجد عنوان بريد صالح للرد السريع." : "No valid recipient email for quick reply.",
      )
      return
    }

    const subject = /^re:/i.test(activeThread.subject || "")
      ? activeThread.subject
      : `Re: ${activeThread.subject || ""}`

    const fingerprint = JSON.stringify([
      recipient,
      subject,
      trimmed,
      savedSource?.uid ?? 0,
      quickReplySig,
    ])
    const attempt = quickAttemptGuardRef.current.getOrCreateRequestId(fingerprint)
    if (attempt.lockedUncertain) {
      setQuickReplyUncertainId(attempt.requestId)
      setErrorMsg(getMailboxErrorMessage("SEND_OUTCOME_UNKNOWN", locale))
      return
    }

    const seq = readSeqRef.current
    const finishProgress = sendProgressControllerRef.current.start()
    setSendProgressStage(sendProgressControllerRef.current.getStage())
    setQuickReplySending(true)
    setErrorMsg(null)
    setNoticeMsg(null)

    try {
      if (Platform.OS === "web") {
        await new Promise((r) => setTimeout(r, 90))
        if (initialComposeSim === "uncertain") {
          const lockedId = quickAttemptGuardRef.current.markUncertain(fingerprint)
          setQuickReplyUncertainId(lockedId)
          setErrorMsg(getMailboxErrorMessage("SEND_OUTCOME_UNKNOWN", locale))
          setSendProgressStage(finishProgress(undefined, "SEND_OUTCOME_UNKNOWN"))
          return
        }
        const previewBody = buildPreviewAcceptedSentBody({
          text: trimmed,
          includeSignature: quickReplySig,
          includePersonal: personalEnabled && quickReplySig,
          personal: status?.personal ?? null,
          locale,
          employeeName: status?.employeeName,
          employeeEmail: status?.email,
        })
        quickAttemptGuardRef.current.markConfirmedAccepted()
        setQuickReplyUncertainId(null)
        setSendProgressStage(
          finishProgress({ accepted: true, partialDelivery: false, sentCopySaved: true }),
        )
        if (seq === readSeqRef.current) {
          const optimistic = buildOptimisticSentThreadMessage({
            subject,
            fromName: status?.employeeName,
            fromEmail: status?.email,
            to: [recipient],
            cc: [],
            sentBody: previewBody,
          })
          setThreadMessages((prev) => [...prev, optimistic])
          setQuickReplyText("")
          setTimeout(() => threadScrollRef.current?.scrollToEnd({ animated: true }), 80)
        }
        setNoticeMsg(
          getMailboxSendOutcomeNotice(
            { accepted: true, partialDelivery: false, sentCopySaved: true, sentBody: previewBody },
            locale,
          ).message,
        )
        return
      }

      const res = await apiClient.sendMailboxEmail({
        requestId: attempt.requestId,
        to: [recipient],
        cc: [],
        subject,
        text: trimmed,
        includeSignature: quickReplySig,
        includePersonal: personalEnabled && quickReplySig,
        locale: ar ? "ar" : "en",
        ...(savedSource
          ? {
              reply: {
                folder: savedSource.folder,
                uid: savedSource.uid,
                uidValidity: savedSource.uidValidity,
              },
            }
          : {}),
        attachments: [],
      })

      quickAttemptGuardRef.current.markConfirmedAccepted()
      setQuickReplyUncertainId(null)
      if (res.accepted) {
        const nextCtx = {
          sendRequestId: attempt.requestId,
          messageId: res.messageId ?? null,
          to: [recipient],
          cc: [],
        }
        setLastSentDeliveryCtx(nextCtx)
        setDeliveryReport(
          createUnconnectedMailEnableReport({
            sendRequestId: nextCtx.sendRequestId,
            messageId: nextCtx.messageId,
            to: nextCtx.to,
            cc: nextCtx.cc,
            availability: "server_integration_required",
          }),
        )
      }
      setSendProgressStage(
        finishProgress({
          accepted: Boolean(res.accepted),
          partialDelivery: Boolean(res.partialDelivery),
          sentCopySaved: res.sentCopySaved !== false,
        }),
      )
      if (seq === readSeqRef.current) {
        const optimistic = buildOptimisticSentThreadMessage({
          subject,
          fromName: status?.employeeName,
          fromEmail: status?.email,
          to: [recipient],
          cc: [],
          sentBody: res.sentBody ?? { text: trimmed },
        })
        setThreadMessages((prev) => [...prev, optimistic])
        setQuickReplyText("")
        setTimeout(() => threadScrollRef.current?.scrollToEnd({ animated: true }), 80)
      }
      setNoticeMsg(
        getMailboxSendOutcomeNotice(
          {
            accepted: Boolean(res.accepted),
            partialDelivery: Boolean(res.partialDelivery),
            sentCopySaved: res.sentCopySaved !== false,
            sentBody: res.sentBody,
          },
          locale,
        ).message,
      )
      void loadFolderListing(folder, page, { isRefresh: true })
    } catch (err) {
      const code =
        err instanceof NileLinkApiError
          ? err.serverMessage || err.code
          : "SEND_OUTCOME_UNKNOWN"
      setSendProgressStage(finishProgress(undefined, code))
      const uncertain = isUncertainMailboxSendError(code)
      if (uncertain) {
        const lockedId = quickAttemptGuardRef.current.markUncertain(fingerprint)
        setQuickReplyUncertainId(lockedId)
      }
      setErrorMsg(
        getMailboxErrorMessage(
          uncertain && code !== "REQUEST_CONFLICT" ? "SEND_OUTCOME_UNKNOWN" : code,
          locale,
        ),
      )
    } finally {
      setQuickReplySending(false)
    }
  }

  const resolveAttachmentUrl = useCallback(
    (msg: MailboxReadableMessage, attachmentIndex: number): string | null => {
      if (Platform.OS === "web") return null
      return apiClient.getMailboxAttachmentUrl({
        folder: msg.folder,
        uid: msg.uid,
        uidValidity: msg.uidValidity ?? "",
        index: attachmentIndex,
      })
    },
    [apiClient],
  )

  const handleOpenAttachment = (msg: MailboxReadableMessage, attachmentIndex: number) => {
    const url = resolveAttachmentUrl(msg, attachmentIndex)
    if (!url) {
      setNoticeMsg(
        ar
          ? "معاينة الويب المعزولة لا تحمّل مرفقات الخادم الحية. على Android/iOS يُفتح المرفق عبر جلسة الموظف المصرح لها."
          : "Isolated web preview does not download live server attachments. On Android/iOS this opens via your authenticated staff session.",
      )
      return
    }
    void Linking.openURL(url).catch(() => {
      setErrorMsg(
        ar ? "تعذر فتح المرفق على هذا الجهاز." : "Could not open the attachment on this device.",
      )
    })
  }

  // ── Render Reader Detail View (Thread OR Single — MOB-052 Original HTML + Fullscreen + Print/PDF) ──
  if (showMailbox && hasDetailOpen) {
    const headerTitle = activeThread
      ? activeThread.subject || (ar ? "بدون عنوان" : "No subject")
      : activeSingleMessage?.subject || (ar ? "رسالة بريد" : "Email Message")
    const readableMessages: MailboxReadableMessage[] = activeThread
      ? threadMessages
      : activeSingleMessage
        ? [activeSingleMessage]
        : []
    const defaultPrintTarget: MailMessage | null =
      activeSingleMessage ??
      (threadMessages.length > 0 ? threadMessages[threadMessages.length - 1] : null)

    return (
      <View style={[styles.root, { backgroundColor: palette.canvas }]}>
        {/* Detail Header: Back + Subject + Fullscreen + Print/PDF + Home */}
        <View
          style={[
            styles.header,
            { flexDirection: rowDirection, borderBottomColor: palette.border },
          ]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={ar ? "رجوع لقائمة البريد" : "Back to mailbox list"}
            onPress={() => {
              readSeqRef.current += 1
              setFullScreenOpen(false)
              setPrintPreviewMessage(null)
              setActiveThreadKey(null)
              setThreadMessages([])
              setActiveSingleMessage(null)
              setReadingDetail(false)
            }}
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

          <View style={{ flex: 1, minWidth: 0, alignItems: rtl ? "flex-end" : "flex-start" }}>
            <AppText
              variant="bodyStrong"
              tone="primary"
              locale={locale}
              resolvedTheme={resolvedTheme}
              numberOfLines={1}
            >
              {headerTitle}
            </AppText>
            <AppText
              variant="caption"
              tone="secondary"
              locale="en"
              resolvedTheme={resolvedTheme}
              numberOfLines={1}
            >
              {activeThread
                ? `${activeThread.counterpart} · ${threadMessages.length} ${
                    ar ? "رسائل" : "messages"
                  }`
                : activeSingleMessage?.from[0]?.address || ""}
            </AppText>
          </View>

          <View style={[styles.navBtnsGroup, { flexDirection: rowDirection }]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={ar ? "عرض بملء الشاشة" : "Full screen"}
              disabled={readableMessages.length === 0}
              onPress={() => setFullScreenOpen(true)}
              style={[
                styles.iconBtn,
                {
                  backgroundColor: palette.card,
                  borderColor: palette.borderStrong,
                  opacity: readableMessages.length === 0 ? 0.45 : 1,
                },
              ]}
            >
              <AppIcon name="maximize-2" size={15} color={palette.accent} />
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={ar ? "طباعة الإيميل / PDF" : "Print email / PDF"}
              disabled={!defaultPrintTarget}
              onPress={() => {
                if (defaultPrintTarget) setPrintPreviewMessage(defaultPrintTarget)
              }}
              style={[
                styles.iconBtn,
                {
                  backgroundColor: palette.card,
                  borderColor: palette.borderStrong,
                  opacity: !defaultPrintTarget ? 0.45 : 1,
                },
              ]}
            >
              <AppIcon name="printer" size={15} color={palette.textPrimary} />
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={ar ? "الرئيسية" : "Home"}
              onPress={onGoHome}
              style={[
                styles.iconBtn,
                { backgroundColor: palette.card, borderColor: palette.borderStrong },
              ]}
            >
              <AppIcon name="home" size={16} color={palette.textPrimary} />
            </Pressable>
          </View>
        </View>

        {/* Quick Reader Actions Bar: Full Reply + Reply All + Fullscreen + Print / Save PDF */}
        {!readingDetail && readableMessages.length > 0 ? (
          <View
            style={[
              styles.readerActionBar,
              {
                flexDirection: rowDirection,
                backgroundColor: palette.surface,
                borderBottomColor: palette.border,
              },
            ]}
          >
            <Pressable
              accessibilityRole="button"
              onPress={() => openComposeModal("reply")}
              style={[
                styles.readerActionPill,
                {
                  flexDirection: rowDirection,
                  backgroundColor: palette.accentSoft,
                  borderColor: palette.accent,
                },
              ]}
            >
              <AppIcon name="reply" size={13} color={palette.accent} />
              <AppText
                variant="caption"
                locale={locale}
                resolvedTheme={resolvedTheme}
                style={{ color: palette.accent, fontWeight: "700" }}
              >
                {activeThread ? (ar ? "رد بمرفقات" : "Full reply") : ar ? "رد" : "Reply"}
              </AppText>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              onPress={() => openComposeModal("reply_all")}
              style={[
                styles.readerActionPill,
                {
                  flexDirection: rowDirection,
                  backgroundColor: palette.card,
                  borderColor: palette.borderStrong,
                },
              ]}
            >
              <AppIcon name="reply-all" size={13} color={palette.textPrimary} />
              <AppText
                variant="caption"
                tone="primary"
                locale={locale}
                resolvedTheme={resolvedTheme}
                style={{ fontWeight: "700" }}
              >
                {ar ? "رد على الكل" : "Reply All"}
              </AppText>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              onPress={() => setFullScreenOpen(true)}
              style={[
                styles.readerActionPill,
                {
                  flexDirection: rowDirection,
                  backgroundColor: palette.card,
                  borderColor: palette.borderStrong,
                },
              ]}
            >
              <AppIcon name="maximize-2" size={13} color={palette.accent} />
              <AppText
                variant="caption"
                tone="primary"
                locale={locale}
                resolvedTheme={resolvedTheme}
                style={{ fontWeight: "700" }}
              >
                {ar ? "ملء الشاشة" : "Full screen"}
              </AppText>
            </Pressable>

            {defaultPrintTarget ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => setPrintPreviewMessage(defaultPrintTarget)}
                style={[
                  styles.readerActionPill,
                  {
                    flexDirection: rowDirection,
                    backgroundColor: palette.card,
                    borderColor: palette.borderStrong,
                  },
                ]}
              >
                <AppIcon name="printer" size={13} color={palette.textPrimary} />
                <AppText
                  variant="caption"
                  tone="primary"
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                  style={{ fontWeight: "700" }}
                >
                  {ar ? "طباعة / PDF" : "Print / PDF"}
                </AppText>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {errorMsg ? (
          <View style={{ paddingHorizontal: LAYOUT.screenPadding, paddingTop: 8 }}>
            <StateBanner tone="danger" message={errorMsg} locale={locale} resolvedTheme={resolvedTheme} />
          </View>
        ) : null}
        {noticeMsg ? (
          <View style={{ paddingHorizontal: LAYOUT.screenPadding, paddingTop: 8 }}>
            <StateBanner tone="positive" message={noticeMsg} locale={locale} resolvedTheme={resolvedTheme} />
          </View>
        ) : null}

        {readingDetail ? (
          <View style={styles.stateWrap}>
            <LoadingSkeletonState resolvedTheme={resolvedTheme} variant="list" rows={4} />
          </View>
        ) : activeThread ? (
          <ScrollView ref={threadScrollRef} contentContainerStyle={styles.detailScroll}>
            {threadMessages.map((msg) => {
              const key = `${msg.folder}:${msg.uid}`
              const hasHtml = Boolean(msg.html?.trim())
              const { main, quoted } = stripQuotedEmailReply(msg.text)
              const showQuoted = expandedQuotes[key] === true
              const senderLabel = msg.outgoing
                ? ar
                  ? "أنت"
                  : "You"
                : msg.from[0]?.name || msg.from[0]?.address || activeThread.counterpart

              return (
                <View
                  key={key}
                  style={[
                    styles.mailCard,
                    {
                      backgroundColor: msg.outgoing
                        ? resolvedTheme === "dark"
                          ? "#2b1d18"
                          : "#fdf4f0"
                        : palette.card,
                      borderColor: msg.outgoing ? palette.accent : palette.border,
                    },
                  ]}
                >
                  <View style={[styles.mailCardHead, { flexDirection: rowDirection }]}>
                    <AppText
                      variant="bodyStrong"
                      tone="primary"
                      locale={locale}
                      resolvedTheme={resolvedTheme}
                      numberOfLines={1}
                      style={{ flex: 1, textAlign }}
                    >
                      {senderLabel}
                    </AppText>
                    <View style={[styles.rowMetaRight, { flexDirection: rowDirection }]}>
                      <AppText
                        variant="caption"
                        tone="tertiary"
                        locale="en"
                        resolvedTheme={resolvedTheme}
                        latinDigits
                      >
                        {formatMailboxDate(msg.date, locale)}
                      </AppText>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={ar ? "طباعة هذه الرسالة" : "Print this email"}
                        onPress={() => setPrintPreviewMessage(msg)}
                        style={[
                          styles.cardPrintBtn,
                          { backgroundColor: palette.surface, borderColor: palette.borderStrong },
                        ]}
                      >
                        <AppIcon name="printer" size={12} color={palette.textSecondary} />
                      </Pressable>
                    </View>
                  </View>

                  <IsolatedEmailBody
                    html={msg.html}
                    text={hasHtml ? msg.text : main || msg.text}
                    title={msg.subject || headerTitle}
                    emptyText={ar ? "لا يوجد نص للعرض." : "No displayable text."}
                    hideCompanySignature={shouldHideCompanySignature(msg.subject)}
                    mode="inline"
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                  />

                  {!hasHtml && quoted ? (
                    <Pressable
                      onPress={() =>
                        setExpandedQuotes((prev) => ({ ...prev, [key]: !prev[key] }))
                      }
                      style={[
                        styles.quoteToggleBtn,
                        { borderColor: palette.borderStrong, alignSelf: rtl ? "flex-end" : "flex-start" },
                      ]}
                    >
                      <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                        {showQuoted
                          ? ar
                            ? "إخفاء المقتبس"
                            : "Hide quoted"
                          : ar
                            ? "عرض الرسالة السابقة"
                            : "Show quoted"}
                      </AppText>
                    </Pressable>
                  ) : null}

                  {!hasHtml && showQuoted && quoted ? (
                    <View
                      style={[
                        styles.quotedEmailBox,
                        { backgroundColor: palette.surface, borderColor: palette.border },
                      ]}
                    >
                      <AppText
                        variant="caption"
                        tone="secondary"
                        locale={locale}
                        resolvedTheme={resolvedTheme}
                        align={textAlign}
                      >
                        {quoted}
                      </AppText>
                    </View>
                  ) : null}

                  {msg.attachments.length > 0 ? (
                    <View style={[styles.attChipsRow, { flexDirection: rowDirection }]}>
                      {msg.attachments.map((att) => (
                        <Pressable
                          key={att.index}
                          accessibilityRole="button"
                          onPress={() => handleOpenAttachment(msg, att.index)}
                          style={[
                            styles.attChip,
                            { backgroundColor: palette.surface, borderColor: palette.borderStrong },
                          ]}
                        >
                          <AppIcon name="paperclip" size={12} color={palette.accent} />
                          <AppText variant="caption" tone="primary" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                            {`${att.name} · ${Math.max(1, Math.ceil(att.size / 1024))} KB`}
                          </AppText>
                          <AppIcon name="download" size={11} color={palette.textSecondary} />
                        </Pressable>
                      ))}
                    </View>
                  ) : null}
                </View>
              )
            })}
          </ScrollView>
        ) : activeSingleMessage ? (
          <ScrollView contentContainerStyle={styles.detailScroll}>
            <View
              style={[
                styles.mailCard,
                { backgroundColor: palette.card, borderColor: palette.border },
              ]}
            >
              <AppText variant="title" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                {activeSingleMessage.subject || (ar ? "بدون عنوان" : "No subject")}
              </AppText>
              <View style={[styles.metaBlock, { borderBottomColor: palette.border }]}>
                <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                  {`${ar ? "من: " : "From: "}${activeSingleMessage.from
                    .map((a) => (a.name ? `${a.name} <${a.address}>` : a.address))
                    .join(", ")}`}
                </AppText>
                <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                  {`${ar ? "إلى: " : "To: "}${activeSingleMessage.to
                    .map((a) => a.address)
                    .join(", ")}`}
                </AppText>
                {activeSingleMessage.cc && activeSingleMessage.cc.length > 0 ? (
                  <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                    {`${ar ? "نسخة: " : "CC: "}${activeSingleMessage.cc.map((a) => a.address).join(", ")}`}
                  </AppText>
                ) : null}
                {activeSingleMessage.date ? (
                  <AppText variant="caption" tone="tertiary" locale="en" resolvedTheme={resolvedTheme} latinDigits align={textAlign}>
                    {formatMailboxDate(activeSingleMessage.date, locale)}
                  </AppText>
                ) : null}
              </View>

              <IsolatedEmailBody
                html={activeSingleMessage.html}
                text={activeSingleMessage.text}
                title={activeSingleMessage.subject || headerTitle}
                emptyText={ar ? "لا يوجد نص للعرض." : "No displayable text."}
                hideCompanySignature={shouldHideCompanySignature(activeSingleMessage.subject)}
                mode="inline"
                locale={locale}
                resolvedTheme={resolvedTheme}
              />

              {activeSingleMessage.attachments.length > 0 ? (
                <View style={[styles.attChipsRow, { flexDirection: rowDirection }]}>
                  {activeSingleMessage.attachments.map((att) => (
                    <Pressable
                      key={att.index}
                      accessibilityRole="button"
                      onPress={() => handleOpenAttachment(activeSingleMessage, att.index)}
                      style={[
                        styles.attChip,
                        { backgroundColor: palette.surface, borderColor: palette.borderStrong },
                      ]}
                    >
                      <AppIcon name="paperclip" size={12} color={palette.accent} />
                      <AppText variant="caption" tone="primary" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                        {`${att.name} · ${Math.max(1, Math.ceil(att.size / 1024))} KB`}
                      </AppText>
                      <AppIcon name="download" size={11} color={palette.textSecondary} />
                    </Pressable>
                  ))}
                </View>
              ) : null}
            </View>
          </ScrollView>
        ) : null}

        {/* MOB-053 + MOB-054: Inline Quick Reply Composer + Employee Personal Details + Light Signature Preview */}
        {activeThread ? (
          <View
            style={[
              styles.quickReplyWrap,
              { backgroundColor: palette.surface, borderTopColor: palette.border },
            ]}
          >
            <View style={[styles.quickReplyMetaRow, { flexDirection: rowDirection }]}>
              <AppText variant="caption" tone="secondary" locale="en" resolvedTheme={resolvedTheme} numberOfLines={1} style={{ flex: 1, textAlign }}>
                {`${ar ? "رد سريع إلى: " : "Quick reply to: "}${activeThread.counterpartEmail || activeThread.counterpart}`}
              </AppText>
              {quickReplyUncertainId ? (
                <AppText variant="caption" tone="warning" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                  {`Locked ID: ${quickReplyUncertainId.slice(0, 8)}`}
                </AppText>
              ) : null}
            </View>

            {/* Employee Personal Details (`بياناتي` / `تعديل`) + Signature Preview Toggle */}
            <View style={[styles.quickSigToolbar, { flexDirection: rowDirection }]}>
              <MailboxPersonalDetailsControls
                personal={status?.personal ?? null}
                employeeName={status?.employeeName ?? null}
                workEmail={status?.email ?? null}
                active={personalEnabled && quickReplySig}
                disabled={quickReplySending}
                initialEditorOpen={initialEditPersonalOpen && !composeDraft}
                locale={locale}
                resolvedTheme={resolvedTheme}
                onToggleActive={(nextOn) => {
                  setPersonalEnabled(nextOn)
                  if (nextOn) setQuickReplySig(true)
                }}
                onSavePersonal={handleSavePersonalDetails}
              />

              {quickReplySig ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setQuickSigPreviewOpen((v) => !v)}
                  style={[
                    styles.quickPreviewToggle,
                    { backgroundColor: palette.card, borderColor: palette.borderStrong },
                  ]}
                >
                  <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} style={{ fontSize: 11, fontWeight: "600" }}>
                    {quickSigPreviewOpen
                      ? ar
                        ? "إخفاء التوقيع"
                        : "Hide signature"
                      : ar
                        ? "معاينة التوقيع"
                        : "Preview signature"}
                  </AppText>
                </Pressable>
              ) : null}
            </View>

            {quickReplySig && quickSigPreviewOpen ? (
              <ScrollView style={styles.quickSigPreviewScroll} nestedScrollEnabled>
                <IsolatedEmailBody
                  html={quickPreviewSig.html}
                  text={quickPreviewSig.text}
                  title={ar ? "معاينة التوقيع الاحترافي" : "Professional signature preview"}
                  emptyText=""
                  mode="inline"
                  locale="en"
                  resolvedTheme="light"
                />
              </ScrollView>
            ) : null}

            <View style={[styles.quickReplyRow, { flexDirection: rowDirection }]}>
              <TextInput
                value={quickReplyText}
                editable={!quickReplySending}
                multiline
                onChangeText={(txt) => {
                  setQuickReplyText(txt)
                  if (quickReplyUncertainId) setQuickReplyUncertainId(null)
                }}
                placeholder={ar ? "اكتب ردك السريع هنا..." : "Write a quick reply..."}
                placeholderTextColor={palette.textTertiary}
                style={[
                  styles.quickReplyInput,
                  {
                    backgroundColor: palette.card,
                    borderColor: palette.borderStrong,
                    color: palette.textPrimary,
                    textAlign,
                  },
                ]}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={ar ? "تضمين التوقيع الإلكتروني" : "Toggle email signature"}
                onPress={() => setQuickReplySig((v) => !v)}
                style={[
                  styles.quickSigBtn,
                  {
                    backgroundColor: quickReplySig ? palette.accentSoft : palette.card,
                    borderColor: quickReplySig ? palette.accent : palette.borderStrong,
                  },
                ]}
              >
                <AppIcon
                  name="pencil"
                  size={15}
                  color={quickReplySig ? palette.accent : palette.textSecondary}
                />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={ar ? "إرسال الرد السريع" : "Send quick reply"}
                disabled={quickReplySending || !quickReplyText.trim()}
                onPress={() => void handleSendQuickReply()}
                style={[
                  styles.quickSendBtn,
                  {
                    backgroundColor: palette.accent,
                    opacity: quickReplySending || !quickReplyText.trim() ? 0.45 : 1,
                  },
                ]}
              >
                <AppIcon name="send" size={16} color="#ffffff" />
              </Pressable>
            </View>
          </View>
        ) : null}

        <FullScreenEmailModal
          visible={fullScreenOpen}
          subject={headerTitle}
          messages={readableMessages}
          getAttachmentUrl={resolveAttachmentUrl}
          onRequestPrint={(msg) => {
            setFullScreenOpen(false)
            setPrintPreviewMessage(msg)
          }}
          onClose={() => setFullScreenOpen(false)}
          locale={locale}
          resolvedTheme={resolvedTheme}
        />

        <EmailPrintPreviewModal
          visible={Boolean(printPreviewMessage)}
          message={printPreviewMessage}
          locale={locale}
          resolvedTheme={resolvedTheme}
          onClose={() => setPrintPreviewMessage(null)}
        />

        <MailboxComposeSheet
          visible={Boolean(composeDraft)}
          draft={composeDraft}
          ownEmail={status?.email ?? null}
          employeeName={status?.employeeName ?? null}
          personal={status?.personal ?? null}
          personalActive={personalEnabled}
          initialSigPreviewOpen={initialSigPreviewOpen}
          initialEditPersonalOpen={initialEditPersonalOpen && Boolean(composeDraft)}
          sending={composeSending}
          uncertainLocked={composeUncertain}
          errorMessage={composeError}
          locale={locale}
          resolvedTheme={resolvedTheme}
          onChangeDraft={(next) => {
            setComposeDraft(next)
            if (composeError) setComposeError(null)
          }}
          onTogglePersonal={(nextOn) => setPersonalEnabled(nextOn)}
          onSavePersonal={handleSavePersonalDetails}
          onSubmit={() => void handleSubmitComposeDraft()}
          onClose={() => {
            setComposeDraft(null)
            setComposeUncertain(false)
            setComposeError(null)
          }}
        />

        <MailboxSendProgressBar
          stage={sendProgressStage}
          deliveryReport={deliveryReport}
          locale={locale}
          resolvedTheme={resolvedTheme}
          onDismiss={() => {
            sendProgressControllerRef.current.dismiss()
            setSendProgressStage(null)
          }}
          onOpenDeliveryTracking={() => void handleOpenMailEnableTracking()}
        />

        <MailEnableDeliveryModal
          visible={deliveryModalOpen}
          report={deliveryReport}
          loading={deliveryLoading}
          locale={locale}
          resolvedTheme={resolvedTheme}
          onClose={() => setDeliveryModalOpen(false)}
          onRefresh={() => void handleOpenMailEnableTracking()}
          previewSim={Platform.OS === "web" ? deliveryPreviewSim : undefined}
          onSelectPreviewSim={
            Platform.OS === "web"
              ? (nextSim) => {
                  setDeliveryPreviewSim(nextSim)
                  setDeliveryReport(createPreviewMailEnableDeliveryReport(nextSim))
                }
              : undefined
          }
        />
      </View>
    )
  }

  // ── Main Mailbox Shell ──────────────────────────────────────────────────────
  return (
    <View style={[styles.root, { backgroundColor: palette.canvas }]}>
      {/* Top Bar: Back + Home + Title/Unread + Webmail + Settings + Locale/Theme */}
      <View
        style={[
          styles.header,
          { flexDirection: rowDirection, borderBottomColor: palette.border },
        ]}
      >
        <View style={[styles.navBtnsGroup, { flexDirection: rowDirection }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={ar ? "رجوع" : "Back"}
            onPress={onBack}
            style={[
              styles.iconBtn,
              { backgroundColor: palette.card, borderColor: palette.borderStrong },
            ]}
          >
            <AppIcon
              name={rtl ? "arrow-right" : "arrow-left"}
              size={17}
              color={palette.textPrimary}
            />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={ar ? "الرئيسية" : "Home"}
            onPress={onGoHome}
            style={[
              styles.iconBtn,
              { backgroundColor: palette.card, borderColor: palette.borderStrong },
            ]}
          >
            <AppIcon name="home" size={16} color={palette.textPrimary} />
          </Pressable>
        </View>

        <View style={{ flex: 1, minWidth: 0, alignItems: rtl ? "flex-end" : "flex-start" }}>
          <View style={[styles.titleRow, { flexDirection: rowDirection }]}>
            <AppText
              variant="bodyStrong"
              tone="primary"
              locale={locale}
              resolvedTheme={resolvedTheme}
              numberOfLines={1}
              style={{ fontSize: 16 }}
            >
              {ar ? "البريد الإلكتروني" : "Email"}
            </AppText>
            {showMailbox ? (
              <View style={[styles.unreadBadgePill, { backgroundColor: palette.accentSoft }]}>
                <AppText
                  variant="caption"
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                  latinDigits
                  style={{ color: palette.accent, fontWeight: "700", fontSize: 11 }}
                >
                  {ar ? `${status?.unread ?? 0} غير مقروءة` : `${status?.unread ?? 0} unread`}
                </AppText>
              </View>
            ) : null}
          </View>
          {status?.connected && status.email ? (
            <AppText
              variant="caption"
              tone="secondary"
              locale="en"
              resolvedTheme={resolvedTheme}
              numberOfLines={1}
            >
              {status.email}
            </AppText>
          ) : null}
        </View>

        <View style={[styles.navBtnsGroup, { flexDirection: rowDirection }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={ar ? "فتح الويب ميل" : "Open webmail"}
            onPress={handleOpenWebmail}
            style={[
              styles.iconBtn,
              { backgroundColor: palette.card, borderColor: palette.borderStrong },
            ]}
          >
            <AppIcon name="external-link" size={16} color={palette.accent} />
          </Pressable>
          {status?.connected ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={ar ? "إعدادات ربط البريد" : "Mailbox connection settings"}
              onPress={() => setSettingsOpen((prev) => !prev)}
              style={[
                styles.iconBtn,
                {
                  backgroundColor: settingsOpen ? palette.accentSoft : palette.card,
                  borderColor: settingsOpen ? palette.accent : palette.borderStrong,
                },
              ]}
            >
              <AppIcon
                name="sliders"
                size={16}
                color={settingsOpen ? palette.accent : palette.textPrimary}
              />
            </Pressable>
          ) : null}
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
              size={16}
              color={palette.textPrimary}
            />
          </Pressable>
        </View>
      </View>

      {/* Isolated Web Preview Scenario Switcher */}
      {Platform.OS === "web" ? (
        <View
          style={[
            styles.simBar,
            {
              flexDirection: rowDirection,
              backgroundColor: palette.surface,
              borderBottomColor: palette.border,
            },
          ]}
        >
          {PREVIEW_SIM_OPTIONS.map((opt) => {
            const active = previewSim === opt.id
            return (
              <Pressable
                key={opt.id}
                onPress={() => {
                  setPreviewSim(opt.id)
                  setSettingsOpen(false)
                  setErrorMsg(null)
                  setNoticeMsg(null)
                }}
                style={[
                  styles.simChip,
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
        </View>
      ) : null}

      {/* Unauthorized 403 */}
      {denied ? (
        <View style={styles.stateWrap}>
          <ErrorStateView
            title={ar ? "صندوق البريد للموظفين فقط" : "Staff Access Required"}
            description={getMailboxErrorMessage("STAFF_REQUIRED", locale)}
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
          {/* Alerts / Notices */}
          {errorMsg ? (
            <View style={{ paddingHorizontal: LAYOUT.screenPadding, paddingTop: 10 }}>
              <StateBanner tone="danger" message={errorMsg} locale={locale} resolvedTheme={resolvedTheme} />
            </View>
          ) : null}
          {noticeMsg ? (
            <View style={{ paddingHorizontal: LAYOUT.screenPadding, paddingTop: 10 }}>
              <StateBanner tone="positive" message={noticeMsg} locale={locale} resolvedTheme={resolvedTheme} />
            </View>
          ) : null}

          {/* Server Setup Required Banner */}
          {status?.needsServerSetup ? (
            <ScrollView contentContainerStyle={styles.connectScroll}>
              <View
                style={[
                  styles.connectCard,
                  { backgroundColor: palette.card, borderColor: palette.warning },
                ]}
              >
                <AppText variant="title" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                  {ar ? "خطوة إعداد مطلوبة على السيرفر" : "Server setup required"}
                </AppText>
                <AppText variant="body" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                  {ar
                    ? "ثبّت موصل NileLink Mail Agent على سيرفر البريد ثم اربط عنوانه الآمن بإعدادات الموقع. بعد اكتمال الربط، يمكن لكل موظف ربط بريده هنا."
                    : "Install NileLink Mail Agent on the mail server and configure its secure endpoint. Once connected, each employee can link their own work mailbox here."}
                </AppText>
                <Pressable
                  accessibilityRole="button"
                  onPress={handleOpenWebmail}
                  style={[styles.primaryBtn, { backgroundColor: palette.accent }]}
                >
                  <AppIcon name="external-link" size={16} color="#ffffff" />
                  <AppText variant="bodyStrong" locale={locale} resolvedTheme="dark" style={{ color: "#ffffff" }}>
                    {ar ? "فتح الويب ميل مؤقتًا" : "Open Webmail"}
                  </AppText>
                </Pressable>
              </View>
            </ScrollView>
          ) : !status ? (
            <View style={styles.stateWrap}>
              <LoadingSkeletonState resolvedTheme={resolvedTheme} variant="list" rows={4} />
            </View>
          ) : !status.connected || settingsOpen ? (
            /* Connect / Disconnect Employee Work Mailbox Form */
            <ScrollView contentContainerStyle={styles.connectScroll}>
              <View
                style={[
                  styles.connectCard,
                  { backgroundColor: palette.card, borderColor: palette.border },
                ]}
              >
                <View style={[styles.connectHeaderRow, { flexDirection: rowDirection }]}>
                  <View style={[styles.mailCircle, { backgroundColor: palette.accentSoft }]}>
                    <AppIcon name="mail" size={20} color={palette.accent} />
                  </View>
                  <View style={{ flex: 1, alignItems: rtl ? "flex-end" : "flex-start" }}>
                    <AppText variant="title" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                      {ar ? "ربط بريد العمل" : "Connect your work mailbox"}
                    </AppText>
                    <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                      {ar
                        ? "اكتب اسم المستخدم فقط (مثل operations) وكلمة المرور. تُحفظ مشفّرة على الخادم فقط."
                        : "Enter your work username (e.g. operations) and password. Stored encrypted server-side only."}
                    </AppText>
                  </View>
                </View>

                <View style={{ gap: 6 }}>
                  <AppText variant="caption" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign} style={{ fontWeight: "700" }}>
                    {ar ? "اسم مستخدم البريد" : "Mailbox username"}
                  </AppText>
                  <View
                    style={[
                      styles.domainInputRow,
                      {
                        backgroundColor: palette.surface,
                        borderColor: palette.borderStrong,
                      },
                    ]}
                  >
                    <TextInput
                      value={connectEmailInput}
                      onChangeText={setConnectEmailInput}
                      autoCapitalize="none"
                      autoCorrect={false}
                      placeholder="operations"
                      placeholderTextColor={palette.textTertiary}
                      editable={!connecting}
                      style={[styles.domainInput, { color: palette.textPrimary }]}
                    />
                    <AppText variant="caption" tone="tertiary" locale="en" resolvedTheme={resolvedTheme}>
                      {`@${MAILBOX_COMPANY_DOMAIN}`}
                    </AppText>
                  </View>
                </View>

                <View style={{ gap: 6 }}>
                  <AppText variant="caption" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign} style={{ fontWeight: "700" }}>
                    {ar ? "كلمة مرور البريد" : "Mailbox password"}
                  </AppText>
                  <TextInput
                    value={connectPasswordInput}
                    onChangeText={setConnectPasswordInput}
                    secureTextEntry
                    placeholder="••••••••"
                    placeholderTextColor={palette.textTertiary}
                    editable={!connecting}
                    style={[
                      styles.textField,
                      {
                        backgroundColor: palette.surface,
                        borderColor: palette.borderStrong,
                        color: palette.textPrimary,
                      },
                    ]}
                  />
                </View>

                <Pressable
                  accessibilityRole="button"
                  disabled={connecting || !status.available}
                  onPress={() => void handleConnectMailbox()}
                  style={[
                    styles.primaryBtn,
                    {
                      backgroundColor: palette.accent,
                      opacity: connecting ? 0.6 : 1,
                    },
                  ]}
                >
                  <AppIcon name="shield-check" size={16} color="#ffffff" />
                  <AppText variant="bodyStrong" locale={locale} resolvedTheme="dark" style={{ color: "#ffffff" }}>
                    {connecting
                      ? ar
                        ? "جارٍ التحقق..."
                        : "Checking..."
                      : ar
                        ? "اختبار الاتصال وربط البريد"
                        : "Test and connect"}
                  </AppText>
                </Pressable>

                {status.connected ? (
                  <View style={[styles.disconnectRow, { flexDirection: rowDirection }]}>
                    <Pressable
                      accessibilityRole="button"
                      disabled={connecting}
                      onPress={() => void handleDisconnectMailbox()}
                      style={[
                        styles.secondaryBtn,
                        { flex: 1, borderColor: palette.danger, backgroundColor: palette.dangerSoft },
                      ]}
                    >
                      <AppIcon name="unplug" size={15} color={palette.danger} />
                      <AppText variant="caption" tone="danger" locale={locale} resolvedTheme={resolvedTheme} style={{ fontWeight: "700" }}>
                        {ar ? "فصل البريد من حسابي" : "Disconnect my mailbox"}
                      </AppText>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => setSettingsOpen(false)}
                      style={[
                        styles.secondaryBtn,
                        { borderColor: palette.borderStrong, backgroundColor: palette.surface },
                      ]}
                    >
                      <AppText variant="caption" tone="primary" locale={locale} resolvedTheme={resolvedTheme} style={{ fontWeight: "700" }}>
                        {ar ? "رجوع للصندوق" : "Back to Inbox"}
                      </AppText>
                    </Pressable>
                  </View>
                ) : null}
              </View>
            </ScrollView>
          ) : (
            /* Connected Mailbox Workspace */
            <>
              {/* Mail Tools Bar: Threads/Single Toggle + Refresh + Compose */}
              <View
                style={[
                  styles.toolsRow,
                  {
                    flexDirection: rowDirection,
                    backgroundColor: palette.surface,
                    borderBottomColor: palette.border,
                  },
                ]}
              >
                <View
                  style={[
                    styles.modeSwitch,
                    {
                      flexDirection: rowDirection,
                      backgroundColor: palette.card,
                      borderColor: palette.borderStrong,
                    },
                  ]}
                >
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected: viewMode === "chat" }}
                    onPress={() => setViewMode("chat")}
                    style={[
                      styles.modeBtn,
                      {
                        backgroundColor: viewMode === "chat" ? palette.accent : "transparent",
                      },
                    ]}
                  >
                    <AppIcon
                      name="message-square"
                      size={13}
                      color={viewMode === "chat" ? "#ffffff" : palette.textSecondary}
                    />
                    <AppText
                      variant="caption"
                      locale={locale}
                      resolvedTheme={resolvedTheme}
                      style={{
                        color: viewMode === "chat" ? "#ffffff" : palette.textSecondary,
                        fontWeight: "700",
                        fontSize: 12,
                      }}
                    >
                      {ar ? "محادثات" : "Threads"}
                    </AppText>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected: viewMode === "single" }}
                    onPress={() => setViewMode("single")}
                    style={[
                      styles.modeBtn,
                      {
                        backgroundColor: viewMode === "single" ? palette.accent : "transparent",
                      },
                    ]}
                  >
                    <AppIcon
                      name="list"
                      size={13}
                      color={viewMode === "single" ? "#ffffff" : palette.textSecondary}
                    />
                    <AppText
                      variant="caption"
                      locale={locale}
                      resolvedTheme={resolvedTheme}
                      style={{
                        color: viewMode === "single" ? "#ffffff" : palette.textSecondary,
                        fontWeight: "700",
                        fontSize: 12,
                      }}
                    >
                      {ar ? "فردي" : "Single"}
                    </AppText>
                  </Pressable>
                </View>

                <View style={[styles.toolActionsRight, { flexDirection: rowDirection }]}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={ar ? "تحديث" : "Refresh"}
                    disabled={loadingList || refreshingList}
                    onPress={() => void loadFolderListing(folder, page, { isRefresh: true })}
                    style={[
                      styles.smallToolBtn,
                      { backgroundColor: palette.card, borderColor: palette.borderStrong },
                    ]}
                  >
                    <AppIcon name="refresh-cw" size={14} color={palette.textPrimary} />
                  </Pressable>

                  <Pressable
                    accessibilityRole="button"
                    onPress={() => openComposeModal("new")}
                    style={[
                      styles.composeBtn,
                      { flexDirection: rowDirection, backgroundColor: palette.accent },
                    ]}
                  >
                    <AppIcon name="plus" size={14} color="#ffffff" />
                    <AppText
                      variant="caption"
                      locale={locale}
                      resolvedTheme="dark"
                      style={{ color: "#ffffff", fontWeight: "700" }}
                    >
                      {ar ? "رسالة جديدة" : "Compose"}
                    </AppText>
                  </Pressable>
                </View>
              </View>

              {/* Deduplicated Folders Strip + Grouped Deleted/Trash Source Switcher */}
              <View
                style={[
                  styles.foldersSection,
                  { backgroundColor: palette.surface, borderBottomColor: palette.border },
                ]}
              >
                <View
                  style={[styles.foldersContent, { flexDirection: rowDirection }]}
                >
                  {folderPlan.visibleFolders.map((f) => {
                    const pres = getMailboxFolderPresentation(f, locale)
                    const selected =
                      f.path === folder ||
                      Boolean(viewingGroupedDeleted && f.path === folderPlan.groupedDeleted?.primary.path)
                    return (
                      <Pressable
                        key={f.path}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        onPress={() => handleSelectFolder(f.path)}
                        style={[
                          styles.folderChip,
                          {
                            flexDirection: rowDirection,
                            backgroundColor: selected ? palette.accent : palette.card,
                            borderColor: selected ? palette.accent : palette.borderStrong,
                          },
                        ]}
                      >
                        <AppIcon
                          name={pres.icon}
                          size={14}
                          color={selected ? "#ffffff" : palette.textSecondary}
                        />
                        <AppText
                          variant="caption"
                          locale={locale}
                          resolvedTheme={resolvedTheme}
                          style={{
                            color: selected ? "#ffffff" : palette.textPrimary,
                            fontWeight: selected ? "700" : "600",
                          }}
                        >
                          {pres.label}
                        </AppText>
                      </Pressable>
                    )
                  })}
                </View>

                {/* MOB-051 AC: Source switcher under grouped Trash icon (Deleted Items vs Trash) — read-only, zero move/delete */}
                {viewingGroupedDeleted && folderPlan.groupedDeleted ? (
                  <View
                    style={[
                      styles.trashSourceRow,
                      { flexDirection: rowDirection, borderTopColor: palette.border },
                    ]}
                  >
                    {[
                      {
                        folder: folderPlan.groupedDeleted.primary,
                        label: ar ? "الرئيسي (Deleted Items)" : "Primary (Deleted Items)",
                      },
                      {
                        folder: folderPlan.groupedDeleted.secondary,
                        label: ar ? "المحذوفات الأخرى (Trash)" : "Other deleted (Trash)",
                      },
                    ].map((src) => {
                      const active = folder === src.folder.path
                      return (
                        <Pressable
                          key={src.folder.path}
                          accessibilityRole="button"
                          accessibilityState={{ selected: active }}
                          onPress={() => {
                            if (folder !== src.folder.path) handleSelectFolder(src.folder.path)
                          }}
                          style={[
                            styles.trashSourceChip,
                            {
                              backgroundColor: active ? palette.accentSoft : palette.card,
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
                              color: active ? palette.accent : palette.textSecondary,
                              fontWeight: active ? "700" : "500",
                            }}
                          >
                            {src.label}
                          </AppText>
                        </Pressable>
                      )
                    })}
                  </View>
                ) : null}
              </View>

              {/* Message / Thread Listing */}
              {loadingList && !listing ? (
                <View style={styles.stateWrap}>
                  <LoadingSkeletonState resolvedTheme={resolvedTheme} variant="list" rows={5} />
                </View>
              ) : (viewMode === "chat" ? threads.length === 0 : singleMessages.length === 0) ? (
                <View style={styles.stateWrap}>
                  <EmptyStateView
                    title={
                      viewMode === "chat"
                        ? ar
                          ? "لا توجد محادثات في هذا المجلد"
                          : "No Conversations in Folder"
                        : ar
                          ? "لا توجد رسائل في هذا المجلد"
                          : "This Folder Is Empty"
                    }
                    description={
                      ar
                        ? "جرّب التبديل إلى مجلد آخر أو تحديث القائمة."
                        : "Switch folders or tap Refresh to check for new email."
                    }
                    actionLabel={ar ? "تحديث" : "Refresh"}
                    onActionPress={() => void loadFolderListing(folder, page, { isRefresh: true })}
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                  />
                </View>
              ) : (
                <ScrollView
                  contentContainerStyle={styles.listContent}
                  showsVerticalScrollIndicator={false}
                  refreshControl={
                    <RefreshControl
                      refreshing={refreshingList}
                      onRefresh={() => void loadFolderListing(folder, page, { isRefresh: true })}
                      tintColor={palette.accent}
                    />
                  }
                >
                  {viewMode === "chat"
                    ? threads.map((thread) => {
                        const unseen = thread.unreadCount > 0
                        return (
                          <Pressable
                            key={thread.key}
                            accessibilityRole="button"
                            onPress={() => void handleOpenThread(thread)}
                            style={[
                              styles.rowCard,
                              {
                                backgroundColor: palette.card,
                                borderColor: unseen ? palette.accent : palette.border,
                                borderWidth: unseen ? 1.25 : 1,
                              },
                            ]}
                          >
                            <View style={[styles.rowTopLine, { flexDirection: rowDirection }]}>
                              <View style={[styles.senderWrap, { flexDirection: rowDirection }]}>
                                {unseen ? (
                                  <View style={[styles.unreadDot, { backgroundColor: palette.accent }]} />
                                ) : null}
                                <AppText
                                  variant="bodyStrong"
                                  tone="primary"
                                  locale={locale}
                                  resolvedTheme={resolvedTheme}
                                  numberOfLines={1}
                                  style={{ flex: 1, textAlign }}
                                >
                                  {thread.counterpart}
                                </AppText>
                              </View>
                              <View style={[styles.rowMetaRight, { flexDirection: rowDirection }]}>
                                {thread.messages.length > 1 ? (
                                  <View
                                    style={[
                                      styles.countBadge,
                                      { backgroundColor: palette.surface, borderColor: palette.borderStrong },
                                    ]}
                                  >
                                    <AppText
                                      variant="caption"
                                      tone="secondary"
                                      locale="en"
                                      resolvedTheme={resolvedTheme}
                                      latinDigits
                                      style={{ fontSize: 11, fontWeight: "700" }}
                                    >
                                      {String(thread.messages.length)}
                                    </AppText>
                                  </View>
                                ) : null}
                                <AppText
                                  variant="caption"
                                  tone="tertiary"
                                  locale="en"
                                  resolvedTheme={resolvedTheme}
                                  latinDigits
                                >
                                  {formatMailboxDate(thread.latestDate, locale)}
                                </AppText>
                              </View>
                            </View>
                            <AppText
                              variant="body"
                              tone={unseen ? "primary" : "secondary"}
                              locale={locale}
                              resolvedTheme={resolvedTheme}
                              numberOfLines={2}
                              align={textAlign}
                              style={{ fontWeight: unseen ? "600" : "400" }}
                            >
                              {thread.subject || (ar ? "بدون عنوان" : "No subject")}
                            </AppText>
                          </Pressable>
                        )
                      })
                    : singleMessages.map((item) => {
                        const unseen = !item.seen
                        const sender =
                          item.from[0]?.name ||
                          item.from[0]?.address ||
                          (ar ? "مرسل غير معروف" : "Unknown sender")
                        return (
                          <Pressable
                            key={`${item.folder}:${item.uid}`}
                            accessibilityRole="button"
                            onPress={() => void handleOpenSingleMessage(item)}
                            style={[
                              styles.rowCard,
                              {
                                backgroundColor: palette.card,
                                borderColor: unseen ? palette.accent : palette.border,
                                borderWidth: unseen ? 1.25 : 1,
                              },
                            ]}
                          >
                            <View style={[styles.rowTopLine, { flexDirection: rowDirection }]}>
                              <View style={[styles.senderWrap, { flexDirection: rowDirection }]}>
                                {unseen ? (
                                  <View style={[styles.unreadDot, { backgroundColor: palette.accent }]} />
                                ) : null}
                                <AppText
                                  variant="bodyStrong"
                                  tone="primary"
                                  locale={locale}
                                  resolvedTheme={resolvedTheme}
                                  numberOfLines={1}
                                  style={{ flex: 1, textAlign }}
                                >
                                  {sender}
                                </AppText>
                              </View>
                              <AppText
                                variant="caption"
                                tone="tertiary"
                                locale="en"
                                resolvedTheme={resolvedTheme}
                                latinDigits
                              >
                                {formatMailboxDate(item.date, locale)}
                              </AppText>
                            </View>
                            <AppText
                              variant="body"
                              tone={unseen ? "primary" : "secondary"}
                              locale={locale}
                              resolvedTheme={resolvedTheme}
                              numberOfLines={2}
                              align={textAlign}
                              style={{ fontWeight: unseen ? "600" : "400" }}
                            >
                              {item.subject || (ar ? "بدون عنوان" : "No subject")}
                            </AppText>
                            {item.folder !== folder ? (
                              <View style={{ alignItems: rtl ? "flex-end" : "flex-start" }}>
                                <StatusBadge
                                  label={item.folder}
                                  tone="neutral"
                                  locale="en"
                                  resolvedTheme={resolvedTheme}
                                />
                              </View>
                            ) : null}
                          </Pressable>
                        )
                      })}

                  {/* Pagination Footer */}
                  <View style={[styles.pagerRow, { flexDirection: rowDirection }]}>
                    <Pressable
                      disabled={page === 0 || loadingList}
                      onPress={() => setPage((p) => Math.max(0, p - 1))}
                      style={[
                        styles.pagerBtn,
                        {
                          backgroundColor: palette.card,
                          borderColor: palette.borderStrong,
                          opacity: page === 0 ? 0.45 : 1,
                        },
                      ]}
                    >
                      <AppText variant="caption" tone="primary" locale={locale} resolvedTheme={resolvedTheme} style={{ fontWeight: "700" }}>
                        {ar ? "الأحدث" : "Newer"}
                      </AppText>
                    </Pressable>
                    <Pressable
                      disabled={!listing?.hasMore || loadingList}
                      onPress={() => setPage((p) => p + 1)}
                      style={[
                        styles.pagerBtn,
                        {
                          backgroundColor: palette.card,
                          borderColor: palette.borderStrong,
                          opacity: !listing?.hasMore ? 0.45 : 1,
                        },
                      ]}
                    >
                      <AppText variant="caption" tone="primary" locale={locale} resolvedTheme={resolvedTheme} style={{ fontWeight: "700" }}>
                        {ar ? "الأقدم" : "Older"}
                      </AppText>
                    </Pressable>
                  </View>
                </ScrollView>
              )}
            </>
          )}
        </>
      )}

      {/* MOB-053 + MOB-054: Full Compose / Reply / Reply All Modal */}
      <MailboxComposeSheet
        visible={Boolean(composeDraft)}
        draft={composeDraft}
        ownEmail={status?.email ?? null}
        employeeName={status?.employeeName ?? null}
        personal={status?.personal ?? null}
        personalActive={personalEnabled}
        initialSigPreviewOpen={initialSigPreviewOpen}
        initialEditPersonalOpen={initialEditPersonalOpen && Boolean(composeDraft)}
        sending={composeSending}
        uncertainLocked={composeUncertain}
        errorMessage={composeError}
        locale={locale}
        resolvedTheme={resolvedTheme}
        onChangeDraft={(next) => {
          setComposeDraft(next)
          if (composeError) setComposeError(null)
        }}
        onTogglePersonal={(nextOn) => setPersonalEnabled(nextOn)}
        onSavePersonal={handleSavePersonalDetails}
        onSubmit={() => void handleSubmitComposeDraft()}
        onClose={() => {
          setComposeDraft(null)
          setComposeUncertain(false)
          setComposeError(null)
        }}
      />

      <TeamBottomNav
        activeTab="staff_more"
        capabilities={capabilities}
        locale={locale}
        resolvedTheme={resolvedTheme}
        whatsAppUnreadBadge={whatsAppUnreadCount}
        onSelectTab={onSelectBottomTab}
      />

      <MailboxSendProgressBar
        stage={sendProgressStage}
        deliveryReport={deliveryReport}
        locale={locale}
        resolvedTheme={resolvedTheme}
        onDismiss={() => {
          sendProgressControllerRef.current.dismiss()
          setSendProgressStage(null)
        }}
        onOpenDeliveryTracking={() => void handleOpenMailEnableTracking()}
      />

      <MailEnableDeliveryModal
        visible={deliveryModalOpen}
        report={deliveryReport}
        loading={deliveryLoading}
        locale={locale}
        resolvedTheme={resolvedTheme}
        onClose={() => setDeliveryModalOpen(false)}
        onRefresh={() => void handleOpenMailEnableTracking()}
        previewSim={Platform.OS === "web" ? deliveryPreviewSim : undefined}
        onSelectPreviewSim={
          Platform.OS === "web"
            ? (nextSim) => {
                setDeliveryPreviewSim(nextSim)
                setDeliveryReport(createPreviewMailEnableDeliveryReport(nextSim))
              }
            : undefined
        }
      />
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
    gap: 8,
  },
  navBtnsGroup: { alignItems: "center", gap: 6 },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  titleRow: { alignItems: "center", gap: 6, flexWrap: "wrap" },
  unreadBadgePill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADIUS.pill,
  },
  simBar: {
    flexWrap: "wrap",
    alignItems: "center",
    paddingHorizontal: LAYOUT.screenPadding,
    paddingVertical: 8,
    gap: 6,
    borderBottomWidth: 1,
  },
  simChip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  toolsRow: {
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: LAYOUT.screenPadding,
    paddingVertical: 8,
    borderBottomWidth: 1,
    gap: 8,
  },
  modeSwitch: {
    borderRadius: 10,
    borderWidth: 1,
    padding: 2,
    gap: 2,
  },
  modeBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  toolActionsRight: { alignItems: "center", gap: 6 },
  smallToolBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  composeBtn: {
    height: 34,
    paddingHorizontal: 12,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
  },
  foldersSection: {
    borderBottomWidth: 1,
  },
  foldersContent: {
    flexWrap: "wrap",
    alignItems: "center",
    paddingHorizontal: LAYOUT.screenPadding,
    paddingVertical: 8,
    gap: 6,
  },
  folderChip: {
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  trashSourceRow: {
    alignItems: "center",
    gap: 8,
    paddingHorizontal: LAYOUT.screenPadding,
    paddingVertical: 8,
    borderTopWidth: 1,
    flexWrap: "wrap",
  },
  trashSourceChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  stateWrap: {
    flex: 1,
    padding: LAYOUT.screenPadding,
    justifyContent: "center",
  },
  connectScroll: {
    padding: LAYOUT.screenPadding,
    paddingBottom: 32,
  },
  connectCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
    gap: 14,
  },
  connectHeaderRow: { alignItems: "center", gap: 10 },
  mailCircle: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  domainInputRow: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    height: 44,
    gap: 6,
  },
  domainInput: {
    flex: 1,
    fontSize: 14,
    height: 42,
  },
  textField: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    height: 44,
    fontSize: 14,
  },
  primaryBtn: {
    height: 44,
    borderRadius: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  disconnectRow: { alignItems: "center", gap: 8 },
  secondaryBtn: {
    height: 40,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  listContent: {
    padding: LAYOUT.screenPadding,
    gap: 10,
    paddingBottom: 24,
  },
  rowCard: {
    borderRadius: 14,
    padding: 13,
    gap: 6,
  },
  rowTopLine: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  senderWrap: {
    flex: 1,
    alignItems: "center",
    gap: 6,
    minWidth: 0,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  rowMetaRight: {
    alignItems: "center",
    gap: 6,
  },
  countBadge: {
    minWidth: 22,
    height: 20,
    paddingHorizontal: 6,
    borderRadius: 6,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  pagerRow: {
    justifyContent: "space-between",
    gap: 10,
    paddingTop: 4,
  },
  pagerBtn: {
    flex: 1,
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  detailScroll: {
    padding: LAYOUT.screenPadding,
    gap: 12,
    paddingBottom: 24,
  },
  mailCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    gap: 10,
  },
  mailCardHead: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  metaBlock: {
    paddingBottom: 10,
    borderBottomWidth: 1,
    gap: 4,
  },
  quoteToggleBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  quotedEmailBox: {
    borderRadius: 10,
    borderWidth: 1,
    padding: 10,
  },
  attChipsRow: {
    flexWrap: "wrap",
    gap: 6,
    paddingTop: 4,
  },
  attChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
  },
  detailFooter: {
    padding: 12,
    borderTopWidth: 1,
  },
  readerActionBar: {
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
    paddingHorizontal: LAYOUT.screenPadding,
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  readerActionPill: {
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
  },
  cardPrintBtn: {
    width: 26,
    height: 26,
    borderRadius: 7,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  quickReplyWrap: {
    paddingHorizontal: LAYOUT.screenPadding,
    paddingVertical: 10,
    borderTopWidth: 1,
    gap: 6,
  },
  quickReplyMetaRow: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  quickSigToolbar: {
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
  },
  quickPreviewToggle: {
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
  },
  quickSigPreviewScroll: {
    maxHeight: 240,
  },
  quickReplyRow: {
    alignItems: "flex-end",
    gap: 8,
  },
  quickReplyInput: {
    flex: 1,
    minHeight: 42,
    maxHeight: 110,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
  },
  quickSigBtn: {
    width: 40,
    height: 40,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  quickSendBtn: {
    width: 42,
    height: 40,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
  },
})
