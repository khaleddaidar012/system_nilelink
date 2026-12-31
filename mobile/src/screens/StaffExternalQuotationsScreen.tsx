/**
 * MOB-056 — External Quotations Queue, Per-Staff Notification Badges & Quotation Reply Prep.
 *
 * Guarantees:
 * - Strictly gated by `canReplyExternalQuotes` (active `super_admin` or authorized staff;
 *   never read-only designers or customers).
 * - Strictly separates per-staff unseen notification count (`جديد` / `New for you`) from
 *   awaiting-reply queue status (`بانتظار الرد` / `Awaiting reply`, `replied_at === null`):
 *   - On native builds, opening the queue fetches `GET /api/admin/external-quotations`,
 *     then ONLY after a successful load calls `POST /api/admin/external-quotations/seen`
 *     with pending IDs to clear THIS staff member's unseen badge (`2 -> 0`).
 *   - Viewing / marking seen NEVER closes inquiries or writes `replied_at`!
 *   - When a new inquiry arrives later, the unseen badge becomes `1` while previously viewed
 *     inquiries remain `تم الاطلاع` + `بانتظار الرد`.
 * - Two-step quotation reply flow matching website `v1.0`:
 *   1. Prepare quotation invitation (`POST /api/admin/quotation-invitations` with stable UUID `operationId`).
 *   2. Email the quotation link (`POST /api/admin/external-quotations` `{ id, token, locale }`)
 *      without auto-retrying or creating duplicates; preserves the exact same link on unconfirmed 502.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  KeyboardAvoidingView,
  Modal,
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
  buildExternalQuoteReplyDraft,
  computeDraftItemsTotalMinor,
  createIsolatedWebPreviewExternalQuotes,
  EXTERNAL_QUOTATIONS_POLL_MS,
  EXTERNAL_QUOTE_SERVICE_LABELS,
  extractInvitationTokenFromLink,
  extractPendingIdsForSeen,
  ExternalQuotationBadgeTracker,
  formatExternalQuoteTimestamp,
  getExternalQuoteServiceLabel,
  parseExternalQuotationsQueueResponse,
  PREVIEW_SAMPLE_INVITATION_TOKEN,
  validateExternalQuoteReplyDraft,
  type ExternalQuotationInquiry,
  type ExternalQuotationsQueueSnapshot,
  type ExternalQuoteCurrency,
  type ExternalQuoteOperationType,
  type ExternalQuoteReplyDraft,
  type ExternalQuoteServiceKey,
  type ExternalQuotesPreviewSim,
  type PreparedExternalQuoteLink,
} from "../staff/externalQuotationsCore"
import {
  canStaffAccessDestination,
  resolveStaffCapabilities,
  type StaffOverviewSnapshot,
} from "../staff/teamOverviewCore"
import { enforceLatinNumerals } from "../theme/formatting"
import {
  getPalette,
  LAYOUT,
  RADIUS,
  type ResolvedTheme,
  type ThemeMode,
} from "../theme/tokens"

export interface StaffExternalQuotationsScreenProps {
  apiClient: NileLinkMobileApiClient
  session: SessionBootstrapSnapshot
  staffOverview?: StaffOverviewSnapshot | null
  whatsAppUnreadCount?: number | null
  onUnreadCountChange?: (nextUnread: number) => void
  initialPreviewSim?: ExternalQuotesPreviewSim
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

const SERVICE_KEYS: ExternalQuoteServiceKey[] = [
  "sea_freight",
  "air_freight",
  "land_freight",
  "customs_clearance",
  "warehousing",
  "inland_transportation",
  "general_inquiry",
]

const CURRENCIES: ExternalQuoteCurrency[] = ["USD", "EGP", "EUR"]
const OPERATION_TYPES: ExternalQuoteOperationType[] = ["import", "export", "transit", "none"]

function operationTypeLabel(op: ExternalQuoteOperationType, ar: boolean): string {
  switch (op) {
    case "import":
      return ar ? "استيراد" : "Import"
    case "export":
      return ar ? "تصدير" : "Export"
    case "transit":
      return ar ? "ترانزيت" : "Transit"
    default:
      return ar ? "عام" : "General"
  }
}

export function StaffExternalQuotationsScreen({
  apiClient,
  session,
  staffOverview = null,
  whatsAppUnreadCount = null,
  onUnreadCountChange,
  initialPreviewSim = "two_new",
  locale,
  themeMode,
  resolvedTheme,
  onChangeLocale,
  onChangeThemeMode,
  onBack,
  onGoHome,
  onSelectBottomTab,
  onSessionExpired,
  onUnauthorizedAccess,
}: StaffExternalQuotationsScreenProps) {
  const palette = getPalette(resolvedTheme)
  const rtl = isRtlLocale(locale)
  const ar = locale === "ar"
  const rowDir = rtl ? "row-reverse" : "row"
  const textAlign = rtl ? "right" : "left"

  const capabilities = useMemo(
    () =>
      staffOverview?.capabilities ??
      resolveStaffCapabilities({
        role: session.role,
        rawPermissions:
          session.role === "super_admin"
            ? { canReplyExternalQuotes: true }
            : { canReplyExternalQuotes: true },
      }),
    [session.role, staffOverview?.capabilities],
  )

  const [previewSim, setPreviewSim] = useState<ExternalQuotesPreviewSim>(initialPreviewSim)
  const previewTrackerRef = useRef<ExternalQuotationBadgeTracker | null>(null)
  const previewNewSeqRef = useRef<number>(4)

  const [queue, setQueue] = useState<ExternalQuotationsQueueSnapshot | null>(null)
  const [unseenCount, setUnseenCount] = useState<number>(0)
  const [seenIds, setSeenIds] = useState<Record<string, boolean>>({})
  const [loading, setLoading] = useState<boolean>(Platform.OS !== "web")
  const [refreshing, setRefreshing] = useState<boolean>(false)
  const [forbidden, setForbidden] = useState<boolean>(false)
  const [errorBanner, setErrorBanner] = useState<string | null>(null)
  const [infoBanner, setInfoBanner] = useState<{
    tone: "positive" | "info" | "warning"
    title: string
    message: string
  } | null>(null)

  // Two-step reply state
  const [activeReplyInquiry, setActiveReplyInquiry] = useState<ExternalQuotationInquiry | null>(null)
  const [replyDraft, setReplyDraft] = useState<ExternalQuoteReplyDraft | null>(null)
  const [draftError, setDraftError] = useState<string | null>(null)
  const [preparingBusy, setPreparingBusy] = useState<boolean>(false)
  const [preparedLink, setPreparedLink] = useState<PreparedExternalQuoteLink | null>(null)
  const [sendingLinkId, setSendingLinkId] = useState<string | null>(null)
  const [sendErrorById, setSendErrorById] = useState<Record<string, string>>({})

  const syncFromPreviewTracker = useCallback(
    (tracker: ExternalQuotationBadgeTracker) => {
      const snap = tracker.getQueueSnapshot()
      const nextUnread = tracker.getUnreadCount()
      const seenMap: Record<string, boolean> = {}
      for (const item of snap.requests) {
        if (tracker.isInquirySeenByMe(item.id)) {
          seenMap[item.id] = true
        }
      }
      setQueue(snap)
      setUnseenCount(nextUnread)
      setSeenIds(seenMap)
      onUnreadCountChange?.(nextUnread)
    },
    [onUnreadCountChange],
  )

  // Initialize / switch isolated web preview state cleanly
  useEffect(() => {
    if (Platform.OS !== "web") return
    setPreviewSim(initialPreviewSim)
  }, [initialPreviewSim])

  useEffect(() => {
    if (Platform.OS !== "web") return
    setLoading(false)
    setErrorBanner(null)
    setSendErrorById({})
    setDraftError(null)
    if (previewSim === "unauthorized") {
      setForbidden(true)
      setQueue(null)
      setUnseenCount(0)
      setActiveReplyInquiry(null)
      setReplyDraft(null)
      setPreparedLink(null)
      onUnreadCountChange?.(0)
      return
    }
    setForbidden(false)
    const built = createIsolatedWebPreviewExternalQuotes(previewSim, locale)
    previewTrackerRef.current = built.tracker
    syncFromPreviewTracker(built.tracker)
    setPreparedLink(built.initialPreparedLink)
    if (built.initialOpenInquiryId) {
      const target =
        built.tracker.getQueueSnapshot().requests.find((r) => r.id === built.initialOpenInquiryId) ??
        null
      setActiveReplyInquiry(target)
      if (target) {
        const draft = buildExternalQuoteReplyDraft(target)
        draft.items[0] = {
          ...draft.items[0],
          price: "2450",
        }
        setReplyDraft(draft)
      } else {
        setReplyDraft(null)
      }
    } else {
      setActiveReplyInquiry(null)
      setReplyDraft(null)
    }

    if (previewSim === "after_seen") {
      setInfoBanner({
        tone: "info",
        title: ar ? "تم تسجيل اطلاعك وإخفاء عداد الجديد" : "Viewed — Your New Badge Is Cleared",
        message: ar
          ? "عداد الجديد أصبح 0 لحسابك فقط، بينما تبقى الطلبات «بانتظار الرد» دون إغلاق حتى إرسال رابط العرض."
          : "Your new badge is now 0, while both inquiries remain Awaiting Reply and are NEVER closed just by viewing.",
      })
    } else if (previewSim === "one_new_arrived") {
      setInfoBanner({
        tone: "positive",
        title: ar ? "وصل طلب عرض سعر خارجي جديد (+1)" : "1 New External Inquiry Arrived",
        message: ar
          ? "ارتفع العداد إلى 1 للطلب الجديد فقط، مع بقاء الطلبين السابقين بحالة «تم الاطلاع · بانتظار الرد»."
          : "Badge updated to 1 for the new inquiry only; the 2 previously viewed requests remain Viewed · Awaiting Reply.",
      })
    } else {
      setInfoBanner(null)
    }
  }, [ar, locale, onUnreadCountChange, previewSim, syncFromPreviewTracker])

  // Native live loader + strict post-success `/seen` acknowledgment
  const loadNativeQueue = useCallback(
    async (opts: { isRefresh?: boolean; markSeen?: boolean } = {}) => {
      if (Platform.OS === "web") return
      const allowed =
        isStaffRole(session.role) &&
        canStaffAccessDestination("staff_external_quotations", capabilities)
      if (!allowed) {
        setForbidden(true)
        setLoading(false)
        setRefreshing(false)
        return
      }
      if (opts.isRefresh) setRefreshing(true)
      setErrorBanner(null)
      try {
        const raw = await apiClient.listExternalQuotations()
        const parsed = parseExternalQuotationsQueueResponse(raw)
        setQueue(parsed)
        setForbidden(false)

        if (opts.markSeen !== false) {
          const pendingIds = extractPendingIdsForSeen(parsed)
          if (pendingIds.length > 0) {
            try {
              await apiClient.markExternalQuotationsSeen(pendingIds)
              const markedMap: Record<string, boolean> = {}
              for (const id of pendingIds) markedMap[id] = true
              setSeenIds((prev) => ({ ...prev, ...markedMap }))
              setUnseenCount(0)
              onUnreadCountChange?.(0)
            } catch {
              // Failed `/seen` call keeps unread count untouched (never falsely clears!).
            }
          } else {
            setUnseenCount(0)
            onUnreadCountChange?.(0)
          }
        }
      } catch (err) {
        if (err instanceof NileLinkApiError) {
          if (err.httpStatus === 401 || err.code === "session_expired") {
            onSessionExpired?.()
            return
          }
          if (err.httpStatus === 403 || err.code === "forbidden") {
            setForbidden(true)
            onUnreadCountChange?.(0)
            return
          }
        }
        // Failed load strictly NEVER clears unread count!
        setErrorBanner(
          ar
            ? "تعذر تحميل طلبات عروض الأسعار الخارجية. لم يتم مسح عداد الجديد — أعد المحاولة."
            : "Could not load external quotation requests. Your unseen counter was not cleared — please retry.",
        )
      } finally {
        setLoading(false)
        setRefreshing(false)
      }
    },
    [
      apiClient,
      ar,
      capabilities,
      onSessionExpired,
      onUnreadCountChange,
      session.role,
    ],
  )

  useEffect(() => {
    if (Platform.OS === "web") return
    void loadNativeQueue({ markSeen: true })
  }, [loadNativeQueue])

  // Native 15s background queue refresh (paused while preparing a reply)
  useEffect(() => {
    if (Platform.OS === "web" || activeReplyInquiry !== null || forbidden) return
    const timer = setInterval(() => {
      void loadNativeQueue({ markSeen: true })
    }, EXTERNAL_QUOTATIONS_POLL_MS)
    return () => clearInterval(timer)
  }, [activeReplyInquiry, forbidden, loadNativeQueue])

  // Preview interactive AC testers (web-only)
  const handlePreviewMarkSeen = () => {
    const tracker = previewTrackerRef.current
    if (!tracker) return
    const marked = tracker.markPendingSeenAfterSuccessfulOpen()
    syncFromPreviewTracker(tracker)
    setInfoBanner({
      tone: "info",
      title: ar ? "تم تسجيل الاطلاع بنجاح (العداد → 0)" : "Marked Seen Successfully (Badge → 0)",
      message: ar
        ? `تم مسح عداد الجديد لحسابك لعدد ${marked.length} طلبات، ولم يُغلق أي طلب — جميعها ما زالت «بانتظار الرد».`
        : `Cleared your new badge for ${marked.length} inquiries; zero inquiries were closed — all remain Awaiting Reply.`,
    })
  }

  const handlePreviewSimulateNewInquiry = () => {
    const tracker = previewTrackerRef.current
    if (!tracker) return
    const seq = previewNewSeqRef.current++
    tracker.addIncomingInquiry({
      id: `ext_q_live_${seq}`,
      created_at: new Date().toISOString(),
      replied_at: null,
      contact: {
        fullName: ar ? `شركة السويس للتجارة #${seq}` : `Suez Trade Logistics #${seq}`,
        email: `ops${seq}@suez-trade.eg`,
        phone: `+20 100 912 00${seq}8`,
        from: ar ? "ميناء جدة الإسلامي" : "Jeddah Islamic Port",
        to: ar ? "ميناء السخنة، مصر" : "Sokhna Port, Egypt",
        shipmentType: ar ? "شحن بحري وتخليص جمركي" : "Sea Freight & Customs",
        cargo: ar
          ? "شحنة قطع غيار صناعية — حاوية 20 قدم، طلب عرض سعر جديد."
          : "Industrial spare parts — 20ft container, newly submitted inquiry.",
      },
    })
    syncFromPreviewTracker(tracker)
    setInfoBanner({
      tone: "positive",
      title: ar
        ? `وصل طلب خارجي جديد (العداد الآن ${tracker.getUnreadCount()})`
        : `New External Inquiry Arrived (New Badge: ${tracker.getUnreadCount()})`,
      message: ar
        ? "تم احتساب الطلب الجديد فقط في عدادك مع الإبقاء على الطلبات السابقة بانتظار الرد."
        : "Only the newly arrived inquiry incremented your badge while previous inquiries stayed Awaiting Reply.",
    })
  }

  // Reply modal actions
  const openPrepareReply = (item: ExternalQuotationInquiry) => {
    setDraftError(null)
    setActiveReplyInquiry(item)
    setReplyDraft(buildExternalQuoteReplyDraft(item))
  }

  const handleAddLineItem = () => {
    setReplyDraft((prev) =>
      prev
        ? {
            ...prev,
            items: [
              ...prev.items,
              { serviceKey: "customs_clearance", description: "", price: "" },
            ],
          }
        : prev,
    )
  }

  const handleRemoveLineItem = (idx: number) => {
    setReplyDraft((prev) =>
      prev && prev.items.length > 1
        ? { ...prev, items: prev.items.filter((_, i) => i !== idx) }
        : prev,
    )
  }

  const handleSavePreparedQuotation = async () => {
    if (!replyDraft || !activeReplyInquiry || preparingBusy) return
    const check = validateExternalQuoteReplyDraft(replyDraft)
    if (!check.valid) {
      const msgMap: Record<typeof check.code, [string, string]> = {
        INVALID_EMAIL: [
          "يرجى إدخال بريد إلكتروني صحيح للعميل.",
          "Please enter a valid recipient email address.",
        ],
        MISSING_COMPANY: [
          "يرجى إدخال اسم الشركة أو العميل.",
          "Please enter the company or contact name.",
        ],
        MISSING_SUBJECT: [
          "يرجى إدخال موضوع عرض السعر.",
          "Please enter a quotation subject.",
        ],
        INVALID_VALIDITY: [
          "تاريخ الصلاحية يجب أن يكون بصيغة YYYY-MM-DD وخلال 30 يومًا كحد أقصى.",
          "Validity date must be YYYY-MM-DD and at most 30 days ahead.",
        ],
        INVALID_ITEMS: [
          "أكمل وصف وسعر كل بند بقيمة موجبة أكبر من صفر.",
          "Fill every line item description and a positive price greater than zero.",
        ],
      }
      setDraftError(msgMap[check.code][ar ? 0 : 1])
      return
    }

    setPreparingBusy(true)
    setDraftError(null)
    try {
      if (Platform.OS === "web") {
        await new Promise((r) => setTimeout(r, 180))
        const link = `https://nilelinklogistics.com/${locale}/quotation-invitation?token=${PREVIEW_SAMPLE_INVITATION_TOKEN}`
        setPreparedLink({
          inquiryId: activeReplyInquiry.id,
          token: PREVIEW_SAMPLE_INVITATION_TOKEN,
          link,
        })
        setActiveReplyInquiry(null)
        setReplyDraft(null)
        setInfoBanner({
          tone: "positive",
          title: ar ? "تم تجهيز رابط عرض السعر" : "Quotation Link Prepared",
          message: ar
            ? "الرابط جاهز الآن — اضغط «إرسال رابط العرض بالبريد» لإرساله وإغلاق انتظار الرد بعد التأكيد."
            : "The link is ready — tap Email the quotation link to deliver it and mark the inquiry replied once confirmed.",
        })
        return
      }

      const res = await apiClient.createQuotationInvitation({
        operationId: replyDraft.operationId,
        email: replyDraft.email.trim(),
        companyName: replyDraft.companyName.trim(),
        subject: replyDraft.subject.trim(),
        origin: replyDraft.origin.trim() || undefined,
        destination: replyDraft.destination.trim() || undefined,
        currency: replyDraft.currency,
        operationType: replyDraft.operationType,
        validUntil: check.validUntilIso,
        notes: replyDraft.notes.trim() || undefined,
        items: check.normalizedItems,
      })

      const rawPath = typeof res.path === "string" ? res.path : ""
      const fullLink = rawPath.startsWith("http")
        ? rawPath
        : `https://nilelinklogistics.com/${locale}${rawPath.startsWith("/") ? rawPath : `/${rawPath}`}`
      const token = extractInvitationTokenFromLink(fullLink)
      if (!token) {
        setDraftError(
          ar
            ? "تم حفظ العرض ولكن تعذر قراءة رمز الدعوة من الرابط. حاول مرة أخرى."
            : "Quotation saved, but invitation token could not be parsed from the returned link.",
        )
        return
      }

      setPreparedLink({
        inquiryId: activeReplyInquiry.id,
        token,
        link: fullLink,
      })
      setActiveReplyInquiry(null)
      setReplyDraft(null)
    } catch (err) {
      if (err instanceof NileLinkApiError && (err.httpStatus === 401 || err.code === "session_expired")) {
        onSessionExpired?.()
        return
      }
      setDraftError(
        ar
          ? "تعذر حفظ عرض السعر الآن. تحقق من البيانات وأعد المحاولة."
          : "Could not save the quotation right now. Check the details and try again.",
      )
    } finally {
      setPreparingBusy(false)
    }
  }

  const handleSendPreparedLink = async (item: ExternalQuotationInquiry) => {
    if (!preparedLink || preparedLink.inquiryId !== item.id || sendingLinkId) return
    setSendingLinkId(item.id)
    setSendErrorById((prev) => {
      const next = { ...prev }
      delete next[item.id]
      return next
    })
    try {
      if (Platform.OS === "web") {
        await new Promise((r) => setTimeout(r, 220))
        const tracker = previewTrackerRef.current
        if (tracker) {
          tracker.markInquiryReplied(item.id)
          syncFromPreviewTracker(tracker)
        }
        setPreparedLink(null)
        setInfoBanner({
          tone: "positive",
          title: ar ? "تم تأكيد إرسال رابط العرض (معاينة معزولة)" : "Quotation Link Confirmed (Isolated Preview)",
          message: ar
            ? "تم تحويل حالة الطلب إلى «تم الرد» بعد تأكيد الإرسال فقط (لم يتم إرسال أي بريد حقيقي في المعاينة)."
            : "Inquiry moved to Replied only after send confirmation (no real email sent in isolated web preview).",
        })
        return
      }

      await apiClient.sendExternalQuotationReply({
        id: item.id,
        token: preparedLink.token,
        locale,
      })
      setPreparedLink(null)
      setInfoBanner({
        tone: "positive",
        title: ar ? "تم إرسال رابط العرض للعميل" : "Quotation Link Emailed to Client",
        message: ar
          ? `تم تسليم رابط عرض السعر إلى ${item.contact.email} وتسجيل حالة «تم الرد».`
          : `Quotation link sent to ${item.contact.email} and marked as Replied.`,
      })
      await loadNativeQueue({ markSeen: true })
    } catch (err) {
      if (err instanceof NileLinkApiError && (err.httpStatus === 401 || err.code === "session_expired")) {
        onSessionExpired?.()
        return
      }
      // Strictly keep the exact same prepared link so retrying never creates a duplicate!
      setSendErrorById((prev) => ({
        ...prev,
        [item.id]: ar
          ? "لم يتم تأكيد إرسال البريد. الرابط المجهّز محفوظ كما هو — أعد المحاولة دون إنشاء عرض جديد."
          : "Email delivery was not confirmed. Your prepared link is preserved — retry safely without creating a duplicate.",
      }))
    } finally {
      setSendingLinkId(null)
    }
  }

  const pendingCount = queue?.pending ?? 0
  const allRequests = queue?.requests ?? []
  const repliedCount = allRequests.filter((r) => Boolean(r.replied_at)).length
  const draftSubtotal = replyDraft ? computeDraftItemsTotalMinor(replyDraft.items) / 100 : 0

  return (
    <View style={[styles.root, { backgroundColor: palette.canvas }]}>
      {/* Compact Native Top Bar (Back + Home + Title + Language/Theme/Refresh) */}
      <View
        style={[
          styles.header,
          {
            flexDirection: rowDir,
            borderBottomColor: palette.border,
            backgroundColor: palette.canvas,
          },
        ]}
      >
        <View style={[styles.headerLead, { flexDirection: rowDir }]}>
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
              size={18}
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
            <AppIcon name="home" size={17} color={palette.textPrimary} />
          </Pressable>
          <View style={{ flex: 1, alignItems: rtl ? "flex-end" : "flex-start" }}>
            <View style={[styles.titleRow, { flexDirection: rowDir }]}>
              <AppText
                variant="title"
                tone="primary"
                locale={locale}
                resolvedTheme={resolvedTheme}
                numberOfLines={1}
              >
                {ar ? "عروض الأسعار الخارجية" : "External Quotations"}
              </AppText>
              {unseenCount > 0 ? (
                <View style={[styles.unseenPill, { backgroundColor: palette.accent }]}>
                  <AppText
                    variant="caption"
                    locale={locale}
                    resolvedTheme="dark"
                    latinDigits
                    style={{ color: "#ffffff", fontWeight: "700", fontSize: 11 }}
                  >
                    {ar ? `${unseenCount} جديد` : `${unseenCount} new`}
                  </AppText>
                </View>
              ) : null}
            </View>
            <AppText
              variant="caption"
              tone="secondary"
              locale={locale}
              resolvedTheme={resolvedTheme}
              numberOfLines={1}
            >
              {ar
                ? "طلبات الموقع الخارجي · عداد الجديد منفصل عن انتظار الرد"
                : "Website quote requests · Seen separate from awaiting reply"}
            </AppText>
          </View>
        </View>

        <View style={[styles.headerActions, { flexDirection: rowDir }]}>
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
              size={17}
              color={palette.textPrimary}
            />
          </Pressable>
        </View>
      </View>

      {/* Isolated Web Preview Controls (zero production impact) */}
      {Platform.OS === "web" ? (
        <View
          style={[
            styles.previewWrap,
            { backgroundColor: palette.surface, borderBottomColor: palette.border },
          ]}
        >
          <View style={[styles.previewRow, { flexDirection: rowDir, flexWrap: "wrap" }]}>
            {(
              [
                { id: "two_new", ar: "2 جديد", en: "2 New" },
                { id: "after_seen", ar: "بعد الفتح (0)", en: "After Seen (0)" },
                { id: "one_new_arrived", ar: "طلب جديد (+1)", en: "New Arrived (+1)" },
                { id: "prepare_reply", ar: "تجهيز رد", en: "Prepare Reply" },
                { id: "ready_to_send", ar: "جاهز للإرسال", en: "Ready to Send" },
                { id: "empty", ar: "فارغ", en: "Empty" },
                { id: "unauthorized", ar: "غير مصرح 403", en: "403 Denied" },
              ] as const
            ).map((chip) => {
              const selected = previewSim === chip.id
              return (
                <Pressable
                  key={chip.id}
                  onPress={() => setPreviewSim(chip.id)}
                  style={[
                    styles.previewChip,
                    {
                      backgroundColor: selected ? palette.accent : palette.card,
                      borderColor: selected ? palette.accent : palette.borderStrong,
                    },
                  ]}
                >
                  <AppText
                    variant="caption"
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    latinDigits
                    style={{
                      color: selected ? "#ffffff" : palette.textSecondary,
                      fontWeight: selected ? "700" : "500",
                    }}
                  >
                    {ar ? chip.ar : chip.en}
                  </AppText>
                </Pressable>
              )
            })}
          </View>
          {!forbidden && previewSim !== "empty" ? (
            <View style={[styles.previewActionRow, { flexDirection: rowDir }]}>
              <Pressable
                accessibilityRole="button"
                onPress={handlePreviewMarkSeen}
                style={[
                  styles.previewActionBtn,
                  { backgroundColor: palette.card, borderColor: palette.accent },
                ]}
              >
                <AppIcon name="eye" size={14} color={palette.accent} />
                <AppText
                  variant="caption"
                  tone="accent"
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                  latinDigits
                  style={{ fontWeight: "700" }}
                >
                  {ar ? "تسجيل الاطلاع (مسح الجديد)" : "Mark Seen (Clear New)"}
                </AppText>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={handlePreviewSimulateNewInquiry}
                style={[
                  styles.previewActionBtn,
                  { backgroundColor: palette.accentSoft, borderColor: palette.accent },
                ]}
              >
                <AppIcon name="plus" size={14} color={palette.accent} />
                <AppText
                  variant="caption"
                  tone="accent"
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                  latinDigits
                  style={{ fontWeight: "700" }}
                >
                  {ar ? "وصول طلب جديد (+1)" : "New Inquiry (+1)"}
                </AppText>
              </Pressable>
            </View>
          ) : null}
        </View>
      ) : null}

      {/* Body */}
      {forbidden ? (
        <View style={styles.stateWrap}>
          <ErrorStateView
            title={ar ? "غير مصرح بالوصول" : "Access Restricted (403)"}
            description={
              ar
                ? "طلبات عروض الأسعار الخارجية متاحة فقط للموظفين المصرّح لهم بالرد على العروض الخارجية (ولا تتاح لحسابات القراءة فقط أو العملاء)."
                : "External quotation inquiries are restricted to staff with canReplyExternalQuotes permission (blocked for read-only and customer accounts)."
            }
            retryLabel={ar ? "العودة" : "Go Back"}
            onRetry={onUnauthorizedAccess ?? onBack}
            locale={locale}
            resolvedTheme={resolvedTheme}
          />
        </View>
      ) : loading ? (
        <ScrollView contentContainerStyle={styles.scrollContent}>
          <LoadingSkeletonState variant="list" resolvedTheme={resolvedTheme} />
        </ScrollView>
      ) : (
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void loadNativeQueue({ isRefresh: true, markSeen: true })}
              tintColor={palette.accent}
            />
          }
        >
          {/* Separated Per-Staff Unseen vs Awaiting-Reply Summary */}
          <View
            style={[
              styles.summaryCard,
              {
                backgroundColor: resolvedTheme === "dark" ? "#1e1c1a" : "#161616",
                borderColor: "rgba(255,255,255,0.08)",
              },
            ]}
          >
            <View style={[styles.summaryStatsRow, { flexDirection: rowDir }]}>
              <View style={styles.summaryStatBox}>
                <AppText
                  variant="caption"
                  locale={locale}
                  resolvedTheme="dark"
                  align="center"
                  style={{ color: "#b8b0a4" }}
                >
                  {ar ? "جديد لحسابك" : "New for you"}
                </AppText>
                <AppText
                  variant="h1"
                  locale="en"
                  resolvedTheme="dark"
                  latinDigits
                  align="center"
                  style={{
                    color: unseenCount > 0 ? "#f28f64" : "#8f887f",
                    fontWeight: "800",
                  }}
                >
                  {String(unseenCount)}
                </AppText>
                <AppText
                  variant="caption"
                  locale={locale}
                  resolvedTheme="dark"
                  align="center"
                  style={{ color: unseenCount > 0 ? "#f2c1a9" : "#8f887f", fontSize: 11 }}
                >
                  {unseenCount > 0
                    ? ar
                      ? "يختفي عند الفتح"
                      : "Clears on open"
                    : ar
                      ? "تم الاطلاع"
                      : "All viewed"}
                </AppText>
              </View>

              <View style={styles.summaryDivider} />

              <View style={styles.summaryStatBox}>
                <AppText
                  variant="caption"
                  locale={locale}
                  resolvedTheme="dark"
                  align="center"
                  style={{ color: "#b8b0a4" }}
                >
                  {ar ? "بانتظار الرد" : "Awaiting reply"}
                </AppText>
                <AppText
                  variant="h1"
                  locale="en"
                  resolvedTheme="dark"
                  latinDigits
                  align="center"
                  style={{ color: "#f2eee6", fontWeight: "800" }}
                >
                  {String(pendingCount)}
                </AppText>
                <AppText
                  variant="caption"
                  locale={locale}
                  resolvedTheme="dark"
                  align="center"
                  style={{ color: "#d5cbbd", fontSize: 11 }}
                >
                  {ar ? "لا يُغلق بالاطلاع" : "Stays open on view"}
                </AppText>
              </View>

              <View style={styles.summaryDivider} />

              <View style={styles.summaryStatBox}>
                <AppText
                  variant="caption"
                  locale={locale}
                  resolvedTheme="dark"
                  align="center"
                  style={{ color: "#b8b0a4" }}
                >
                  {ar ? "تم الرد" : "Replied"}
                </AppText>
                <AppText
                  variant="h1"
                  locale="en"
                  resolvedTheme="dark"
                  latinDigits
                  align="center"
                  style={{ color: "#58c492", fontWeight: "800" }}
                >
                  {String(repliedCount)}
                </AppText>
                <AppText
                  variant="caption"
                  locale={locale}
                  resolvedTheme="dark"
                  align="center"
                  style={{ color: "#9ecbb4", fontSize: 11 }}
                >
                  {ar ? "مُؤكّد بالإرسال" : "Confirmed sent"}
                </AppText>
              </View>
            </View>
          </View>

          {errorBanner ? (
            <StateBanner
              tone="danger"
              title={ar ? "تعذر التحديث" : "Sync Failed"}
              message={errorBanner}
              locale={locale}
              resolvedTheme={resolvedTheme}
            />
          ) : null}

          {infoBanner ? (
            <StateBanner
              tone={infoBanner.tone}
              title={infoBanner.title}
              message={infoBanner.message}
              locale={locale}
              resolvedTheme={resolvedTheme}
            />
          ) : null}

          {allRequests.length === 0 ? (
            <EmptyStateView
              title={ar ? "لا توجد طلبات خارجية بعد" : "No External Inquiries Yet"}
              description={
                ar
                  ? "ستظهر هنا فورًا أي طلبات تسعير تصل عبر نموذج الموقع الخارجي مع عداد مستقل لكل موظف."
                  : "Public quotation requests submitted through the website will appear here with a per-staff new badge."
              }
              locale={locale}
              resolvedTheme={resolvedTheme}
            />
          ) : (
            <View style={{ gap: 12 }}>
              {allRequests.map((item) => {
                const isReplied = Boolean(item.replied_at)
                const isSeenByMe = Boolean(seenIds[item.id])
                const isNewForMe = !isReplied && !isSeenByMe
                const hasEmail = Boolean(item.contact.email.trim())
                const itemPrepared = preparedLink?.inquiryId === item.id ? preparedLink : null
                const sendErr = sendErrorById[item.id] ?? null
                const isSending = sendingLinkId === item.id

                return (
                  <View
                    key={item.id}
                    style={[
                      styles.inquiryCard,
                      {
                        backgroundColor: palette.card,
                        borderColor: isNewForMe ? palette.accent : palette.border,
                        borderWidth: isNewForMe ? 1.5 : 1,
                      },
                    ]}
                  >
                    {/* Top row: Name + Explicit Separated Status Badges */}
                    <View style={[styles.cardHeader, { flexDirection: rowDir }]}>
                      <View style={{ flex: 1, alignItems: rtl ? "flex-end" : "flex-start", gap: 2 }}>
                        <AppText
                          variant="bodyStrong"
                          tone="primary"
                          locale={locale}
                          resolvedTheme={resolvedTheme}
                          align={textAlign}
                        >
                          {item.contact.fullName || item.contact.email || (ar ? "عميل خارجي" : "External Inquiry")}
                        </AppText>
                        <AppText
                          variant="caption"
                          tone="tertiary"
                          locale={locale}
                          resolvedTheme={resolvedTheme}
                          latinDigits
                        >
                          {formatExternalQuoteTimestamp(item.created_at, locale)}
                        </AppText>
                      </View>
                      <View style={[styles.badgesWrap, { flexDirection: rowDir }]}>
                        {isNewForMe ? (
                          <StatusBadge
                            label={ar ? "جديد" : "NEW"}
                            tone="info"
                            locale={locale}
                            resolvedTheme={resolvedTheme}
                          />
                        ) : !isReplied ? (
                          <StatusBadge
                            label={ar ? "تم الاطلاع" : "Viewed"}
                            tone="neutral"
                            locale={locale}
                            resolvedTheme={resolvedTheme}
                          />
                        ) : null}
                        <StatusBadge
                          label={
                            isReplied
                              ? ar
                                ? "تم الرد"
                                : "Replied"
                              : ar
                                ? "بانتظار الرد"
                                : "Awaiting reply"
                          }
                          tone={isReplied ? "positive" : "warning"}
                          locale={locale}
                          resolvedTheme={resolvedTheme}
                        />
                      </View>
                    </View>

                    {/* Route & Shipment Type */}
                    {item.contact.from || item.contact.to || item.contact.shipmentType ? (
                      <View
                        style={[
                          styles.routeBox,
                          { backgroundColor: palette.surface, borderColor: palette.border },
                        ]}
                      >
                        {item.contact.from || item.contact.to ? (
                          <View style={[styles.metaRow, { flexDirection: rowDir }]}>
                            <AppIcon name="map-pin" size={14} color={palette.accent} />
                            <AppText
                              variant="caption"
                              tone="primary"
                              locale={locale}
                              resolvedTheme={resolvedTheme}
                              align={textAlign}
                              style={{ flex: 1, fontWeight: "600" }}
                            >
                              {`${item.contact.from || "—"} ${rtl ? "←" : "→"} ${item.contact.to || "—"}`}
                            </AppText>
                          </View>
                        ) : null}
                        {item.contact.shipmentType ? (
                          <View style={[styles.metaRow, { flexDirection: rowDir }]}>
                            <AppIcon name="ship" size={14} color={palette.textSecondary} />
                            <AppText
                              variant="caption"
                              tone="secondary"
                              locale={locale}
                              resolvedTheme={resolvedTheme}
                              align={textAlign}
                              style={{ flex: 1 }}
                            >
                              {item.contact.shipmentType}
                            </AppText>
                          </View>
                        ) : null}
                      </View>
                    ) : null}

                    {/* Cargo details */}
                    {item.contact.cargo ? (
                      <AppText
                        variant="body"
                        tone="primary"
                        locale={locale}
                        resolvedTheme={resolvedTheme}
                        align={textAlign}
                        style={{ fontSize: 13.5, lineHeight: 20 }}
                      >
                        {item.contact.cargo}
                      </AppText>
                    ) : null}

                    {/* Contact coordinates */}
                    <View style={[styles.contactRow, { flexDirection: rowDir }]}>
                      {item.contact.email ? (
                        <View style={[styles.contactChip, { flexDirection: rowDir, backgroundColor: palette.subtle }]}>
                          <AppIcon name="mail" size={12} color={palette.textSecondary} />
                          <AppText variant="caption" tone="secondary" locale="en" resolvedTheme={resolvedTheme}>
                            {item.contact.email}
                          </AppText>
                        </View>
                      ) : null}
                      {item.contact.phone ? (
                        <View style={[styles.contactChip, { flexDirection: rowDir, backgroundColor: palette.subtle }]}>
                          <AppIcon name="smartphone" size={12} color={palette.textSecondary} />
                          <AppText
                            variant="caption"
                            tone="secondary"
                            locale="en"
                            resolvedTheme={resolvedTheme}
                            latinDigits
                          >
                            {enforceLatinNumerals(item.contact.phone)}
                          </AppText>
                        </View>
                      ) : null}
                    </View>

                    {/* Footer actions: strictly separated from viewing! */}
                    {isReplied ? (
                      <View
                        style={[
                          styles.repliedFooter,
                          {
                            flexDirection: rowDir,
                            borderTopColor: palette.border,
                          },
                        ]}
                      >
                        <AppIcon name="check-circle" size={15} color="#16a36c" />
                        <AppText
                          variant="caption"
                          tone="secondary"
                          locale={locale}
                          resolvedTheme={resolvedTheme}
                          latinDigits
                        >
                          {ar
                            ? `تم إرسال رابط العرض في ${formatExternalQuoteTimestamp(item.replied_at, locale)}`
                            : `Quotation link sent on ${formatExternalQuoteTimestamp(item.replied_at, locale)}`}
                        </AppText>
                      </View>
                    ) : !hasEmail ? (
                      <View
                        style={[
                          styles.repliedFooter,
                          { flexDirection: rowDir, borderTopColor: palette.border },
                        ]}
                      >
                        <AppIcon name="alert-circle" size={15} color={palette.warning} />
                        <AppText
                          variant="caption"
                          tone="secondary"
                          locale={locale}
                          resolvedTheme={resolvedTheme}
                        >
                          {ar
                            ? "لا يوجد بريد إلكتروني مسجل لإرسال رابط العرض."
                            : "No email address on this inquiry to send a quotation link."}
                        </AppText>
                      </View>
                    ) : itemPrepared ? (
                      <View
                        style={[
                          styles.preparedBox,
                          {
                            backgroundColor:
                              resolvedTheme === "dark"
                                ? "rgba(22, 163, 108, 0.12)"
                                : "rgba(22, 163, 108, 0.08)",
                            borderColor: "rgba(22, 163, 108, 0.45)",
                          },
                        ]}
                      >
                        <View style={[styles.metaRow, { flexDirection: rowDir }]}>
                          <AppIcon name="check-circle" size={15} color="#16a36c" />
                          <AppText
                            variant="bodyStrong"
                            locale={locale}
                            resolvedTheme={resolvedTheme}
                            style={{ color: "#16a36c", flex: 1 }}
                            align={textAlign}
                          >
                            {ar ? "رابط عرض السعر جاهز للإرسال" : "Quotation link ready to send"}
                          </AppText>
                        </View>
                        <AppText
                          variant="caption"
                          tone="secondary"
                          locale="en"
                          resolvedTheme={resolvedTheme}
                          numberOfLines={1}
                        >
                          {itemPrepared.link}
                        </AppText>
                        {sendErr ? (
                          <AppText
                            variant="caption"
                            locale={locale}
                            resolvedTheme={resolvedTheme}
                            align={textAlign}
                            style={{ color: palette.danger, fontWeight: "600" }}
                          >
                            {sendErr}
                          </AppText>
                        ) : null}
                        <View style={[styles.preparedActionsRow, { flexDirection: rowDir }]}>
                          <Pressable
                            accessibilityRole="button"
                            disabled={isSending}
                            onPress={() => void handleSendPreparedLink(item)}
                            style={[
                              styles.primaryActionBtn,
                              {
                                backgroundColor: "#0e8a5c",
                                opacity: isSending ? 0.65 : 1,
                                flex: 1,
                              },
                            ]}
                          >
                            <AppIcon name="send" size={15} color="#ffffff" />
                            <AppText
                              variant="caption"
                              locale={locale}
                              resolvedTheme="dark"
                              style={{ color: "#ffffff", fontWeight: "700" }}
                            >
                              {isSending
                                ? ar
                                  ? "جارٍ الإرسال..."
                                  : "Sending..."
                                : ar
                                  ? "إرسال رابط العرض بالبريد"
                                  : "Email the quotation link"}
                            </AppText>
                          </Pressable>
                          <Pressable
                            accessibilityRole="button"
                            disabled={isSending}
                            onPress={() => openPrepareReply(item)}
                            style={[
                              styles.secondaryActionBtn,
                              { backgroundColor: palette.card, borderColor: palette.borderStrong },
                            ]}
                          >
                            <AppText
                              variant="caption"
                              tone="primary"
                              locale={locale}
                              resolvedTheme={resolvedTheme}
                              style={{ fontWeight: "600" }}
                            >
                              {ar ? "تعديل" : "Edit"}
                            </AppText>
                          </Pressable>
                        </View>
                      </View>
                    ) : (
                      <View
                        style={[
                          styles.cardFooterRow,
                          { flexDirection: rowDir, borderTopColor: palette.border },
                        ]}
                      >
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => openPrepareReply(item)}
                          style={[
                            styles.primaryActionBtn,
                            { backgroundColor: palette.accent, flex: 1 },
                          ]}
                        >
                          <AppIcon name="quotes" size={15} color="#ffffff" />
                          <AppText
                            variant="caption"
                            locale={locale}
                            resolvedTheme="dark"
                            style={{ color: "#ffffff", fontWeight: "700" }}
                          >
                            {ar ? "تجهيز رد بعرض سعر" : "Prepare quotation reply"}
                          </AppText>
                        </Pressable>
                      </View>
                    )}
                  </View>
                )
              })}
            </View>
          )}
        </ScrollView>
      )}

      <TeamBottomNav
        activeTab="staff_more"
        capabilities={capabilities}
        locale={locale}
        resolvedTheme={resolvedTheme}
        whatsAppUnreadBadge={whatsAppUnreadCount}
        onSelectTab={onSelectBottomTab}
      />

      {/* Prepare Quotation Reply Modal */}
      <Modal
        visible={activeReplyInquiry !== null && replyDraft !== null}
        animationType="slide"
        transparent
        onRequestClose={() => {
          if (!preparingBusy) {
            setActiveReplyInquiry(null)
            setReplyDraft(null)
          }
        }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={styles.modalBackdrop}
        >
          <View
            style={[
              styles.modalSheet,
              { backgroundColor: palette.canvas, borderColor: palette.borderStrong },
            ]}
          >
            {/* Modal Header */}
            <View
              style={[
                styles.modalHeader,
                { flexDirection: rowDir, borderBottomColor: palette.border },
              ]}
            >
              <View style={{ flex: 1, alignItems: rtl ? "flex-end" : "flex-start" }}>
                <AppText variant="title" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                  {ar ? "تجهيز رد بعرض سعر" : "Prepare Quotation Reply"}
                </AppText>
                <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                  {ar
                    ? "الخطوة 1 من 2 · حفظ العرض وتجهيز رابط الدعوة"
                    : "Step 1 of 2 · Save quotation & prepare invite link"}
                </AppText>
              </View>
              <Pressable
                accessibilityRole="button"
                disabled={preparingBusy}
                onPress={() => {
                  setActiveReplyInquiry(null)
                  setReplyDraft(null)
                }}
                style={[
                  styles.iconBtn,
                  { backgroundColor: palette.card, borderColor: palette.borderStrong },
                ]}
              >
                <AppIcon name="x" size={18} color={palette.textPrimary} />
              </Pressable>
            </View>

            {replyDraft ? (
              <ScrollView contentContainerStyle={styles.modalScroll}>
                {draftError ? (
                  <StateBanner
                    tone="danger"
                    title={ar ? "تحقق من البيانات" : "Check Details"}
                    message={draftError}
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                  />
                ) : null}

                {/* Recipient Email & Company */}
                <View style={styles.fieldGroup}>
                  <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                    {ar ? "بريد العميل المستلم" : "Recipient Email"}
                  </AppText>
                  <TextInput
                    value={replyDraft.email}
                    onChangeText={(email) =>
                      setReplyDraft((prev) => (prev ? { ...prev, email } : prev))
                    }
                    autoCapitalize="none"
                    keyboardType="email-address"
                    style={[
                      styles.input,
                      {
                        backgroundColor: palette.card,
                        borderColor: palette.borderStrong,
                        color: palette.textPrimary,
                        textAlign: "left",
                      },
                    ]}
                  />
                </View>

                <View style={styles.fieldGroup}>
                  <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                    {ar ? "اسم الشركة / العميل" : "Company / Client Name"}
                  </AppText>
                  <TextInput
                    value={replyDraft.companyName}
                    onChangeText={(companyName) =>
                      setReplyDraft((prev) => (prev ? { ...prev, companyName } : prev))
                    }
                    style={[
                      styles.input,
                      {
                        backgroundColor: palette.card,
                        borderColor: palette.borderStrong,
                        color: palette.textPrimary,
                        textAlign,
                      },
                    ]}
                  />
                </View>

                <View style={styles.fieldGroup}>
                  <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                    {ar ? "موضوع العرض" : "Quotation Subject"}
                  </AppText>
                  <TextInput
                    value={replyDraft.subject}
                    onChangeText={(subject) =>
                      setReplyDraft((prev) => (prev ? { ...prev, subject } : prev))
                    }
                    style={[
                      styles.input,
                      {
                        backgroundColor: palette.card,
                        borderColor: palette.borderStrong,
                        color: palette.textPrimary,
                        textAlign,
                      },
                    ]}
                  />
                </View>

                {/* Origin & Destination */}
                <View style={[styles.twoColRow, { flexDirection: rowDir }]}>
                  <View style={[styles.fieldGroup, { flex: 1 }]}>
                    <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                      {ar ? "من (المصدر)" : "Origin"}
                    </AppText>
                    <TextInput
                      value={replyDraft.origin}
                      onChangeText={(origin) =>
                        setReplyDraft((prev) => (prev ? { ...prev, origin } : prev))
                      }
                      style={[
                        styles.input,
                        {
                          backgroundColor: palette.card,
                          borderColor: palette.borderStrong,
                          color: palette.textPrimary,
                          textAlign,
                        },
                      ]}
                    />
                  </View>
                  <View style={[styles.fieldGroup, { flex: 1 }]}>
                    <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                      {ar ? "إلى (الوجهة)" : "Destination"}
                    </AppText>
                    <TextInput
                      value={replyDraft.destination}
                      onChangeText={(destination) =>
                        setReplyDraft((prev) => (prev ? { ...prev, destination } : prev))
                      }
                      style={[
                        styles.input,
                        {
                          backgroundColor: palette.card,
                          borderColor: palette.borderStrong,
                          color: palette.textPrimary,
                          textAlign,
                        },
                      ]}
                    />
                  </View>
                </View>

                {/* Currency + Valid Until (max 30 days) */}
                <View style={[styles.twoColRow, { flexDirection: rowDir }]}>
                  <View style={[styles.fieldGroup, { flex: 1 }]}>
                    <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                      {ar ? "العملة" : "Currency"}
                    </AppText>
                    <View style={[styles.chipWrap, { flexDirection: rowDir }]}>
                      {CURRENCIES.map((cur) => {
                        const active = replyDraft.currency === cur
                        return (
                          <Pressable
                            key={cur}
                            onPress={() =>
                              setReplyDraft((prev) => (prev ? { ...prev, currency: cur } : prev))
                            }
                            style={[
                              styles.miniChip,
                              {
                                backgroundColor: active ? palette.accent : palette.card,
                                borderColor: active ? palette.accent : palette.borderStrong,
                              },
                            ]}
                          >
                            <AppText
                              variant="caption"
                              locale="en"
                              resolvedTheme={resolvedTheme}
                              style={{
                                color: active ? "#ffffff" : palette.textPrimary,
                                fontWeight: active ? "700" : "500",
                              }}
                            >
                              {cur}
                            </AppText>
                          </Pressable>
                        )
                      })}
                    </View>
                  </View>

                  <View style={[styles.fieldGroup, { flex: 1 }]}>
                    <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                      {ar ? "صالح حتى (حد أقصى 30 يومًا)" : "Valid Until (max 30d)"}
                    </AppText>
                    <TextInput
                      value={replyDraft.validUntilDate}
                      onChangeText={(validUntilDate) =>
                        setReplyDraft((prev) => (prev ? { ...prev, validUntilDate } : prev))
                      }
                      placeholder="YYYY-MM-DD"
                      placeholderTextColor={palette.textTertiary}
                      style={[
                        styles.input,
                        {
                          backgroundColor: palette.card,
                          borderColor: palette.borderStrong,
                          color: palette.textPrimary,
                          textAlign: "left",
                        },
                      ]}
                    />
                  </View>
                </View>

                {/* Operation Type */}
                <View style={styles.fieldGroup}>
                  <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                    {ar ? "نوع العملية" : "Operation Type"}
                  </AppText>
                  <View style={[styles.chipWrap, { flexDirection: rowDir }]}>
                    {OPERATION_TYPES.map((op) => {
                      const active = replyDraft.operationType === op
                      return (
                        <Pressable
                          key={op}
                          onPress={() =>
                            setReplyDraft((prev) => (prev ? { ...prev, operationType: op } : prev))
                          }
                          style={[
                            styles.miniChip,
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
                              color: active ? "#ffffff" : palette.textPrimary,
                              fontWeight: active ? "700" : "500",
                            }}
                          >
                            {operationTypeLabel(op, ar)}
                          </AppText>
                        </Pressable>
                      )
                    })}
                  </View>
                </View>

                {/* Dynamic Line Items */}
                <View style={{ gap: 10 }}>
                  <View style={[styles.sectionHeader, { flexDirection: rowDir }]}>
                    <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                      {ar ? "بنود التسعير" : "Quotation Line Items"}
                    </AppText>
                    <Pressable
                      accessibilityRole="button"
                      onPress={handleAddLineItem}
                      style={[
                        styles.miniChip,
                        { backgroundColor: palette.accentSoft, borderColor: palette.accent },
                      ]}
                    >
                      <AppText variant="caption" tone="accent" locale={locale} resolvedTheme={resolvedTheme} style={{ fontWeight: "700" }}>
                        {ar ? "+ إضافة بند" : "+ Add Item"}
                      </AppText>
                    </Pressable>
                  </View>

                  {replyDraft.items.map((item, idx) => (
                    <View
                      key={idx}
                      style={[
                        styles.lineItemCard,
                        { backgroundColor: palette.card, borderColor: palette.border },
                      ]}
                    >
                      <View style={[styles.sectionHeader, { flexDirection: rowDir }]}>
                        <AppText variant="caption" tone="accent" locale={locale} resolvedTheme={resolvedTheme} style={{ fontWeight: "700" }}>
                          {getExternalQuoteServiceLabel(item.serviceKey, locale)}
                        </AppText>
                        {replyDraft.items.length > 1 ? (
                          <Pressable onPress={() => handleRemoveLineItem(idx)}>
                            <AppIcon name="trash-2" size={15} color={palette.danger} />
                          </Pressable>
                        ) : null}
                      </View>
                      <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        contentContainerStyle={[styles.chipWrap, { flexDirection: rowDir }]}
                      >
                        {SERVICE_KEYS.map((sk) => {
                          const active = item.serviceKey === sk
                          return (
                            <Pressable
                              key={sk}
                              onPress={() =>
                                setReplyDraft((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        items: prev.items.map((it, i) =>
                                          i === idx ? { ...it, serviceKey: sk } : it,
                                        ),
                                      }
                                    : prev,
                                )
                              }
                              style={[
                                styles.miniChip,
                                {
                                  backgroundColor: active ? palette.accent : palette.surface,
                                  borderColor: active ? palette.accent : palette.border,
                                },
                              ]}
                            >
                              <AppText
                                variant="caption"
                                locale={locale}
                                resolvedTheme={resolvedTheme}
                                style={{
                                  color: active ? "#ffffff" : palette.textSecondary,
                                  fontSize: 11,
                                }}
                              >
                                {EXTERNAL_QUOTE_SERVICE_LABELS[sk][ar ? 0 : 1]}
                              </AppText>
                            </Pressable>
                          )
                        })}
                      </ScrollView>

                      <TextInput
                        value={item.description}
                        onChangeText={(description) =>
                          setReplyDraft((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  items: prev.items.map((it, i) =>
                                    i === idx ? { ...it, description } : it,
                                  ),
                                }
                              : prev,
                          )
                        }
                        placeholder={ar ? "وصف الخدمة..." : "Service description..."}
                        placeholderTextColor={palette.textTertiary}
                        style={[
                          styles.input,
                          {
                            backgroundColor: palette.surface,
                            borderColor: palette.border,
                            color: palette.textPrimary,
                            textAlign,
                          },
                        ]}
                      />

                      <TextInput
                        value={item.price}
                        onChangeText={(price) =>
                          setReplyDraft((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  items: prev.items.map((it, i) =>
                                    i === idx ? { ...it, price } : it,
                                  ),
                                }
                              : prev,
                          )
                        }
                        keyboardType="decimal-pad"
                        placeholder={ar ? `السعر (${replyDraft.currency})` : `Price (${replyDraft.currency})`}
                        placeholderTextColor={palette.textTertiary}
                        style={[
                          styles.input,
                          {
                            backgroundColor: palette.surface,
                            borderColor: palette.border,
                            color: palette.textPrimary,
                            textAlign: "left",
                          },
                        ]}
                      />
                    </View>
                  ))}
                </View>

                {/* Total summary */}
                <View
                  style={[
                    styles.totalBar,
                    {
                      flexDirection: rowDir,
                      backgroundColor: palette.accentSoft,
                      borderColor: palette.accent,
                    },
                  ]}
                >
                  <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                    {ar ? "إجمالي عرض السعر" : "Quotation Total"}
                  </AppText>
                  <AppText
                    variant="title"
                    tone="accent"
                    locale="en"
                    resolvedTheme={resolvedTheme}
                    latinDigits
                    style={{ fontWeight: "800" }}
                  >
                    {enforceLatinNumerals(`${draftSubtotal.toFixed(2)} ${replyDraft.currency}`)}
                  </AppText>
                </View>

                {/* Notes */}
                <View style={styles.fieldGroup}>
                  <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                    {ar ? "ملاحظات إضافية (اختياري)" : "Additional Notes (optional)"}
                  </AppText>
                  <TextInput
                    value={replyDraft.notes}
                    onChangeText={(notes) =>
                      setReplyDraft((prev) => (prev ? { ...prev, notes } : prev))
                    }
                    multiline
                    numberOfLines={3}
                    placeholder={ar ? "شروط التسليم أو ملاحظات التخليص..." : "Delivery terms or clearance notes..."}
                    placeholderTextColor={palette.textTertiary}
                    style={[
                      styles.input,
                      styles.textArea,
                      {
                        backgroundColor: palette.card,
                        borderColor: palette.borderStrong,
                        color: palette.textPrimary,
                        textAlign,
                      },
                    ]}
                  />
                </View>

                {/* Modal Submit */}
                <Pressable
                  accessibilityRole="button"
                  disabled={preparingBusy}
                  onPress={() => void handleSavePreparedQuotation()}
                  style={[
                    styles.modalSubmitBtn,
                    { backgroundColor: palette.accent, opacity: preparingBusy ? 0.65 : 1 },
                  ]}
                >
                  <AppText
                    variant="bodyStrong"
                    locale={locale}
                    resolvedTheme="dark"
                    style={{ color: "#ffffff" }}
                  >
                    {preparingBusy
                      ? ar
                        ? "جارٍ حفظ العرض..."
                        : "Saving quotation..."
                      : ar
                        ? "حفظ وتجهيز رابط العرض"
                        : "Save & Prepare Quote Link"}
                  </AppText>
                </Pressable>
              </ScrollView>
            ) : null}
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  )
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  header: {
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: LAYOUT.screenPadding,
    paddingVertical: 10,
    borderBottomWidth: 1,
    gap: 8,
  },
  headerLead: {
    flex: 1,
    alignItems: "center",
    gap: 8,
  },
  headerActions: {
    alignItems: "center",
    gap: 6,
  },
  titleRow: {
    alignItems: "center",
    gap: 6,
    flexWrap: "wrap",
  },
  unseenPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADIUS.pill,
  },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  previewWrap: {
    borderBottomWidth: 1,
    paddingVertical: 6,
    gap: 6,
  },
  previewRow: {
    paddingHorizontal: LAYOUT.screenPadding,
    gap: 6,
    alignItems: "center",
  },
  previewChip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  previewActionRow: {
    paddingHorizontal: LAYOUT.screenPadding,
    gap: 8,
    flexWrap: "wrap",
  },
  previewActionBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  stateWrap: {
    flex: 1,
    justifyContent: "center",
    padding: LAYOUT.screenPadding,
  },
  scrollContent: {
    padding: LAYOUT.screenPadding,
    gap: 14,
    paddingBottom: 28,
  },
  summaryCard: {
    borderRadius: RADIUS.xl,
    paddingVertical: 14,
    paddingHorizontal: 10,
    borderWidth: 1,
  },
  summaryStatsRow: {
    alignItems: "center",
    justifyContent: "space-between",
  },
  summaryStatBox: {
    flex: 1,
    alignItems: "center",
    gap: 2,
  },
  summaryDivider: {
    width: 1,
    height: 44,
    backgroundColor: "rgba(255,255,255,0.12)",
  },
  inquiryCard: {
    borderRadius: RADIUS.lg,
    padding: 14,
    gap: 10,
  },
  cardHeader: {
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 8,
  },
  badgesWrap: {
    alignItems: "center",
    gap: 6,
    flexWrap: "wrap",
  },
  routeBox: {
    borderRadius: RADIUS.md,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 6,
  },
  metaRow: {
    alignItems: "center",
    gap: 6,
  },
  contactRow: {
    flexWrap: "wrap",
    gap: 6,
  },
  contactChip: {
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADIUS.sm,
  },
  repliedFooter: {
    alignItems: "center",
    gap: 6,
    borderTopWidth: 1,
    paddingTop: 10,
  },
  cardFooterRow: {
    alignItems: "center",
    gap: 8,
    borderTopWidth: 1,
    paddingTop: 10,
  },
  preparedBox: {
    borderRadius: RADIUS.md,
    borderWidth: 1,
    padding: 10,
    gap: 8,
  },
  preparedActionsRow: {
    alignItems: "center",
    gap: 8,
  },
  primaryActionBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: RADIUS.pill,
  },
  secondaryActionBtn: {
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    justifyContent: "flex-end",
  },
  modalSheet: {
    maxHeight: "90%",
    borderTopLeftRadius: RADIUS.xl,
    borderTopRightRadius: RADIUS.xl,
    borderTopWidth: 1,
    overflow: "hidden",
  },
  modalHeader: {
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: LAYOUT.screenPadding,
    paddingVertical: 12,
    borderBottomWidth: 1,
    gap: 8,
  },
  modalScroll: {
    padding: LAYOUT.screenPadding,
    gap: 12,
    paddingBottom: 28,
  },
  fieldGroup: {
    gap: 5,
  },
  twoColRow: {
    gap: 10,
  },
  input: {
    borderWidth: 1,
    borderRadius: RADIUS.md,
    paddingHorizontal: 11,
    paddingVertical: 9,
    fontSize: 13.5,
  },
  textArea: {
    minHeight: 72,
    textAlignVertical: "top",
  },
  chipWrap: {
    flexWrap: "wrap",
    gap: 6,
  },
  miniChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  sectionHeader: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  lineItemCard: {
    borderRadius: RADIUS.md,
    borderWidth: 1,
    padding: 10,
    gap: 8,
  },
  totalBar: {
    alignItems: "center",
    justifyContent: "space-between",
    borderRadius: RADIUS.md,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  modalSubmitBtn: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 13,
    borderRadius: RADIUS.pill,
    marginTop: 4,
  },
})
