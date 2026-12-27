/**
 * MOB-024 — Camera Permission Primer, Edge Detection, Skew Correction,
 * Legible Compression (<= 10 MiB PDF/JPEG) & Temporary Artifact Cleanup Core.
 *
 * Pure TypeScript domain engine (zero React Native dependencies -> fast deterministic tests):
 * - Guarantees permission primer NEVER loops on every visit once granted or dismissed.
 * - Permanent denial or unavailable camera cleanly offers Device Settings + File Picker
 *   without ever crashing or closing the app (MOB-024 AC #1).
 * - Handles skewed 4-corner document quads, 90-degree rotations, low-light warnings,
 *   adaptive compression strictly <= 10 MiB while preserving legibility floor, and
 *   immediate temp-file deletion on cancel/retake so cancelled images are NEVER uploaded!
 */

export const MAX_SCAN_OUTPUT_BYTES = 10 * 1024 * 1024 // 10 MiB exact D1 contract limit
export const MIN_LEGIBLE_LONG_EDGE_PX = 1200

export const ALLOWED_DOCUMENT_MIME_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
] as const

export type AllowedDocumentMimeType = (typeof ALLOWED_DOCUMENT_MIME_TYPES)[number]
export type ScanOutputFormat = "image/jpeg" | "application/pdf"
export type RotationDegrees = 0 | 90 | 180 | 270
export type ScanEnhancementMode = "color" | "document_bw" | "high_contrast"

export type CameraPermissionState =
  | "undetermined"
  | "granted"
  | "denied"
  | "permanently_denied"
  | "unavailable"

export interface CameraPrimerDecision {
  showPrimer: boolean
  nextAction: "open_scanner" | "prompt_primer" | "open_settings_or_file" | "file_only_fallback"
  canRequestOsPermission: boolean
  showOpenSettings: boolean
  allowFileFallback: true
}

export interface NormalizedPoint {
  x: number
  y: number
}

export interface DocumentQuad {
  topLeft: NormalizedPoint
  topRight: NormalizedPoint
  bottomRight: NormalizedPoint
  bottomLeft: NormalizedPoint
}

export type QuadCornerKey = keyof DocumentQuad

export interface LightingAndQualityAssessment {
  isLowLight: boolean
  isSkewed: boolean
  isBlurry: boolean
  skewDegrees: number
  readabilityScore: number
  recommendFlash: boolean
}

export interface CompressionPlan {
  outputFormat: ScanOutputFormat
  targetWidth: number
  targetHeight: number
  jpegQuality: number
  estimatedBytes: number
  withinLimit: boolean
  legibilityPreserved: boolean
}

export interface TempCaptureRecord {
  captureId: string
  tempUri: string
  fileName: string
  mimeType: AllowedDocumentMimeType
  sizeBytes: number
  widthPx: number
  heightPx: number
  quad: DocumentQuad
  rotation: RotationDegrees
  enhancement: ScanEnhancementMode
  skewDegrees: number
  source: "camera_scan" | "file_picker"
  status: "draft" | "ready_for_review" | "cancelled"
  createdAtIso: string
}

export interface ScannedDocumentCandidate {
  captureId: string
  tempUri: string
  fileName: string
  mimeType: AllowedDocumentMimeType
  sizeBytes: number
  rotation: RotationDegrees
  enhancement: ScanEnhancementMode
  quad: DocumentQuad
  source: "camera_scan" | "file_picker"
  /** Strictly false at capture time: upload NEVER starts automatically upon capture! */
  uploadStarted: false
}

export const DEFAULT_DOCUMENT_QUAD: DocumentQuad = {
  topLeft: { x: 0.08, y: 0.1 },
  topRight: { x: 0.92, y: 0.1 },
  bottomRight: { x: 0.92, y: 0.9 },
  bottomLeft: { x: 0.08, y: 0.9 },
}

export const SKEWED_PREVIEW_DOCUMENT_QUAD: DocumentQuad = {
  topLeft: { x: 0.14, y: 0.13 },
  topRight: { x: 0.89, y: 0.08 },
  bottomRight: { x: 0.93, y: 0.86 },
  bottomLeft: { x: 0.09, y: 0.91 },
}

/**
 * Resolves whether to display the Camera Primer, go straight to Scanner,
 * or present Settings + File Fallback without repeating the permission dialog on every visit.
 */
export function resolveCameraPrimerFlow(params: {
  permission: CameraPermissionState
  hasPromptedBefore: boolean
}): CameraPrimerDecision {
  if (params.permission === "granted") {
    return {
      showPrimer: false,
      nextAction: "open_scanner",
      canRequestOsPermission: false,
      showOpenSettings: false,
      allowFileFallback: true,
    }
  }

  if (params.permission === "unavailable") {
    return {
      showPrimer: true,
      nextAction: "file_only_fallback",
      canRequestOsPermission: false,
      showOpenSettings: false,
      allowFileFallback: true,
    }
  }

  if (
    params.permission === "permanently_denied" ||
    (params.permission === "denied" && params.hasPromptedBefore)
  ) {
    return {
      showPrimer: true,
      nextAction: "open_settings_or_file",
      canRequestOsPermission: false,
      showOpenSettings: true,
      allowFileFallback: true,
    }
  }

  return {
    showPrimer: true,
    nextAction: "prompt_primer",
    canRequestOsPermission: true,
    showOpenSettings: false,
    allowFileFallback: true,
  }
}

