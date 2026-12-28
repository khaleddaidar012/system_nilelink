import assert from "node:assert/strict"
import { execFile } from "node:child_process"
import { existsSync } from "node:fs"
import { readFile } from "node:fs/promises"
import path from "node:path"
import { test } from "node:test"
import { promisify } from "node:util"

const execFileAsync = promisify(execFile)
const MOBILE_ROOT = path.resolve(import.meta.dirname, "..")

test("MOB-036 AC #1 & #2: verify-store-assets script validates all icons, 66% adaptive safe zone, zero-jump splash, feature graphic, and 12 EN/AR 1290x2796 screenshots", async () => {
  const { stdout } = await execFileAsync(process.execPath, [
    path.join(MOBILE_ROOT, "scripts", "verify-store-assets.mjs"),
  ])
  const report = JSON.parse(stdout)
  assert.equal(report.ok, true)
  assert.equal(report.verifiedIcons, 7)
  assert.equal(report.referenceScreenshots1290x2796, 12)
  assert.equal(report.androidDerivatives1080x1920, 12)
  assert.equal(report.zeroJumpSplashVerified.lightBg, "#fbf9f5")
  assert.equal(report.zeroJumpSplashVerified.darkBg, "#0d0c0b")
  assert.ok(report.adaptiveSafeZone.foreground.maxRadiusSeen <= report.adaptiveSafeZone.foreground.maxAllowedRadius)
  assert.ok(report.adaptiveSafeZone.monochrome.maxRadiusSeen <= report.adaptiveSafeZone.monochrome.maxAllowedRadius)
})

test("MOB-036 manifest & naming convention: 12 ordered EN/AR screenshots contain zero real account info and match app.config.ts", async () => {
  const manifestPath = path.join(MOBILE_ROOT, "assets", "store", "store-delivery-manifest.json")
  assert.equal(existsSync(manifestPath), true)
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"))

  assert.equal(manifest.containsRealCustomerData, false)
  assert.equal(manifest.screenshots.en.length, 6)
  assert.equal(manifest.screenshots.ar.length, 6)

  for (let i = 0; i < 6; i++) {
    const en = manifest.screenshots.en[i]
    const ar = manifest.screenshots.ar[i]
    assert.equal(en.order, i + 1)
    assert.equal(ar.order, i + 1)
    assert.equal(en.slug, ar.slug)
    assert.equal(en.width, 1290)
    assert.equal(en.height, 2796)
    assert.equal(ar.width, 1290)
    assert.equal(ar.height, 2796)
    assert.match(en.relPath, new RegExp(`1290x2796_en_0${i + 1}_${en.slug}\\.png$`))
    assert.match(ar.relPath, new RegExp(`1290x2796_ar_0${i + 1}_${ar.slug}\\.png$`))
  }

  const appConfig = await readFile(path.join(MOBILE_ROOT, "app.config.ts"), "utf8")
  assert.match(appConfig, /icon:\s*["']\.\/assets\/icon\.png["']/)
  assert.match(appConfig, /splash-light\.png/)
  assert.match(appConfig, /splash-dark\.png/)
  assert.match(appConfig, /android-adaptive-foreground\.png/)
  assert.match(appConfig, /android-adaptive-monochrome\.png/)
})
