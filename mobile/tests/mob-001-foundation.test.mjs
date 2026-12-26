import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { readFile } from "node:fs/promises"
import path from "node:path"
import { test } from "node:test"
import {
  buildRuntimeEnvironmentSnapshot,
  DEFAULT_ALLOWED_API_HOSTS,
  HEALTH_PROBE_ENDPOINT,
  probeEnvironmentConnectivity,
  validateApprovedApiBaseUrl,
} from "../src/config/environmentCore.ts"
import { TRANSLATIONS } from "../src/i18n/translations.ts"

const MOBILE_ROOT = path.resolve(import.meta.dirname, "..")
const REPO_ROOT = path.resolve(MOBILE_ROOT, "..")

test("MOB-001: validateApprovedApiBaseUrl enforces HTTPS and approved NileLink hosts", () => {
  const prod = validateApprovedApiBaseUrl("https://nilelinklogistics.com/")
  assert.equal(prod.baseUrl, "https://nilelinklogistics.com")
  assert.equal(prod.host, "nilelinklogistics.com")
  assert.equal(prod.isHttps, true)

  const staging = validateApprovedApiBaseUrl("https://staging.nilelinklogistics.com")
  assert.equal(staging.host, "staging.nilelinklogistics.com")
  assert.equal(staging.isHttps, true)

  const localDev = validateApprovedApiBaseUrl("http://localhost:3000")
  assert.equal(localDev.isLocalDev, true)

  assert.throws(
    () => validateApprovedApiBaseUrl("http://nilelinklogistics.com"),
    /must use HTTPS/,
  )
  assert.throws(
    () => validateApprovedApiBaseUrl("https://evil.example.com"),
    /Unapproved mobile API host/,
  )
  assert.throws(
    () => validateApprovedApiBaseUrl("not-a-valid-url"),
    /Invalid mobile API base URL/,
  )
})

test("MOB-001: probeEnvironmentConnectivity supports native live read-only check, offline, HTTP error, and isolated web preview", async () => {
  const baseEnv = {
    appName: "NileLink Logistics",
    appEnv: "staging",
    appVersion: "1.0.0",
    androidPackage: "com.nilelink.logistics.staging",
    androidVersionCode: 1,
    iosBundleIdentifier: "com.nilelink.logistics.staging",
    iosBuildNumber: "1",
    expoOwner: "nilelink-logistics",
    expoSlug: "nilelink-logisticsapp",
    expoProjectId: "42564baa-baba-4d72-aa96-365c97bcc542",
    apiBaseUrl: "https://staging.nilelinklogistics.com",
    apiHost: "staging.nilelinklogistics.com",
    isHttpsEnforced: true,
    isHostAllowed: true,
    allowedApiHosts: [...DEFAULT_ALLOWED_API_HOSTS],
    platform: "android",
    isWebPreview: false,
    approvedSoundFilename: "Stamp-362622.wav",
    approvedSoundSha256: "d8838d1409cabab660e834f782db50652f0f0c16acf8852039ccab3467f70330",
  }

  // 1. Native success (read-only GET without credentials)
  let requestedUrl = ""
  let requestedMethod = ""
  const ok = await probeEnvironmentConnectivity(baseEnv, {
    fetchImpl: async (url, init) => {
      requestedUrl = String(url)
      requestedMethod = init?.method ?? ""
      return new Response(JSON.stringify({ success: true, categories: [{ key: "cr" }, { key: "tax" }] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })
    },
  })
  assert.equal(ok.status, "success")
  assert.equal(ok.httpStatus, 200)
  assert.equal(ok.categoriesCount, 2)
  assert.equal(requestedMethod, "GET")
  assert.equal(requestedUrl, `https://staging.nilelinklogistics.com${HEALTH_PROBE_ENDPOINT}`)

  // 2. Native HTTP 503 error
  const httpErr = await probeEnvironmentConnectivity(baseEnv, {
    fetchImpl: async () => new Response("Service unavailable", { status: 503 }),
  })
  assert.equal(httpErr.status, "error")
  assert.equal(httpErr.httpStatus, 503)
  assert.equal(httpErr.detailCode, "HTTP_503")

  // 3. Native network offline error
  const offline = await probeEnvironmentConnectivity(baseEnv, {
    fetchImpl: async () => {
      throw new TypeError("Network request failed")
    },
  })
  assert.equal(offline.status, "offline")
  assert.equal(offline.detailCode, "NETWORK_UNREACHABLE")

  // 4. Web preview stays strictly isolated (zero live fetch calls)
  let webFetchCalled = false
  const webPreview = await probeEnvironmentConnectivity(
    { ...baseEnv, platform: "web", isWebPreview: true },
    {
      fetchImpl: async () => {
        webFetchCalled = true
        return new Response("{}")
      },
    },
  )
  assert.equal(webFetchCalled, false)
  assert.equal(webPreview.status, "preview_isolated")
  assert.equal(webPreview.detailCode, "LOCAL_WEB_PREVIEW_CONFIG_VERIFIED")

  // 5. Rejects unapproved host
  const blocked = await probeEnvironmentConnectivity({
    ...baseEnv,
    apiBaseUrl: "https://unapproved.example.com",
    apiHost: "unapproved.example.com",
    isHostAllowed: false,
  })
  assert.equal(blocked.status, "error")
  assert.equal(blocked.detailCode, "UNAPPROVED_HOST_OR_INSECURE_PROTOCOL")
})

test("MOB-001: bundle security scan passes, ADR and Mobile CI workflow exist, and AR/EN diagnostics keys match", async () => {
  const securityOut = execFileSync(
    process.execPath,
    [path.join(MOBILE_ROOT, "scripts/verify-bundle-security.mjs")],
    { encoding: "utf8" },
  )
  const parsed = JSON.parse(securityOut)
  assert.equal(parsed.ok, true)
  assert.equal(parsed.forbiddenCredentialsFound, 0)

  const adr = await readFile(path.join(MOBILE_ROOT, "docs/ADR-001-framework-and-environments.md"), "utf8")
  assert.match(adr, /React Native 0\.76 \+ Expo SDK 52/)
  assert.match(adr, /com\.nilelink\.logistics\.staging/)
  assert.match(adr, /nilelinklogistics\.com/)

  const ci = await readFile(path.join(REPO_ROOT, ".github/workflows/mobile-ci.yml"), "utf8")
  assert.match(ci, /npm run typecheck/)
  assert.match(ci, /npm test/)
  assert.match(ci, /npm run verify:sound/)
  assert.match(ci, /npm run verify:security/)
  assert.match(ci, /expo export --platform android --platform ios/)

  assert.deepEqual(Object.keys(TRANSLATIONS.ar).sort(), Object.keys(TRANSLATIONS.en).sort())
})
