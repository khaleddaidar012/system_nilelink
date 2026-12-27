/**
 * MOB-024 — Camera Permission Primer, Skewed Edge Detection, Legible <= 10 MiB Compression
 * & Temporary Artifact Cleanup Unit Tests.
 */

import assert from "node:assert/strict"
import test from "node:test"
import {
  adjustQuadCorner,
  computeQuadSkewDegrees,
  computeReadableCompressionPlan,
  evaluateLightingAndReadability,
  MAX_SCAN_OUTPUT_BYTES,
  MIN_LEGIBLE_LONG_EDGE_PX,
  resolveCameraPrimerFlow,
  rotateDegreesClockwise,
  SKEWED_PREVIEW_DOCUMENT_QUAD,
  straightenSkewedQuad,
  TempCaptureSessionManager,
  validateFallbackPickedFile,
} from "../src/scanner/documentScannerCore.ts"

test("MOB-024: permission flow never repeats primer once granted, and permanent denial/unavailable safely allow Settings + File Picker", () => {
  // First visit (undetermined) -> show educational primer
  const first = resolveCameraPrimerFlow({ permission: "undetermined", hasPromptedBefore: false })
  assert.equal(first.showPrimer, true)
  assert.equal(first.canRequestOsPermission, true)
  assert.equal(first.allowFileFallback, true)

  // Already granted -> skips primer directly to scanner (NEVER repeats permission dialog!)
  const granted = resolveCameraPrimerFlow({ permission: "granted", hasPromptedBefore: true })
  assert.equal(granted.showPrimer, false)
  assert.equal(granted.nextAction, "open_scanner")

  // Permanent denial -> Open Settings + File Fallback without crashing or re-prompting OS dialog
  const deniedForever = resolveCameraPrimerFlow({
    permission: "permanently_denied",
    hasPromptedBefore: true,
  })
  assert.equal(deniedForever.nextAction, "open_settings_or_file")
  assert.equal(deniedForever.showOpenSettings, true)
  assert.equal(deniedForever.canRequestOsPermission, false)
  assert.equal(deniedForever.allowFileFallback, true)

  // Unavailable camera -> File-only fallback
  const noCamera = resolveCameraPrimerFlow({ permission: "unavailable", hasPromptedBefore: false })
  assert.equal(noCamera.nextAction, "file_only_fallback")
  assert.equal(noCamera.allowFileFallback, true)
})

test("MOB-024: handles skewed document edges, rotation, low-light detection, and readable <= 10 MiB PDF/JPEG compression", () => {
  const skew = computeQuadSkewDegrees(SKEWED_PREVIEW_DOCUMENT_QUAD)
  assert.ok(Math.abs(skew) > 3)

  const straightened = straightenSkewedQuad(SKEWED_PREVIEW_DOCUMENT_QUAD)
  assert.equal(computeQuadSkewDegrees(straightened), 0)

  // Corner adjustments refuse degenerate/inverted crops
  const validNudge = adjustQuadCorner(straightened, "topRight", -0.04, 0.03)
  assert.notDeepEqual(validNudge.topRight, straightened.topRight)
  const invalidCollapse = adjustQuadCorner(straightened, "topRight", -0.95, 0)
  assert.deepEqual(invalidCollapse, straightened)

  assert.equal(rotateDegreesClockwise(0), 90)
  assert.equal(rotateDegreesClockwise(270), 0)

  // Low-light assessment triggers flash recommendation
  const darkCheck = evaluateLightingAndReadability({
    avgLuma: 0.2,
    sharpnessScore: 0.85,
    quad: SKEWED_PREVIEW_DOCUMENT_QUAD,
  })
  assert.equal(darkCheck.isLowLight, true)
  assert.equal(darkCheck.recommendFlash, true)

  // Heavy 24 MB raw camera photo compresses strictly <= 10 MiB while preserving legibility floor
  const planPdf = computeReadableCompressionPlan({
    widthPx: 4032,
    heightPx: 3024,
    estimatedRawBytes: 24 * 1024 * 1024,
    outputFormat: "application/pdf",
  })
  assert.equal(planPdf.withinLimit, true)
  assert.ok(planPdf.estimatedBytes <= MAX_SCAN_OUTPUT_BYTES)
  assert.equal(planPdf.legibilityPreserved, true)
  assert.ok(Math.max(planPdf.targetWidth, planPdf.targetHeight) >= MIN_LEGIBLE_LONG_EDGE_PX)

  // Fallback file validation enforces MIME allowlist & 10 MiB limit
  assert.equal(
    validateFallbackPickedFile({ name: "doc.pdf", mimeType: "application/pdf", sizeBytes: 500_000 }).valid,
    true,
  )
  assert.equal(
    validateFallbackPickedFile({ name: "huge.jpg", mimeType: "image/jpeg", sizeBytes: 12 * 1024 * 1024 }).valid,
    false,
  )
  assert.equal(
    validateFallbackPickedFile({ name: "script.exe", mimeType: "application/x-msdownload", sizeBytes: 1024 }).valid,
    false,
  )
})

test("MOB-024: capture never auto-uploads, retake/cancel deletes temporary files immediately, and cancelled capture cannot be sent", async () => {
  const deletedUris = []
  const mgr = new TempCaptureSessionManager((uri) => {
    deletedUris.push(uri)
  })

  mgr.registerCapture({
    captureId: "cap_1",
    tempUri: "file:///tmp/cap_1.jpg",
    fileName: "tax_scan_1.jpg",
    mimeType: "image/jpeg",
    sizeBytes: 1_200_000,
    widthPx: 2000,
    heightPx: 2600,
    quad: SKEWED_PREVIEW_DOCUMENT_QUAD,
    rotation: 0,
    enhancement: "document_bw",
    skewDegrees: -4.5,
    source: "camera_scan",
    createdAtIso: "2026-12-26T21:00:00.000Z",
  })

  // Retake deletes cap_1 immediately and creates cap_2
  await mgr.retakeCapture("cap_1", {
    captureId: "cap_2",
    tempUri: "file:///tmp/cap_2.pdf",
    fileName: "tax_scan_2.pdf",
    mimeType: "application/pdf",
    sizeBytes: 980_000,
    widthPx: 2000,
    heightPx: 2600,
    quad: straightenSkewedQuad(SKEWED_PREVIEW_DOCUMENT_QUAD),
    rotation: 90,
    enhancement: "document_bw",
    skewDegrees: 0,
    source: "camera_scan",
    createdAtIso: "2026-12-26T21:00:10.000Z",
  })
  assert.deepEqual(deletedUris, ["file:///tmp/cap_1.jpg"])

  // Cancelled cap_1 MUST throw if anything attempts to send/finalize it!
  assert.throws(() => mgr.finalizeForReview("cap_1"), /Cancelled capture/)

  // Valid cap_2 finalizes for MOB-025 review with uploadStarted === false (ZERO automatic upload!)
  const candidate = mgr.finalizeForReview("cap_2")
  assert.equal(candidate.uploadStarted, false)
  assert.equal(candidate.fileName, "tax_scan_2.pdf")
  assert.equal(candidate.rotation, 90)

  // Cancelling cap_2 deletes its temp file too
  await mgr.cancelCapture("cap_2")
  assert.deepEqual(deletedUris, ["file:///tmp/cap_1.jpg", "file:///tmp/cap_2.pdf"])
  assert.throws(() => mgr.finalizeForReview("cap_2"), /Cancelled capture/)
})
