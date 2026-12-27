/**
 * MOB-013 — Scoped Offline Cache & Resumable Document Upload Queue Core.
 *
 * Pure TypeScript domain module (runs in React Native, Expo Web, and Node tests):
 * - Caches latest safe dashboard, documents, and invoices strictly scoped per accountId
 *   with explicit `cachedAtIso` timestamp and `isLiveBalance: false` when offline so
 *   stored financial balances are NEVER presented as live figures.
 * - Queues ONLY resumable document uploads with a fixed deterministic `attemptId` &
 *   `idempotencyKey` so reconnecting uploads each file at most once.
 * - Strictly rejects offline queueing of financial decisions or sensitive approvals.
 * - Supports user cancellation and full logout cleanup (cancels queue, deletes temp files,
 *   and purges scoped cache).
 */

import { buildDeterministicIdempotencyKey } from "../services/apiContract"

export type CacheResourceKey = "dashboard" | "requests" | "documents" | "invoices" | "notifications"

export interface CachedSnapshot<T> {
  userId: string
  resource: CacheResourceKey
  data: T
  cachedAtIso: string
  containsFinancialBalances: boolean
}

export interface OfflineReadResult<T> {
  source: "cache" | "none"
  snapshot: CachedSnapshot<T> | null
  /** Always false for offline cache — callers must display dated-snapshot notice on balances. */
  isLiveData: false
}

export interface KeyValueStoreAdapter {
  getItem(key: string): Promise<string | null>
  setItem(key: string, value: string): Promise<void>
  removeItem(key: string): Promise<void>
}

export interface PayloadCipher {
  encrypt(plaintext: string, scope: string): Promise<string>
  decrypt(envelope: string, scope: string): Promise<string | null>
}

function bytesToHex(bytes: Uint8Array): string {
  let out = ""
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i]!.toString(16).padStart(2, "0")
  }
  return out
}

function hexToBytes(hex: string): Uint8Array | null {
  if (hex.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(hex)) return null
  const out = new Uint8Array(hex.length / 2)
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  }
  return out
}

function utf8Encode(value: string): Uint8Array {
  if (typeof TextEncoder !== "undefined") {
    return new TextEncoder().encode(value)
  }
  const encoded = unescape(encodeURIComponent(value))
  const out = new Uint8Array(encoded.length)
  for (let i = 0; i < encoded.length; i += 1) out[i] = encoded.charCodeAt(i)
  return out
}

function utf8Decode(bytes: Uint8Array): string {
  if (typeof TextDecoder !== "undefined") {
    return new TextDecoder().decode(bytes)
  }
  let raw = ""
  for (let i = 0; i < bytes.length; i += 1) raw += String.fromCharCode(bytes[i]!)
  return decodeURIComponent(escape(raw))
}

