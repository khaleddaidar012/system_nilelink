import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import path from "node:path"
import { test } from "node:test"
import { createRequire } from "node:module"
import { canAccessRoute } from "../src/navigation/routingCore.ts"

const require = createRequire(import.meta.url)
const MOBILE_ROOT = path.resolve(import.meta.dirname, "..")

test("MOB-039 AS01-AS10: verify-app-store passes all checks (Xcode 26/iOS 26, PrivacyInfo, bilingual strings & 3.1.3(e))", () => {
  const output = execFileSync(process.execPath, [path.join(MOBILE_ROOT, "scripts", "verify-app-store.mjs")], {
    cwd: MOBILE_ROOT,
    encoding: "utf8",
  })
  const report = JSON.parse(output)
  assert.equal(report.ok, true)
  assert.equal(report.failedChecks, 0)
  assert.ok(report.passedChecks >= 50, `Expected >= 50 checks, got ${report.passedChecks}`)
  assert.equal(report.sdkPolicy.minimumXcodeMajor, 26)
  assert.equal(report.sdkPolicy.targetIosSdkMajor, 26)
  assert.equal(report.sdkPolicy.minimumDeploymentTarget, "15.1")
  assert.deepEqual(report.requiredReasonApis.NSPrivacyAccessedAPICategoryUserDefaults, ["CA92.1"])
})

test("MOB-039 config plugin exports iOS 26 SDK policy & Required Reason APIs and route is public", () => {
  const plugin = require(path.join(MOBILE_ROOT, "plugins", "withAppStoreReadiness.js"))
  assert.equal(typeof plugin, "function")
  assert.equal(plugin.IOS_SDK_POLICY.bundleIdentifier, "com.nilelink.logistics")
  assert.equal(plugin.IOS_SDK_POLICY.targetIosSdkMajor, 26)
  assert.equal(canAccessRoute("app_store_readiness", null), true)
})