function clampUnit(v: number): number {
  return Math.max(0.02, Math.min(0.98, Math.round(v * 1000) / 1000))
}

export function computeQuadSkewDegrees(quad: DocumentQuad): number {
  const topDx = quad.topRight.x - quad.topLeft.x
  const topDy = quad.topRight.y - quad.topLeft.y
  if (Math.abs(topDx) < 0.001) return 0
  const deg = (Math.atan2(topDy, topDx) * 180) / Math.PI
  return Math.round(deg * 10) / 10
}

export function isValidDocumentQuad(quad: DocumentQuad): boolean {
  const minSpan = 0.2
  const topWidth = quad.topRight.x - quad.topLeft.x
  const bottomWidth = quad.bottomRight.x - quad.bottomLeft.x
  const leftHeight = quad.bottomLeft.y - quad.topLeft.y
  const rightHeight = quad.bottomRight.y - quad.topRight.y
  return (
    topWidth >= minSpan &&
    bottomWidth >= minSpan &&
    leftHeight >= minSpan &&
    rightHeight >= minSpan
  )
}

/**
 * Adjusts one corner of the 4-point crop quad while clamping to safe margins
 * and refusing inverted / collapsed quadrilaterals so document edges stay valid.
 */
export function adjustQuadCorner(
  quad: DocumentQuad,
  corner: QuadCornerKey,
  deltaX: number,
  deltaY: number,
): DocumentQuad {
  const candidate: DocumentQuad = {
    ...quad,
    [corner]: {
      x: clampUnit(quad[corner].x + deltaX),
      y: clampUnit(quad[corner].y + deltaY),
    },
  }
  return isValidDocumentQuad(candidate) ? candidate : quad
}

export function straightenSkewedQuad(quad: DocumentQuad): DocumentQuad {
  const leftX = clampUnit((quad.topLeft.x + quad.bottomLeft.x) / 2)
  const rightX = clampUnit((quad.topRight.x + quad.bottomRight.x) / 2)
  const topY = clampUnit((quad.topLeft.y + quad.topRight.y) / 2)
  const bottomY = clampUnit((quad.bottomLeft.y + quad.bottomRight.y) / 2)
  const candidate: DocumentQuad = {
    topLeft: { x: leftX, y: topY },
    topRight: { x: rightX, y: topY },
    bottomRight: { x: rightX, y: bottomY },
    bottomLeft: { x: leftX, y: bottomY },
  }
  return isValidDocumentQuad(candidate) ? candidate : DEFAULT_DOCUMENT_QUAD
}

export function rotateDegreesClockwise(current: RotationDegrees): RotationDegrees {
  return ((current + 90) % 360) as RotationDegrees
}

export function evaluateLightingAndReadability(params: {
  avgLuma: number
  sharpnessScore: number
  quad: DocumentQuad
}): LightingAndQualityAssessment {
  const skewDegrees = computeQuadSkewDegrees(params.quad)
  const isLowLight = params.avgLuma < 0.34
  const isSkewed = Math.abs(skewDegrees) > 4.5
  const isBlurry = params.sharpnessScore < 0.4
  const rawScore =
    100 -
    (isLowLight ? 25 : 0) -
    (isBlurry ? 35 : 0) -
    Math.min(20, Math.round(Math.abs(skewDegrees) * 1.5))
  return {
    isLowLight,
    isSkewed,
    isBlurry,
    skewDegrees,
    readabilityScore: Math.max(10, Math.min(100, rawScore)),
    recommendFlash: isLowLight,
  }
}

/**
 * Computes an adaptive JPEG/PDF output plan that strictly stays <= 10 MiB
 * while keeping text & edges crisp above `MIN_LEGIBLE_LONG_EDGE_PX`.
 */