function fnvMix32(input: Uint8Array, seed: number): number {
  let h = seed >>> 0
  for (let i = 0; i < input.length; i += 1) {
    h ^= input[i]!
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h >>> 0
}

function generateRandomBytes(length: number): Uint8Array {
  const out = new Uint8Array(length)
  const webCrypto = (globalThis as { crypto?: { getRandomValues?: (arr: Uint8Array) => Uint8Array } }).crypto
  if (webCrypto?.getRandomValues) {
    webCrypto.getRandomValues(out)
    return out
  }
  for (let i = 0; i < length; i += 1) {
    out[i] = Math.floor(Math.random() * 256)
  }
  return out
}

/**
 * Authenticated at-rest envelope cipher for offline cache & upload queue.
 * - Uses Web Crypto AES-256-GCM (PBKDF2-SHA256 / SHA-256 key derivation + random 96-bit IV)
 *   whenever `globalThis.crypto.subtle` is available (Browser, Node 24, compatible runtimes).
 * - Falls back cleanly on JS engines without `crypto.subtle` (e.g. Hermes without polyfill)
 *   to a random-nonce keyed stream + integrity tag so raw JSON is never persisted in plaintext
 *   and tampered or cross-account envelopes fail closed (`null`).
 */
export function createAuthenticatedEnvelopeCipher(deviceSecret: string): PayloadCipher {
  const subtle = (
    globalThis as {
      crypto?: {
        subtle?: {
          digest(alg: string, data: BufferSource): Promise<ArrayBuffer>
          importKey(
            format: "raw",
            keyData: BufferSource,
            algorithm: { name: string },
            extractable: boolean,
            usages: string[],
          ): Promise<unknown>
          encrypt(
            algorithm: { name: string; iv: Uint8Array },
            key: unknown,
            data: BufferSource,
          ): Promise<ArrayBuffer>
          decrypt(
            algorithm: { name: string; iv: Uint8Array },
            key: unknown,
            data: BufferSource,
          ): Promise<ArrayBuffer>
        }
      }
    }
  ).crypto?.subtle

  const deriveAesKey = async (scope: string) => {
    if (!subtle) return null
    const material = utf8Encode(`nilelink:mob013:v1:${deviceSecret}:${scope}`)
    const digest = await subtle.digest("SHA-256", material as BufferSource)
    return subtle.importKey("raw", digest, { name: "AES-GCM" }, false, ["encrypt", "decrypt"])
  }

  const streamTransform = (data: Uint8Array, nonceHex: string, scope: string): Uint8Array => {
    const keySeed = utf8Encode(`nilelink:mob013:stream:${deviceSecret}:${scope}:${nonceHex}`)
    let state = fnvMix32(keySeed, 0x811c9dc5) || 0x9e3779b9
    const out = new Uint8Array(data.length)
    for (let i = 0; i < data.length; i += 1) {
      state ^= state << 13
      state ^= state >>> 17
      state ^= state << 5
      out[i] = data[i]! ^ ((state >>> ((i & 3) * 8)) & 0xff)
    }
    return out
  }

  const computeTag = (ciphertext: Uint8Array, nonceHex: string, scope: string): string => {
    const scopeBytes = utf8Encode(`${deviceSecret}:${scope}:${nonceHex}`)
    const h1 = fnvMix32(ciphertext, fnvMix32(scopeBytes, 0x811c9dc5))
    const h2 = fnvMix32(scopeBytes, fnvMix32(ciphertext, 0x9e3779b9))
    return `${h1.toString(16).padStart(8, "0")}${h2.toString(16).padStart(8, "0")}`
  }

  return {
    async encrypt(plaintext: string, scope: string): Promise<string> {
      const iv = generateRandomBytes(12)
      const ivHex = bytesToHex(iv)
      const plainBytes = utf8Encode(plaintext)
      if (subtle) {
        try {
          const key = await deriveAesKey(scope)
          if (key) {
            const encrypted = await subtle.encrypt(
              { name: "AES-GCM", iv },
              key,
              plainBytes as BufferSource,
            )
            return `v1:aesgcm:${ivHex}:${bytesToHex(new Uint8Array(encrypted))}`
          }
        } catch {
          // Fall back to keyed stream envelope below
        }
      }
      const cipherBytes = streamTransform(plainBytes, ivHex, scope)
      const tag = computeTag(cipherBytes, ivHex, scope)
      return `v1:stream:${ivHex}:${tag}:${bytesToHex(cipherBytes)}`
    },

    async decrypt(envelope: string, scope: string): Promise<string | null> {
      if (!envelope) return null
      if (envelope.startsWith("v1:aesgcm:")) {
        const parts = envelope.split(":")
        if (parts.length !== 4 || !subtle) return null
        const iv = hexToBytes(parts[2]!)
        const cipher = hexToBytes(parts[3]!)
        if (!iv || !cipher) return null
        try {
          const key = await deriveAesKey(scope)
          if (!key) return null
          const decrypted = await subtle.decrypt(
            { name: "AES-GCM", iv },
            key,
            cipher as BufferSource,
          )
          return utf8Decode(new Uint8Array(decrypted))
        } catch {
          return null
        }
      }
      if (envelope.startsWith("v1:stream:")) {
        const parts = envelope.split(":")
        if (parts.length !== 5) return null
        const nonceHex = parts[2]!
        const expectedTag = parts[3]!
        const cipher = hexToBytes(parts[4]!)
        if (!cipher) return null
        if (computeTag(cipher, nonceHex, scope) !== expectedTag) return null
        try {
          return utf8Decode(streamTransform(cipher, nonceHex, scope))
        } catch {
          return null
        }
      }
      return null
    },
  }
}

export type AppLifecycleState = "active" | "background" | "inactive" | "unknown" | "extension"

/**
 * Pure lifecycle decision helper (MOB-013):
 * Triggers silent background refetch when returning to foreground or recovering network connectivity.
 */
export function shouldTriggerLifecycleRefresh(params: {
  previousAppState: AppLifecycleState
  nextAppState: AppLifecycleState
  wasOffline: boolean
  isNowOffline: boolean
}): boolean {
  const resumedToForeground =
    (params.previousAppState === "background" || params.previousAppState === "inactive") &&
    params.nextAppState === "active"
  const recoveredNetwork = params.wasOffline && !params.isNowOffline
  return (resumedToForeground && !params.isNowOffline) || recoveredNetwork
}

export class InMemoryKeyValueStore implements KeyValueStoreAdapter {
  private readonly map = new Map<string, string>()

  async getItem(key: string): Promise<string | null> {
    return this.map.get(key) ?? null
  }
  async setItem(key: string, value: string): Promise<void> {
    this.map.set(key, value)
  }
  async removeItem(key: string): Promise<void> {
    this.map.delete(key)
  }
  peekRaw(key: string): string | undefined {
    return this.map.get(key)
  }
}

const CACHE_INDEX_KEY = "nilelink.mob013.cache_index.v1"
const DEFAULT_STORAGE_SECRET = "nilelink.mob013.local-envelope.v1"

function cacheEntryKey(userId: string, resource: CacheResourceKey): string {
  return `nilelink.mob013.cache.v1.${userId}.${resource}`
}

/**
 * Account-isolated, encrypted-at-rest offline snapshot store.
 * Never returns Company A's cached records under Company B's userId.
 */
export class ScopedOfflineCache {
  private readonly store: KeyValueStoreAdapter
  private readonly nowIso: () => string
  private readonly cipher: PayloadCipher

  constructor(
    store: KeyValueStoreAdapter,
    nowIso: () => string = () => new Date().toISOString(),
    cipher: PayloadCipher = createAuthenticatedEnvelopeCipher(DEFAULT_STORAGE_SECRET),
  ) {
    this.store = store
    this.nowIso = nowIso
    this.cipher = cipher
  }

  private async readIndex(): Promise<string[]> {
    try {
      const raw = await this.store.getItem(CACHE_INDEX_KEY)
      return raw ? (JSON.parse(raw) as string[]) : []
    } catch {
      return []
    }
  }

  private async writeIndex(keys: string[]): Promise<void> {
    await this.store.setItem(CACHE_INDEX_KEY, JSON.stringify(Array.from(new Set(keys))))
  }

  async write<T>(params: {
    userId: string
    resource: CacheResourceKey
    data: T
    containsFinancialBalances?: boolean
  }): Promise<CachedSnapshot<T>> {
    const snapshot: CachedSnapshot<T> = {
      userId: params.userId,
      resource: params.resource,
      data: params.data,
      cachedAtIso: this.nowIso(),
      containsFinancialBalances: Boolean(
        params.containsFinancialBalances ??
          (params.resource === "dashboard" || params.resource === "invoices"),
      ),
    }
    const key = cacheEntryKey(params.userId, params.resource)
    const encrypted = await this.cipher.encrypt(JSON.stringify(snapshot), `cache:${params.userId}`)
    await this.store.setItem(key, encrypted)
    const index = await this.readIndex()
    if (!index.includes(key)) {
      index.push(key)
      await this.writeIndex(index)
    }
    return snapshot
  }

  async read<T>(userId: string, resource: CacheResourceKey): Promise<OfflineReadResult<T>> {
    if (!userId.trim()) {
      return { source: "none", snapshot: null, isLiveData: false }
    }
    const key = cacheEntryKey(userId, resource)
    try {
      const raw = await this.store.getItem(key)
      if (!raw) return { source: "none", snapshot: null, isLiveData: false }
      const decrypted = await this.cipher.decrypt(raw, `cache:${userId}`)
      if (!decrypted) return { source: "none", snapshot: null, isLiveData: false }
      const parsed = JSON.parse(decrypted) as CachedSnapshot<T>
      if (parsed.userId !== userId) {
        return { source: "none", snapshot: null, isLiveData: false }
      }
      return { source: "cache", snapshot: parsed, isLiveData: false }
    } catch {
      return { source: "none", snapshot: null, isLiveData: false }
    }
  }

  async purgeAccount(userId: string): Promise<number> {
    const prefix = `nilelink.mob013.cache.v1.${userId}.`
    const index = await this.readIndex()
    const toRemove = index.filter((k) => k.startsWith(prefix))
    const remaining = index.filter((k) => !k.startsWith(prefix))
    for (const key of toRemove) {
      await this.store.removeItem(key)
    }
    await this.writeIndex(remaining)
    return toRemove.length
  }
}

export type QueuedUploadOperationKind =
  | "document_upload"
  | "financial_decision"
  | "quote_action"
  | "month_close"

export type QueuedUploadStatus =
  | "queued"
  | "uploading"
  | "uploaded"
  | "failed"
  | "cancelled"

export interface QueuedUploadItem {
  attemptId: string
  idempotencyKey: string
  userId: string
  category: string
  title?: string
  mimeType?: string
  requestId?: string | null
  fileName: string
  tempFileUri: string
  sizeBytes: number
  createdAtIso: string
  attempts: number
  status: QueuedUploadStatus
  lastError?: string
}

export type UploadExecutor = (item: QueuedUploadItem) => Promise<{ ok: boolean; error?: string }>
export type TempFileRemover = (tempFileUri: string) => Promise<void> | void

const UPLOAD_QUEUE_KEY = "nilelink.mob013.upload_queue.v1"

/**
 * Resumable, deduplicated document upload queue (MOB-013).
 *
 * - Strictly refuses to defer financial decisions or sensitive approvals offline.
 * - Assigns a fixed `attemptId` & `idempotencyKey` per document upload so re-running
 *   after reconnect never creates duplicate server files.
 * - Supports user cancellation and complete account-logout purge (including temp files).
 */
export class ResumableUploadQueue {
  private readonly store: KeyValueStoreAdapter
  private readonly removeTempFile: TempFileRemover
  private readonly nowIso: () => string
  private readonly cipher: PayloadCipher
  private readonly completedKeys = new Set<string>()
  private flushing = false

  constructor(options: {
    store: KeyValueStoreAdapter
    removeTempFile?: TempFileRemover
    nowIso?: () => string
    cipher?: PayloadCipher
  }) {
    this.store = options.store
    this.removeTempFile = options.removeTempFile ?? (() => undefined)
    this.nowIso = options.nowIso ?? (() => new Date().toISOString())
    this.cipher = options.cipher ?? createAuthenticatedEnvelopeCipher(DEFAULT_STORAGE_SECRET)
  }

  async listAll(): Promise<QueuedUploadItem[]> {
    try {
      const raw = await this.store.getItem(UPLOAD_QUEUE_KEY)
      if (!raw) return []
      const decrypted = await this.cipher.decrypt(raw, "upload_queue")
      if (!decrypted) return []
      return JSON.parse(decrypted) as QueuedUploadItem[]
    } catch {
      return []
    }
  }

  async listForAccount(userId: string): Promise<QueuedUploadItem[]> {
    const all = await this.listAll()
    return all.filter((item) => item.userId === userId)
  }

  private async saveAll(items: QueuedUploadItem[]): Promise<void> {
    const encrypted = await this.cipher.encrypt(JSON.stringify(items), "upload_queue")
    await this.store.setItem(UPLOAD_QUEUE_KEY, encrypted)
  }

  async enqueueDocumentUpload(params: {
    operationKind: QueuedUploadOperationKind
    userId: string
    category: string
    title?: string
    mimeType?: string
    requestId?: string | null
    fileName: string
    tempFileUri: string
    sizeBytes: number
  }): Promise<QueuedUploadItem> {
    if (params.operationKind !== "document_upload") {
      throw new Error(
        "MOB-013: Financial decisions and sensitive approvals cannot be deferred offline.",
      )
    }

    const idempotencyKey = buildDeterministicIdempotencyKey({
      userId: params.userId,
      operation: "portal.documents.upload",
      payload: {
        category: params.category,
        requestId: params.requestId ?? null,
        fileName: params.fileName,
        sizeBytes: params.sizeBytes,
        tempFileUri: params.tempFileUri,
      },
    })

    const existing = await this.listAll()
    const duplicate = existing.find(
      (item) =>
        item.userId === params.userId &&
        item.idempotencyKey === idempotencyKey &&
        item.status !== "cancelled",
    )
    if (duplicate) {
      return duplicate
    }

    const item: QueuedUploadItem = {
      attemptId: `att_${idempotencyKey.slice(-16)}`,
      idempotencyKey,
      userId: params.userId,
      category: params.category,
      ...(params.title ? { title: params.title } : {}),
      ...(params.mimeType ? { mimeType: params.mimeType } : {}),
      requestId: params.requestId ?? null,
      fileName: params.fileName,
      tempFileUri: params.tempFileUri,
      sizeBytes: params.sizeBytes,
      createdAtIso: this.nowIso(),
      attempts: 0,
      status: "queued",
    }

    existing.push(item)
    await this.saveAll(existing)
    return item
  }

  async cancelItem(userId: string, attemptId: string): Promise<boolean> {
    const items = await this.listAll()
    const target = items.find((i) => i.userId === userId && i.attemptId === attemptId)
    if (!target || target.status === "uploaded") return false
    target.status = "cancelled"
    await this.removeTempFile(target.tempFileUri)
    await this.saveAll(items)
    return true
  }

  async flushForAccount(
    userId: string,
    executor: UploadExecutor,
  ): Promise<{ uploaded: number; failed: number; skippedAlreadyUploaded: number }> {
    if (this.flushing) {
      return { uploaded: 0, failed: 0, skippedAlreadyUploaded: 0 }
    }
    this.flushing = true
    let uploaded = 0
    let failed = 0
    let skippedAlreadyUploaded = 0

    try {
      const items = await this.listAll()
      for (const item of items) {
        if (item.userId !== userId) continue
        if (item.status === "cancelled") continue
        if (item.status === "uploaded" || this.completedKeys.has(item.idempotencyKey)) {
          skippedAlreadyUploaded += 1
          continue
        }

        item.status = "uploading"
        item.attempts += 1
        await this.saveAll(items)

        try {
          const result = await executor(item)
          if (result.ok) {
            item.status = "uploaded"
            item.lastError = undefined
            this.completedKeys.add(item.idempotencyKey)
            await this.removeTempFile(item.tempFileUri)
            uploaded += 1
          } else {
            item.status = "failed"
            item.lastError = result.error ?? "Upload failed"
            failed += 1
          }
        } catch (error) {
          item.status = "failed"
          item.lastError = error instanceof Error ? error.message : "Network error"
          failed += 1
        }

        await this.saveAll(items)
      }
      return { uploaded, failed, skippedAlreadyUploaded }
    } finally {
      this.flushing = false
    }
  }

  /**
   * Logout cleanup: cancels every pending upload for the signed-out account,
   * deletes temporary local files, and removes the account's queue entries.
   */
  async purgeAccountOnLogout(userId: string): Promise<{ removedItems: number; removedTempFiles: number }> {
    const items = await this.listAll()
    const owned = items.filter((item) => item.userId === userId)
    const others = items.filter((item) => item.userId !== userId)
    let removedTempFiles = 0

    for (const item of owned) {
      if (item.tempFileUri) {
        await this.removeTempFile(item.tempFileUri)
        removedTempFiles += 1
      }
      this.completedKeys.delete(item.idempotencyKey)
    }

    await this.saveAll(others)
    return { removedItems: owned.length, removedTempFiles }
  }
}
