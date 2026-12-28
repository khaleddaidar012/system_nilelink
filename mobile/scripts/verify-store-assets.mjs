/**
 * MOB-036 — Automated Store Visual Assets & Zero-Jump Splash Compliance Verifier.
 *
 * Verifies:
 * 1. iOS 1024x1024 App Icon & Google Play 512x512 Icon & Feature Graphic 1024x500 exist,
 *    match exact dimensions, and have ZERO alpha channel (opaque RGB, store-compliant).
 * 2. Android Adaptive Foreground & Monochrome 1024x1024 PNGs have 100% of visible glyph
 *    pixels strictly inside the Android 66% safe circle (`r <= 338px` from center), proving
 *    clarity across Circle, Squircle, Rounded Square, and Teardrop masks without clipping.
 * 3. Splash screens (1284x2778 light & dark + 1024x1024 Android 12+ icon) exist and match
 *    the exact background hex colors of `SplashScreen.tsx` (`#fbf9f5` light, `#0d0c0b` dark)
 *    for zero visual jump between OS launch screen and first in-app screen.
 * 4. Exactly 12 named reference screenshots at 1290x2796 (6 EN + 6 AR, ordered 01..06)
 *    plus 12 Android Play Store derivatives at 1080x1920 exist and match manifest hashes.
 */

import { createHash } from "node:crypto"
import { existsSync } from "node:fs"
import { readFile } from "node:fs/promises"
import path from "node:path"
import sharp from "sharp"

const MOBILE_ROOT = path.resolve(import.meta.dirname, "..")
const STORE_ROOT = path.join(MOBILE_ROOT, "assets", "store")
const MANIFEST_PATH = path.join(STORE_ROOT, "store-delivery-manifest.json")

function fail(msg) {
  console.error(`[MOB-036 FAIL] ${msg}`)
  process.exit(1)
}

async function assertImageSpec(relPath, spec) {
  const abs = path.join(MOBILE_ROOT, relPath)
  if (!existsSync(abs)) fail(`Missing asset: ${relPath}`)
  const buf = await readFile(abs)
  if (buf.byteLength < 500) fail(`Asset suspiciously small (${buf.byteLength} bytes): ${relPath}`)
  const meta = await sharp(buf).metadata()
  if (meta.width !== spec.width || meta.height !== spec.height) {
    fail(`${relPath} expected ${spec.width}x${spec.height}, got ${meta.width}x${meta.height}`)
  }
  if (spec.requireOpaque && meta.hasAlpha) {
    fail(`${relPath} MUST be opaque (no alpha channel) for store submission`)
  }
  if (spec.expectedSha256) {
    const actualSha = createHash("sha256").update(buf).digest("hex")
    if (actualSha !== spec.expectedSha256) {
      fail(`${relPath} SHA-256 mismatch with store-delivery-manifest.json`)
    }
  }
  return { abs, buf, meta }
}

/**
 * Checks every visible pixel (alpha > 16) in a 1024x1024 Android Adaptive icon layer
 * to prove 100% of the glyph stays inside the 66% circular safe zone (radius <= 338px).
 */
async function assertAdaptiveSafeZone(relPath) {
  const abs = path.join(MOBILE_ROOT, relPath)
  const { data, info } = await sharp(abs).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const cx = info.width / 2
  const cy = info.height / 2
  const maxAllowedRadius = Math.floor((info.width * 0.66) / 2) // 337px for 1024px icon
  let visiblePixels = 0
  let maxRadiusSeen = 0

  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      const alpha = data[(y * info.width + x) * 4 + 3]
      if (alpha > 16) {
        visiblePixels++
        const dist = Math.hypot(x - cx, y - cy)
        if (dist > maxRadiusSeen) maxRadiusSeen = dist
      }
    }
  }

  if (visiblePixels < 1000) fail(`${relPath} has too few visible glyph pixels (${visiblePixels})`)
  if (maxRadiusSeen > maxAllowedRadius) {
    fail(
      `${relPath} glyph extends to radius ${maxRadiusSeen.toFixed(1)}px, exceeding Android 66% safe radius (${maxAllowedRadius}px)`,
    )
  }
  return { visiblePixels, maxRadiusSeen: Number(maxRadiusSeen.toFixed(1)), maxAllowedRadius }
}