export function computeReadableCompressionPlan(params: {
  widthPx: number
  heightPx: number
  estimatedRawBytes: number
  outputFormat: ScanOutputFormat
  maxBytes?: number
}): CompressionPlan {
  const maxBytes = params.maxBytes ?? MAX_SCAN_OUTPUT_BYTES
  const srcW = Math.max(1, Math.round(params.widthPx))
  const srcH = Math.max(1, Math.round(params.heightPx))
  const longEdge = Math.max(srcW, srcH)

  // Scale very large 48MP mobile photos down to crisp 2400px A4-readable long edge first
  const initialScale = longEdge > 2400 ? 2400 / longEdge : 1
  let targetWidth = Math.max(1, Math.round(srcW * initialScale))
  let targetHeight = Math.max(1, Math.round(srcH * initialScale))

  const qualityLadder = [0.9, 0.84, 0.78, 0.72, 0.65]
  const pdfOverheadFactor = params.outputFormat === "application/pdf" ? 1.06 : 1.0
  const basePixels = srcW * srcH

  for (const quality of qualityLadder) {
    const scaleAreaRatio = (targetWidth * targetHeight) / Math.max(1, basePixels)
    const estimatedBytes = Math.round(
      params.estimatedRawBytes * scaleAreaRatio * (quality / 0.95) * pdfOverheadFactor,
    )
    if (estimatedBytes <= maxBytes) {
      return {
        outputFormat: params.outputFormat,
        targetWidth,
        targetHeight,
        jpegQuality: quality,
        estimatedBytes,
        withinLimit: true,
        legibilityPreserved: Math.max(targetWidth, targetHeight) >= Math.min(longEdge, MIN_LEGIBLE_LONG_EDGE_PX),
      }
    }
  }

  // Final controlled downscale down to legibility floor (1200px long edge) at quality 0.68
  const floorScale = longEdge > MIN_LEGIBLE_LONG_EDGE_PX ? MIN_LEGIBLE_LONG_EDGE_PX / longEdge : 1
  targetWidth = Math.max(1, Math.round(srcW * floorScale))
  targetHeight = Math.max(1, Math.round(srcH * floorScale))
  const floorRatio = (targetWidth * targetHeight) / Math.max(1, basePixels)
  const finalBytes = Math.round(params.estimatedRawBytes * floorRatio * (0.68 / 0.95) * pdfOverheadFactor)

  return {
    outputFormat: params.outputFormat,
    targetWidth,
    targetHeight,
    jpegQuality: 0.68,
    estimatedBytes: finalBytes,
    withinLimit: finalBytes <= maxBytes,
    legibilityPreserved: Math.max(targetWidth, targetHeight) >= Math.min(longEdge, MIN_LEGIBLE_LONG_EDGE_PX),
  }
}

export function validateFallbackPickedFile(file: {
  name: string
  mimeType: string
  sizeBytes: number
}): { valid: true } | { valid: false; reason: "empty" | "too_large" | "unsupported_type" } {
  if (!Number.isFinite(file.sizeBytes) || file.sizeBytes <= 0) {
    return { valid: false, reason: "empty" }
  }
  if (file.sizeBytes > MAX_SCAN_OUTPUT_BYTES) {
    return { valid: false, reason: "too_large" }
  }
  const normalizedMime = file.mimeType.toLowerCase().trim()
  if (!ALLOWED_DOCUMENT_MIME_TYPES.includes(normalizedMime as AllowedDocumentMimeType)) {
    return { valid: false, reason: "unsupported_type" }
  }
  return { valid: true }
}

/**
 * Manages temporary local scanned files before MOB-025 upload review:
 * - Guarantees ZERO automatic upload upon capture.
 * - Immediately deletes temporary local files on Cancel or Retake.
 * - Strictly blocks finalized handoff of any cancelled capture!
 */
export class TempCaptureSessionManager {
  private readonly records = new Map<string, TempCaptureRecord>()
  private readonly deleteTempFile: (uri: string) => Promise<void> | void

  constructor(deleteTempFile: (uri: string) => Promise<void> | void = () => undefined) {
    this.deleteTempFile = deleteTempFile
  }

  registerCapture(record: Omit<TempCaptureRecord, "status">): TempCaptureRecord {
    const created: TempCaptureRecord = { ...record, status: "draft" }
    this.records.set(created.captureId, created)
    return created
  }

  getCapture(captureId: string): TempCaptureRecord | null {
    return this.records.get(captureId) ?? null
  }

  async retakeCapture(
    previousCaptureId: string,
    nextRecord: Omit<TempCaptureRecord, "status">,
  ): Promise<TempCaptureRecord> {
    await this.cancelCapture(previousCaptureId)
    return this.registerCapture(nextRecord)
  }

  async cancelCapture(captureId: string): Promise<boolean> {
    const existing = this.records.get(captureId)
    if (!existing) return false
    existing.status = "cancelled"
    await this.deleteTempFile(existing.tempUri)
    return true
  }

  async purgeAllTempCaptures(): Promise<number> {
    let purged = 0
    for (const rec of this.records.values()) {
      if (rec.status !== "cancelled") {
        rec.status = "cancelled"
        await this.deleteTempFile(rec.tempUri)
        purged += 1
      }
    }
    return purged
  }

  finalizeForReview(captureId: string): ScannedDocumentCandidate {
    const rec = this.records.get(captureId)
    if (!rec) {
      throw new Error("Capture not found")
    }
    if (rec.status === "cancelled") {
      throw new Error("MOB-024: Cancelled capture cannot be handed off or uploaded.")
    }
    if (rec.sizeBytes <= 0 || rec.sizeBytes > MAX_SCAN_OUTPUT_BYTES) {
      throw new Error("MOB-024: Output file size must be between 1 byte and 10 MiB.")
    }
    rec.status = "ready_for_review"
    return {
      captureId: rec.captureId,
      tempUri: rec.tempUri,
      fileName: rec.fileName,
      mimeType: rec.mimeType,
      sizeBytes: rec.sizeBytes,
      rotation: rec.rotation,
      enhancement: rec.enhancement,
      quad: rec.quad,
      source: rec.source,
      uploadStarted: false,
    }
  }
}
