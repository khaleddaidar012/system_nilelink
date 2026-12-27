/**
 * MOB-026 — Customer & Team Chat, Pagination Merge, Mixed-Direction BiDi,
 * Scoped Draft Persistence, Membership Verification & UUID Deduplicated Send Core.
 *
 * Pure TypeScript domain module (zero React Native dependencies -> fast deterministic tests):
 * - Enforces customer isolation (customers NEVER see internal team/group conversations).
 * - Re-verifies active membership on EVERY open; revoked membership (403/404) immediately
 *   purges any locally cached messages & draft so previous text is NEVER displayed.
 * - Generates & preserves a fixed UUID v4 `clientMessageId` per outgoing message attempt so
 *   retrying after a network failure NEVER creates two duplicate messages on D1.
 * - Merges older paginated messages (`before`) and incremental updates (`after`) strictly
 *   ordered by `sequence` without duplicates or scroll jumps.
 * - Detects natural BiDi writing direction (`rtl` vs `ltr`) for mixed Arabic/English messages.
 * - Persists message drafts strictly scoped per `(userId, conversationId)` encrypted at rest.
 */

import type { AppLocale } from "../i18n/translations"
import {
  createAuthenticatedEnvelopeCipher,
  type KeyValueStoreAdapter,
  type PayloadCipher,
} from "../offline/offlineEngineCore"
import { isCustomerRole } from "../navigation/routingCore"
import { NileLinkApiError, type MobileUserRole } from "../services/apiContract"

export const MAX_CHAT_MESSAGE_LENGTH = 4000

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export interface ChatParticipant {
  id: string
  name: string
  username: string
  role: string
  status: string
}

export interface ChatConversationSummary {
  id: string
  kind: "direct" | "group"
  title: string
  members: ChatParticipant[]
  ownerId: string | null
  unread: number
  lastMessage: string
  lastSenderId: string | null
  updatedAt: string
  lastSequence: number
  canManage: boolean
}

export interface ChatReplyPreview {
  id: string
  name: string
  text: string
}

export interface ChatAttachmentSummary {
  id: string
  name: string
  mimeType: string
  size: number
  kind: "image" | "audio" | "file"
  durationSec?: number
  url: string
}

export type ChatMessageLocalStatus = "sending" | "sent" | "delivered" | "read" | "failed"

export interface ChatMessageItem {
  id: string
  conversationId: string
  senderId: string
  sender: ChatParticipant
  recipientIds: string[]
  clientMessageId: string
  text: string
  sequence: number
  createdAt: string
  updatedAt?: string
  editedAt?: string | null
  isDeleted: boolean
  replyTo: ChatReplyPreview | null
  attachment: ChatAttachmentSummary | null
  /** Local delivery state for outgoing optimistic/failed bubbles */
  localStatus?: "sending" | "failed"
  localError?: string | null
}

export interface ChatReadReceipt {
  userId: string
  sequence: number
  deliveredSequence: number
}

export interface ChatMessagesPageResult {
  messages: ChatMessageItem[]
  serverTime: string | null
  lastSequence: number
  hasMore: boolean
  readBy: ChatReadReceipt[]
}

export type ChatOpenOutcome =
  | {
      status: "authorized"
      page: ChatMessagesPageResult
    }
  | {
      status: "membership_revoked"
      messages: []
      clearedDraft: boolean
    }
  | {
      status: "session_expired"
    }
  | {
      status: "error"
      errorMessage: string
      retryable: boolean
    }

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback
}

function asOptionalString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null
}

function asNumber(value: unknown, fallback = 0): number {
  const n = typeof value === "number" ? value : Number(value)
  return Number.isFinite(n) ? n : fallback
}

export function isValidUuid(value: string): boolean {
  return UUID_REGEX.test(value.trim())
}

/**
 * Generates an RFC 4122 UUID v4 `clientMessageId` for chat send idempotency.
 */
