import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import path from "node:path"
import { test } from "node:test"
import { createRequire } from "node:module"
import { canAccessRoute } from "../src/navigation/routingCore.ts"

const require = createRequire(import.meta.url)
const MOBILE_ROOT = path.resolve(import.meta.dirname, "..")

test("MOB-038 GP01-GP10: verify-google-play passes all checks (API 36, 16KB, minimal perms, Data Safety & listing)", () => {
  const output = execFileSync(process.execPath, [path.join(MOBILE_ROOT, "scripts", "verify-google-play.mjs")], {
    cwd: MOBILE_ROOT,
    encoding: "utf8",
  })
  const report = JSON.parse(output)
  assert.equal(report.ok, true)
  assert.equal(report.failedChecks, 0)
  assert.ok(report.passedChecks >= 45, `Expected >= 45 checks, got ${report.passedChecks}`)
  assert.equal(report.sdkPolicy.targetSdkVersion, 36)
  assert.equal(report.sdkPolicy.compileSdkVersion, 36)
  assert.equal(report.sdkPolicy.minSdkVersion, 24)
  assert.equal(report.activeManifestPermissions.includes("android.permission.POST_NOTIFICATIONS"), true)
  assert.equal(report.activeManifestPermissions.includes("android.permission.READ_MEDIA_IMAGES"), false)
  assert.equal(report.activeManifestPermissions.includes("com.google.android.gms.permission.AD_ID"), false)
})

test("MOB-038 config plugin exports strict SDK 36 & forbidden permissions policy and route is public", () => {
  const plugin = require(path.join(MOBILE_ROOT, "plugins", "withGooglePlayReadiness.js"))
  assert.equal(typeof plugin, "function")
  assert.equal(plugin.ANDROID_SDK_POLICY.targetSdkVersion, 36)
  assert.equal(plugin.ANDROID_SDK_POLICY.minSdkVersion, 24)
  assert.equal(plugin.FORBIDDEN_ANDROID_PERMISSIONS.includes("android.permission.READ_SMS"), true)
  assert.equal(plugin.FORBIDDEN_ANDROID_PERMISSIONS.includes("android.permission.READ_CONTACTS"), true)
  assert.equal(plugin.FORBIDDEN_ANDROID_PERMISSIONS.includes("android.permission.READ_MEDIA_IMAGES"), true)
  assert.equal(canAccessRoute("google_play_readiness", null), true)
})