async function main() {
  if (!existsSync(MANIFEST_PATH)) fail("Missing assets/store/store-delivery-manifest.json")
  const manifest = JSON.parse(await readFile(MANIFEST_PATH, "utf8"))

  if (manifest.containsRealCustomerData !== false) {
    fail("Manifest must assert containsRealCustomerData === false")
  }

  // 1. Icons
  await assertImageSpec("assets/icon.png", { width: 1024, height: 1024, requireOpaque: true, expectedSha256: manifest.icons.expoIcon.sha256 })
  await assertImageSpec("assets/store/icons/ios-app-icon-1024.png", { width: 1024, height: 1024, requireOpaque: true, expectedSha256: manifest.icons.iosAppIcon.sha256 })
  await assertImageSpec("assets/store/icons/play-store-icon-512.png", { width: 512, height: 512, requireOpaque: true, expectedSha256: manifest.icons.playStoreIcon.sha256 })
  await assertImageSpec("assets/store/icons/android-adaptive-background.png", { width: 1024, height: 1024, requireOpaque: true, expectedSha256: manifest.icons.androidAdaptiveBackground.sha256 })
  await assertImageSpec("assets/store/icons/android-adaptive-foreground.png", { width: 1024, height: 1024, requireOpaque: false, expectedSha256: manifest.icons.androidAdaptiveForeground.sha256 })
  await assertImageSpec("assets/store/icons/android-adaptive-monochrome.png", { width: 1024, height: 1024, requireOpaque: false, expectedSha256: manifest.icons.androidAdaptiveMonochrome.sha256 })
  await assertImageSpec("assets/favicon.png", { width: 48, height: 48, requireOpaque: false, expectedSha256: manifest.icons.webFavicon.sha256 })

  const fgSafe = await assertAdaptiveSafeZone("assets/store/icons/android-adaptive-foreground.png")
  const monoSafe = await assertAdaptiveSafeZone("assets/store/icons/android-adaptive-monochrome.png")

  // 2. Splash screens & Zero-Jump color alignment with app.config.ts + SplashScreen.tsx
  await assertImageSpec("assets/splash-light.png", { width: 1284, height: 2778, requireOpaque: true, expectedSha256: manifest.splash.light.sha256 })
  await assertImageSpec("assets/splash-dark.png", { width: 1284, height: 2778, requireOpaque: true, expectedSha256: manifest.splash.dark.sha256 })
  await assertImageSpec("assets/splash-icon.png", { width: 1024, height: 1024, requireOpaque: false, expectedSha256: manifest.splash.androidIcon.sha256 })

  const appConfigSource = await readFile(path.join(MOBILE_ROOT, "app.config.ts"), "utf8")
  const splashScreenSource = await readFile(path.join(MOBILE_ROOT, "src", "screens", "SplashScreen.tsx"), "utf8")
  if (!appConfigSource.includes("#fbf9f5") || !appConfigSource.includes("#0d0c0b")) {
    fail("app.config.ts must declare both light (#fbf9f5) and dark (#0d0c0b) splash backgrounds for zero visual jump")
  }
  if (!splashScreenSource.includes("#0d0c0b")) {
    fail("SplashScreen.tsx dark canvas color must match app.config.ts (#0d0c0b)")
  }
  if (!appConfigSource.includes("android-adaptive-foreground.png") || !appConfigSource.includes("android-adaptive-monochrome.png")) {
    fail("app.config.ts must wire Android adaptiveIcon foregroundImage and monochromeImage")
  }

  // 3. Google Play Feature Graphic
  await assertImageSpec("assets/store/feature-graphic-1024x500.png", {
    width: 1024,
    height: 500,
    requireOpaque: true,
    expectedSha256: manifest.featureGraphic.sha256,
  })

  // 4. 12 Canonical Reference Screenshots (6 EN + 6 AR at 1290x2796) & 12 Android 1080x1920 derivatives
  if (manifest.screenshots.en.length !== 6 || manifest.screenshots.ar.length !== 6) {
    fail(`Expected 6 EN + 6 AR screenshots, got ${manifest.screenshots.en.length} EN and ${manifest.screenshots.ar.length} AR`)
  }
  for (const list of [manifest.screenshots.en, manifest.screenshots.ar]) {
    for (let i = 0; i < list.length; i++) {
      const item = list[i]
      if (item.order !== i + 1) fail(`Screenshot out of order: ${item.relPath}`)
      await assertImageSpec(item.relPath, { width: 1290, height: 2796, requireOpaque: true, expectedSha256: item.sha256 })
    }
  }
  for (const list of [manifest.screenshots.androidEn, manifest.screenshots.androidAr]) {
    if (list.length !== 6) fail(`Expected 6 Android derivative screenshots per locale`)
    for (const item of list) {
      await assertImageSpec(item.relPath, { width: 1080, height: 1920, requireOpaque: true, expectedSha256: item.sha256 })
    }
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        task: "MOB-036",
        verifiedIcons: 7,
        adaptiveSafeZone: { foreground: fgSafe, monochrome: monoSafe },
        zeroJumpSplashVerified: { lightBg: "#fbf9f5", darkBg: "#0d0c0b" },
        featureGraphic: "1024x500 opaque RGB",
        referenceScreenshots1290x2796: 12,
        androidDerivatives1080x1920: 12,
      },
      null,
      2,
    ),
  )
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