export function generateClientMessageUuid(): string {
  const webCrypto = (
    globalThis as {
      crypto?: {
        randomUUID?: () => string
        getRandomValues?: (arr: Uint8Array) => Uint8Array
      }
    }
  ).crypto
  if (typeof webCrypto?.randomUUID === "function") {
    return webCrypto.randomUUID()
  }
  const bytes = new Uint8Array(16)
  if (typeof webCrypto?.getRandomValues === "function") {
    webCrypto.getRandomValues(bytes)
  } else {
    for (let i = 0; i < 16; i += 1) bytes[i] = Math.floor(Math.random() * 256)
  }
  bytes[6] = (bytes[6]! & 0x0f) | 0x40
  bytes[8] = (bytes[8]! & 0x3f) | 0x80
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`
}

export function validateChatMessageText(
  rawText: string,
): { valid: true; trimmed: string } | { valid: false; reason: "empty" | "too_long" } {
  const trimmed = rawText.trim()
  if (trimmed.length === 0) return { valid: false, reason: "empty" }
  if (trimmed.length > MAX_CHAT_MESSAGE_LENGTH) return { valid: false, reason: "too_long" }
  return { valid: true, trimmed }
}

/**
 * BiDi First-Strong directional detector (UAX #9 inspired) for mixed Arabic/English messages:
 * - Detects Arabic/Hebrew strong characters vs Latin strong characters.
 * - Flags `isMixedBidi` when both scripts appear in the same message.
 */
export function detectMessageTextDirection(
  text: string,
  fallbackLocale: AppLocale = "ar",
): { direction: "rtl" | "ltr"; isMixedBidi: boolean } {
  const rtlPattern = /[\u0590-\u05FF\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/
  const ltrPattern = /[A-Za-z]/
  const hasRtl = rtlPattern.test(text)
  const hasLtr = ltrPattern.test(text)
  const isMixedBidi = hasRtl && hasLtr

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!
    if (rtlPattern.test(ch)) return { direction: "rtl", isMixedBidi }
    if (ltrPattern.test(ch)) return { direction: "ltr", isMixedBidi }
  }
  return { direction: fallbackLocale === "ar" ? "rtl" : "ltr", isMixedBidi: false }
}

function normalizeParticipant(raw: unknown): ChatParticipant | null {
  if (!raw || typeof raw !== "object") return null
  const r = raw as Record<string, unknown>
  const id = asOptionalString(r.id) ?? asOptionalString(r._id)
  if (!id) return null
  return {
    id,
    name: asOptionalString(r.name) ?? asOptionalString(r.username) ?? "User",
    username: asString(r.username),
    role: asString(r.role, "staff"),
    status: asString(r.status, "active"),
  }
}

/**
 * Parses `GET /api/chat?action=conversations` and applies defense-in-depth customer isolation:
 * Customers NEVER see `group` or internal team conversations.
 */
export function parseChatConversationsResponse(
  raw: Record<string, unknown>,
  viewerRole: MobileUserRole | null = "customer_admin",
): {
  conversations: ChatConversationSummary[]
  currentUserId: string | null
  totalUnread: number
} {
  const userObj =
    raw.user && typeof raw.user === "object" ? (raw.user as Record<string, unknown>) : null
  const currentUserId = asOptionalString(userObj?.id) ?? asOptionalString(userObj?._id)
  const isCustomer = isCustomerRole(viewerRole)

  const list = Array.isArray(raw.conversations) ? raw.conversations : []
  const conversations: ChatConversationSummary[] = []

  for (const item of list) {
    if (!item || typeof item !== "object") continue
    const r = item as Record<string, unknown>
    const id = asOptionalString(r.id) ?? asOptionalString(r._id)
    if (!id) continue
    const kind = r.kind === "group" ? "group" : "direct"
    const audience = asOptionalString(r.audience)

    // Defense-in-depth: customers must NEVER display internal/group chats!
    if (isCustomer && (kind === "group" || audience === "internal")) {
      continue
    }

    const members = Array.isArray(r.members)
      ? r.members
          .map((m) => normalizeParticipant(m))
          .filter((m): m is ChatParticipant => m !== null)
      : []

    // If members are included for a customer view, confirm at least one staff member participates
    if (
      isCustomer &&
      members.length > 0 &&
      !members.some((m) => m.role === "staff" || m.role === "super_admin")
    ) {
      continue
    }

    conversations.push({
      id,
      kind,
      title: asOptionalString(r.title) ?? "NileLink Operations",
      members,
      ownerId: asOptionalString(r.ownerId),
      unread: Math.max(0, Math.floor(asNumber(r.unread, 0))),
      lastMessage: asString(r.lastMessage),
      lastSenderId: asOptionalString(r.lastSenderId),
      updatedAt: asOptionalString(r.updatedAt) ?? new Date().toISOString(),
      lastSequence: Math.max(0, Math.floor(asNumber(r.lastSequence, 0))),
      canManage: r.canManage === true,
    })
  }

  conversations.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
  const totalUnread = conversations.reduce((sum, c) => sum + c.unread, 0)
  return { conversations, currentUserId, totalUnread }
}

export function normalizeChatMessage(raw: unknown): ChatMessageItem | null {
  if (!raw || typeof raw !== "object") return null
  const r = raw as Record<string, unknown>
  const id = asOptionalString(r._id) ?? asOptionalString(r.id)
  const conversationId = asOptionalString(r.conversationId)
  const senderId = asOptionalString(r.senderId)
  if (!id || !conversationId || !senderId) return null

  const sender = normalizeParticipant(r.sender) ?? {
    id: senderId,
    name: "User",
    username: "",
    role: "staff",
    status: "active",
  }

  const replyRaw =
    r.replyTo && typeof r.replyTo === "object" ? (r.replyTo as Record<string, unknown>) : null
  const replyTo: ChatReplyPreview | null =
    replyRaw && asOptionalString(replyRaw.id)
      ? {
          id: asOptionalString(replyRaw.id)!,
          name: asString(replyRaw.name, "User"),
          text: asString(replyRaw.text),
        }
      : null

  const attRaw =
    r.attachment && typeof r.attachment === "object"
      ? (r.attachment as Record<string, unknown>)
      : null
  const attachment: ChatAttachmentSummary | null =
    attRaw && asOptionalString(attRaw.id)
      ? {
          id: asOptionalString(attRaw.id)!,
          name: asString(attRaw.name, "attachment"),
          mimeType: asString(attRaw.mimeType, "application/octet-stream"),
          size: Math.max(0, asNumber(attRaw.size, 0)),
          kind:
            attRaw.kind === "image" || attRaw.kind === "audio" ? attRaw.kind : "file",
          ...(typeof attRaw.durationSec === "number" ? { durationSec: attRaw.durationSec } : {}),
          url: asString(attRaw.url),
        }
      : null

  return {
    id,
    conversationId,
    senderId,
    sender,
    recipientIds: Array.isArray(r.recipientIds)
      ? r.recipientIds.filter((v): v is string => typeof v === "string")
      : [],
    clientMessageId: asString(r.clientMessageId, id),
    text: r.isDeleted === true || r.deletedAt ? "" : asString(r.text),
    sequence: Math.max(0, Math.floor(asNumber(r.sequence, 0))),
    createdAt: asOptionalString(r.createdAt) ?? new Date().toISOString(),
    updatedAt: asOptionalString(r.updatedAt) ?? undefined,
    editedAt: asOptionalString(r.editedAt),
    isDeleted: r.isDeleted === true || Boolean(r.deletedAt),
    replyTo,
    attachment,
  }
}

export function parseChatMessagesResponse(raw: Record<string, unknown>): ChatMessagesPageResult {
  const messages = Array.isArray(raw.messages)
    ? raw.messages
        .map((m) => normalizeChatMessage(m))
        .filter((m): m is ChatMessageItem => m !== null)
    : []

  messages.sort((a, b) => a.sequence - b.sequence)

  const readBy: ChatReadReceipt[] = Array.isArray(raw.readBy)
    ? raw.readBy
        .filter((entry): entry is Record<string, unknown> => Boolean(entry && typeof entry === "object"))
        .map((entry) => ({
          userId: asString(entry.userId),
          sequence: Math.max(0, Math.floor(asNumber(entry.sequence, 0))),
          deliveredSequence: Math.max(
            0,
            Math.floor(asNumber(entry.deliveredSequence, asNumber(entry.sequence, 0))),
          ),
        }))
        .filter((entry) => Boolean(entry.userId))
    : []

  return {
    messages,
    serverTime: asOptionalString(raw.serverTime),
    lastSequence: Math.max(
      0,
      Math.floor(asNumber(raw.lastSequence, messages[messages.length - 1]?.sequence ?? 0)),
    ),
    hasMore: raw.hasMore === true,
    readBy,
  }
}

/**
 * Prepends an older message page (`before=<oldestSequence>`) without duplicates,
 * preserving strictly ascending sequence order and returning how many older items were added.
 */
export function mergeOlderChatMessages(
  current: readonly ChatMessageItem[],
  olderPage: readonly ChatMessageItem[],
): { messages: ChatMessageItem[]; addedCount: number } {
  const existingIds = new Set(current.map((m) => m.id))
  const existingClientIds = new Set(current.map((m) => m.clientMessageId))
  const additions = olderPage.filter(
    (m) => !existingIds.has(m.id) && !existingClientIds.has(m.clientMessageId),
  )
  if (additions.length === 0) {
    return { messages: [...current], addedCount: 0 }
  }
  const combined = [...additions, ...current]
  combined.sort((a, b) => {
    if (a.sequence > 0 && b.sequence > 0) return a.sequence - b.sequence
    if (a.sequence > 0) return -1
    if (b.sequence > 0) return 1
    return Date.parse(a.createdAt) - Date.parse(b.createdAt)
  })
  return { messages: combined, addedCount: additions.length }
}

/**
 * Merges newly fetched or freshly sent server messages into the timeline, replacing any
 * optimistic/failed bubble sharing the exact same `clientMessageId` so retries NEVER duplicate!
 */
export function mergeIncomingChatMessages(
  current: readonly ChatMessageItem[],
  incoming: readonly ChatMessageItem[],
): ChatMessageItem[] {
  const byClientId = new Map<string, ChatMessageItem>()
  const byServerId = new Map<string, ChatMessageItem>()

  for (const msg of current) {
    byClientId.set(msg.clientMessageId, msg)
    byServerId.set(msg.id, msg)
  }

  for (const next of incoming) {
    const existingByClient = byClientId.get(next.clientMessageId)
    if (existingByClient && existingByClient.id !== next.id) {
      byServerId.delete(existingByClient.id)
    }
    const cleanNext: ChatMessageItem = { ...next, localStatus: undefined, localError: null }
    byClientId.set(cleanNext.clientMessageId, cleanNext)
    byServerId.set(cleanNext.id, cleanNext)
  }

  const merged = Array.from(byServerId.values())
  merged.sort((a, b) => {
    if (a.sequence > 0 && b.sequence > 0) return a.sequence - b.sequence
    if (a.sequence > 0) return -1
    if (b.sequence > 0) return 1
    return Date.parse(a.createdAt) - Date.parse(b.createdAt)
  })
  return merged
}

/**
 * Computes delivery/read receipt badge state matching `lib/chat/receipts.ts`.
 */
export function computeChatMessageDeliveryState(
  msg: ChatMessageItem,
  receipts: readonly ChatReadReceipt[],
): ChatMessageLocalStatus {
  if (msg.localStatus === "sending") return "sending"
  if (msg.localStatus === "failed") return "failed"
  const recipients =
    msg.recipientIds.length > 0
      ? msg.recipientIds
      : receipts.filter((r) => r.userId !== msg.senderId).map((r) => r.userId)
  if (recipients.length === 0) return "sent"
  const byUser = new Map(receipts.map((r) => [r.userId, r]))
  if (recipients.every((id) => (byUser.get(id)?.sequence ?? 0) >= msg.sequence)) {
    return "read"
  }
  if (
    recipients.every(
      (id) =>
        Math.max(byUser.get(id)?.deliveredSequence ?? 0, byUser.get(id)?.sequence ?? 0) >=
        msg.sequence,
    )
  ) {
    return "delivered"
  }
  return "sent"
}

const CHAT_DRAFT_INDEX_KEY = "nilelink.mob026.chat_draft_index.v1"
const CHAT_DRAFT_SECRET = "nilelink.mob026.chat-draft-envelope.v1"

function draftStorageKey(userId: string, conversationId: string): string {
  return `nilelink.mob026.draft.v1.${userId}.${conversationId}`
}

/**
 * Account-scoped encrypted-at-rest chat draft store (`احفظ مسودة الحساب فقط`):
 * - Strictly isolates drafts by `(userId, conversationId)` so Company B NEVER sees Company A's drafts.
 * - Cleared immediately on send, membership revocation, or logout!
 */
export class ScopedChatDraftStore {
  private readonly store: KeyValueStoreAdapter
  private readonly cipher: PayloadCipher

  constructor(
    store: KeyValueStoreAdapter,
    cipher: PayloadCipher = createAuthenticatedEnvelopeCipher(CHAT_DRAFT_SECRET),
  ) {
    this.store = store
    this.cipher = cipher
  }

  private async readIndex(): Promise<string[]> {
    try {
      const raw = await this.store.getItem(CHAT_DRAFT_INDEX_KEY)
      return raw ? (JSON.parse(raw) as string[]) : []
    } catch {
      return []
    }
  }

  private async writeIndex(keys: string[]): Promise<void> {
    await this.store.setItem(CHAT_DRAFT_INDEX_KEY, JSON.stringify(Array.from(new Set(keys))))
  }

  async saveDraft(userId: string, conversationId: string, text: string): Promise<void> {
    if (!userId.trim() || !conversationId.trim()) return
    const key = draftStorageKey(userId, conversationId)
    if (!text.trim()) {
      await this.clearDraft(userId, conversationId)
      return
    }
    const payload = JSON.stringify({
      userId,
      conversationId,
      text: text.slice(0, MAX_CHAT_MESSAGE_LENGTH),
      updatedAt: new Date().toISOString(),
    })
    const encrypted = await this.cipher.encrypt(payload, `chat_draft:${userId}`)
    await this.store.setItem(key, encrypted)
    const index = await this.readIndex()
    if (!index.includes(key)) {
      index.push(key)
      await this.writeIndex(index)
    }
  }

  async readDraft(userId: string, conversationId: string): Promise<string> {
    if (!userId.trim() || !conversationId.trim()) return ""
    const key = draftStorageKey(userId, conversationId)
    try {
      const raw = await this.store.getItem(key)
      if (!raw) return ""
      const decrypted = await this.cipher.decrypt(raw, `chat_draft:${userId}`)
      if (!decrypted) return ""
      const parsed = JSON.parse(decrypted) as {
        userId?: string
        conversationId?: string
        text?: string
      }
      if (parsed.userId !== userId || parsed.conversationId !== conversationId) return ""
      return typeof parsed.text === "string" ? parsed.text : ""
    } catch {
      return ""
    }
  }

  async clearDraft(userId: string, conversationId: string): Promise<void> {
    if (!userId.trim() || !conversationId.trim()) return
    const key = draftStorageKey(userId, conversationId)
    await this.store.removeItem(key)
    const index = await this.readIndex()
    await this.writeIndex(index.filter((k) => k !== key))
  }

  async purgeAccount(userId: string): Promise<number> {
    if (!userId.trim()) return 0
    const prefix = `nilelink.mob026.draft.v1.${userId}.`
    const index = await this.readIndex()
    const owned = index.filter((k) => k.startsWith(prefix))
    const remaining = index.filter((k) => !k.startsWith(prefix))
    for (const key of owned) {
      await this.store.removeItem(key)
    }
    await this.writeIndex(remaining)
    return owned.length
  }
}

/**
 * Verifies active server membership on EVERY conversation open (`راجع صلاحية العضوية عند كل فتح`).
 * If the server responds `403` or `404`, IMMEDIATELY clears the local draft and returns ZERO
 * previous message text (MOB-026 AC #2)!
 */
export async function openConversationWithMembershipCheck(params: {
  userId: string
  conversationId: string
  fetchMessages: (conversationId: string) => Promise<Record<string, unknown>>
  draftStore?: ScopedChatDraftStore
}): Promise<ChatOpenOutcome> {
  try {
    const raw = await params.fetchMessages(params.conversationId)
    const page = parseChatMessagesResponse(raw)
    return { status: "authorized", page }
  } catch (error) {
    if (error instanceof NileLinkApiError) {
      if (error.code === "session_expired") {
        return { status: "session_expired" }
      }
      if (error.code === "not_found" || error.code === "forbidden") {
        let clearedDraft = false
        if (params.draftStore && params.userId) {
          await params.draftStore.clearDraft(params.userId, params.conversationId)
          clearedDraft = true
        }
        return { status: "membership_revoked", messages: [], clearedDraft }
      }
      return {
        status: "error",
        errorMessage: error.serverMessage ?? error.message,
        retryable: error.retryable,
      }
    }
    return {
      status: "error",
      errorMessage: error instanceof Error ? error.message : "Unable to load messages",
      retryable: true,
    }
  }
}

/**
 * Coordinates sending & retrying outgoing chat messages with a FIXED UUID v4 `clientMessageId`:
 * - Creates optimistic bubble immediately (`localStatus: "sending"`).
 * - On network/server failure, marks bubble `"failed"` preserving exact `clientMessageId`.
 * - `retryFailedMessage` re-submits with the EXACT SAME `clientMessageId` so server replay
 *   guarantees ZERO duplicate messages!
 */
export class ChatSendController {
  private readonly sendFn: (payload: {
    conversationId: string
    text: string
    clientMessageId: string
    replyTo?: string
  }) => Promise<{ message: Record<string, unknown>; replayed?: boolean }>

  constructor(
    sendFn: (payload: {
      conversationId: string
      text: string
      clientMessageId: string
      replyTo?: string
    }) => Promise<{ message: Record<string, unknown>; replayed?: boolean }>,
  ) {
    this.sendFn = sendFn
  }

  createOptimisticMessage(params: {
    conversationId: string
    sender: ChatParticipant
    text: string
    replyTo?: ChatReplyPreview | null
    existingClientMessageId?: string
  }): ChatMessageItem {
    const clientMessageId =
      params.existingClientMessageId && isValidUuid(params.existingClientMessageId)
        ? params.existingClientMessageId
        : generateClientMessageUuid()
    return {
      id: `local_${clientMessageId}`,
      conversationId: params.conversationId,
      senderId: params.sender.id,
      sender: params.sender,
      recipientIds: [],
      clientMessageId,
      text: params.text.trim(),
      sequence: 0,
      createdAt: new Date().toISOString(),
      isDeleted: false,
      replyTo: params.replyTo ?? null,
      attachment: null,
      localStatus: "sending",
      localError: null,
    }
  }

  async transmit(
    optimistic: ChatMessageItem,
  ): Promise<
    | { ok: true; message: ChatMessageItem; replayed: boolean }
    | { ok: false; failedMessage: ChatMessageItem; errorMessage: string }
  > {
    try {
      const res = await this.sendFn({
        conversationId: optimistic.conversationId,
        text: optimistic.text,
        clientMessageId: optimistic.clientMessageId,
        ...(optimistic.replyTo ? { replyTo: optimistic.replyTo.id } : {}),
      })
      const normalized = normalizeChatMessage(res.message)
      if (!normalized) {
        throw new Error("Invalid server message payload")
      }
      return { ok: true, message: normalized, replayed: res.replayed === true }
    } catch (error) {
      const errorMessage =
        error instanceof NileLinkApiError
          ? error.serverMessage ?? error.message
          : error instanceof Error
            ? error.message
            : "Message failed to send"
      return {
        ok: false,
        failedMessage: {
          ...optimistic,
          localStatus: "failed",
          localError: errorMessage,
        },
        errorMessage,
      }
    }
  }
}

export function createIsolatedWebPreviewConversations(locale: AppLocale): {
  conversations: ChatConversationSummary[]
  currentUserId: string
} {
  const ar = locale === "ar"
  const now = Date.now()
  return {
    currentUserId: "usr_prev_customer_a",
    conversations: [
      {
        id: "conv_prev_ops_1",
        kind: "direct",
        title: ar ? "أحمد محمود · عمليات الشحن" : "Ahmed Mahmoud · Operations",
        members: [
          {
            id: "usr_prev_customer_a",
            name: ar ? "معاذ الزناتي" : "Moaz El-Zanaty",
            username: "zanaty",
            role: "customer_admin",
            status: "active",
          },
          {
            id: "usr_prev_staff_ops",
            name: ar ? "أحمد محمود · عمليات الشحن" : "Ahmed Mahmoud · Operations",
            username: "ahmed.ops",
            role: "staff",
            status: "active",
          },
        ],
        ownerId: "usr_prev_staff_ops",
        unread: 2,
        lastMessage: ar
          ? "تم تأكيد رقم UCR للشحنة NL20260041-1 ومراجعة B/L #MSCU8492014 بنجاح."
          : "UCR confirmed for shipment NL20260041-1 and B/L #MSCU8492014 verified.",
        lastSenderId: "usr_prev_staff_ops",
        updatedAt: new Date(now - 6 * 60_000).toISOString(),
        lastSequence: 14,
        canManage: false,
      },
      {
        id: "conv_prev_customs_2",
        kind: "direct",
        title: ar ? "سارة حسن · التخليص الجمركي" : "Sara Hassan · Customs Clearance",
        members: [
          {
            id: "usr_prev_customer_a",
            name: ar ? "معاذ الزناتي" : "Moaz El-Zanaty",
            username: "zanaty",
            role: "customer_admin",
            status: "active",
          },
          {
            id: "usr_prev_staff_customs",
            name: ar ? "سارة حسن · التخليص الجمركي" : "Sara Hassan · Customs Clearance",
            username: "sara.customs",
            role: "staff",
            status: "active",
          },
        ],
        ownerId: "usr_prev_staff_customs",
        unread: 0,
        lastMessage: "Commercial Invoice & Packing List approved — Damietta port release scheduled.",
        lastSenderId: "usr_prev_staff_customs",
        updatedAt: new Date(now - 3 * 3600_000).toISOString(),
        lastSequence: 8,
        canManage: false,
      },
      {
        id: "conv_prev_billing_3",
        kind: "direct",
        title: ar ? "كريم عادل · الحسابات والفواتير" : "Karim Adel · Billing Support",
        members: [
          {
            id: "usr_prev_customer_a",
            name: ar ? "معاذ الزناتي" : "Moaz El-Zanaty",
            username: "zanaty",
            role: "customer_admin",
            status: "active",
          },
          {
            id: "usr_prev_staff_billing",
            name: ar ? "كريم عادل · الحسابات والفواتير" : "Karim Adel · Billing Support",
            username: "karim.billing",
            role: "staff",
            status: "active",
          },
        ],
        ownerId: "usr_prev_staff_billing",
        unread: 0,
        lastMessage: ar
          ? "تم تسجيل الدفعة الجزئية للفاتورة INV-2026-0041 وإرسال الإيصال."
          : "Partial payment recorded for INV-2026-0041 and receipt attached.",
        lastSenderId: "usr_prev_staff_billing",
        updatedAt: new Date(now - 26 * 3600_000).toISOString(),
        lastSequence: 5,
        canManage: false,
      },
    ],
  }
}

export function createIsolatedWebPreviewThreadMessages(
  conversationId: string,
  locale: AppLocale,
): {
  initialPage: ChatMessagesPageResult
  olderPage: ChatMessageItem[]
} {
  const ar = locale === "ar"
  const now = Date.now()
  const customer: ChatParticipant = {
    id: "usr_prev_customer_a",
    name: ar ? "معاذ الزناتي" : "Moaz El-Zanaty",
    username: "zanaty",
    role: "customer_admin",
    status: "active",
  }
  const staffUser: ChatParticipant = {
    id: "usr_prev_staff_ops",
    name: ar ? "أحمد محمود · عمليات الشحن" : "Ahmed Mahmoud · Operations",
    username: "ahmed.ops",
    role: "staff",
    status: "active",
  }

  const olderPage: ChatMessageItem[] = [
    {
      id: "msg_prev_9",
      conversationId,
      senderId: staffUser.id,
      sender: staffUser,
      recipientIds: [customer.id],
      clientMessageId: "11111111-1111-4111-8111-111111111109",
      text: ar
        ? "مرحبًا أستاذ معاذ، تم فتح ملف الطلب NL20260041-1 بنجاح وبدأنا حجز الحاوية 40ft HC."
        : "Hello Moaz, request NL20260041-1 has been opened and we started booking the 40ft HC container.",
      sequence: 9,
      createdAt: new Date(now - 2 * 86400_000).toISOString(),
      isDeleted: false,
      replyTo: null,
      attachment: null,
    },
    {
      id: "msg_prev_10",
      conversationId,
      senderId: customer.id,
      sender: customer,
      recipientIds: [staffUser.id],
      clientMessageId: "11111111-1111-4111-8111-111111111110",
      text: "Great! Please confirm the ACID / UCR number once issued by NAFEZA.",
      sequence: 10,
      createdAt: new Date(now - 2 * 86400_000 + 600_000).toISOString(),
      isDeleted: false,
      replyTo: null,
      attachment: null,
    },
  ]

  const recent: ChatMessageItem[] = [
    {
      id: "msg_prev_11",
      conversationId,
      senderId: staffUser.id,
      sender: staffUser,
      recipientIds: [customer.id],
      clientMessageId: "11111111-1111-4111-8111-111111111111",
      text: ar
        ? "تم استلام بوليصة الشحن البحري B/L #MSCU8492014 من المورد في Shanghai وجارٍ مطابقة الوزن."
        : "Received Master B/L #MSCU8492014 from supplier in Shanghai; verifying gross weight now.",
      sequence: 11,
      createdAt: new Date(now - 90 * 60_000).toISOString(),
      isDeleted: false,
      replyTo: null,
      attachment: null,
    },
    {
      id: "msg_prev_12",
      conversationId,
      senderId: customer.id,
      sender: customer,
      recipientIds: [staffUser.id],
      clientMessageId: "11111111-1111-4111-8111-111111111112",
      text: ar
        ? "ممتاز، رفعت قائمة التعبئة المعدلة للطلب NL20260041-1 عبر التطبيق — هل وصلتكم واضحة؟"
        : "Great, I uploaded the revised Packing List for NL20260041-1 via mobile — is it legible?",
      sequence: 12,
      createdAt: new Date(now - 42 * 60_000).toISOString(),
      isDeleted: false,
      replyTo: {
        id: "msg_prev_11",
        name: staffUser.name,
        text: ar
          ? "تم استلام بوليصة الشحن البحري B/L #MSCU8492014"
          : "Received Master B/L #MSCU8492014",
      },
      attachment: null,
    },
    {
      id: "msg_prev_13",
      conversationId,
      senderId: staffUser.id,
      sender: staffUser,
      recipientIds: [customer.id],
      clientMessageId: "11111111-1111-4111-8111-111111111113",
      text: "Confirmed — Packing List matches Commercial Invoice #INV-SH-9920.",
      sequence: 13,
      createdAt: new Date(now - 14 * 60_000).toISOString(),
      isDeleted: false,
      replyTo: null,
      attachment: null,
    },
    {
      id: "msg_prev_14",
      conversationId,
      senderId: staffUser.id,
      sender: staffUser,
      recipientIds: [customer.id],
      clientMessageId: "11111111-1111-4111-8111-111111111114",
      text: ar
        ? "تم تأكيد رقم UCR للشحنة NL20260041-1 ومراجعة B/L #MSCU8492014 بنجاح."
        : "UCR confirmed for shipment NL20260041-1 and B/L #MSCU8492014 verified.",
      sequence: 14,
      createdAt: new Date(now - 6 * 60_000).toISOString(),
      isDeleted: false,
      replyTo: null,
      attachment: null,
    },
  ]

  return {
    initialPage: {
      messages: recent,
      serverTime: new Date(now).toISOString(),
      lastSequence: 14,
      hasMore: true,
      readBy: [
        { userId: staffUser.id, sequence: 14, deliveredSequence: 14 },
        { userId: customer.id, sequence: 12, deliveredSequence: 14 },
      ],
    },
    olderPage,
  }
}
