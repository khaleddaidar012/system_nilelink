#!/usr/bin/env node
/**
 * MOB-001 Security Guardrail:
 * Verifies that neither mobile source files, Expo configuration, EAS build profiles,
 * nor optional exported Android/iOS Metro bundles contain Cloudflare D1/R2 credentials,
 * JWT/APNs/FCM server secrets, or private keys.
 *
 * Usage:
 *   node ./scripts/verify-bundle-security.mjs
 *   node ./scripts/verify-bundle-security.mjs --bundle-dir .expo-ci-dist
 */

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const mobileRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")

const FORBIDDEN_PATTERNS = [
  { name: "PEM private key", regex: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
  { name: "Cloudflare API token literal", regex: /CLOUDFLARE_API_TOKEN\s*[:=]\s*["'][^"']+["']/ },
  { name: "D1 database secret/token", regex: /(?:D1_DATABASE_ID|D1_API_TOKEN)\s*[:=]\s*["'][^"']+["']/ },
  { name: "R2 access credentials", regex: /(?:R2_ACCESS_KEY_ID|R2_SECRET_ACCESS_KEY|AWS_SECRET_ACCESS_KEY)\s*[:=]\s*["'][^"']+["']/ },
  { name: "JWT or Auth secret", regex: /(?:JWT_SECRET|AUTH_SECRET|CRON_SECRET|MOBILE_PUSH_FLUSH_SECRET)\s*[:=]\s*["'][^"']+["']/ },
  { name: "FCM or APNs server private key", regex: /(?:FCM_PRIVATE_KEY|APNS_PRIVATE_KEY)\s*[:=]\s*["'][^"']+["']/ },
  { name: "MongoDB connection string", regex: /mongodb(?:\+srv)?:\/\/[^\s"'`]+/i },
  { name: "Service account JSON key", regex: /"type"\s*:\s*"service_account"/ },
  { name: "Resend API key", regex: /\bre_[A-Za-z0-9_]{20,}\b/ },
  { name: "Firebase API key in tracked config", regex: /"AIza[0-9A-Za-z\-_]{35}"/ },
]

const SKIP_DIRS = new Set(["node_modules", ".expo", ".git", "tests"])
const TEXT_EXTENSIONS = new Set([".ts", ".tsx", ".js", ".mjs", ".cjs", ".json", ".plist", ".xml", ".kt", ".swift"])

function collectFiles(targetPath, files = []) {
  if (!existsSync(targetPath)) return files
  const stat = statSync(targetPath)
  if (stat.isFile()) {
    const ext = path.extname(targetPath).toLowerCase()
    if (TEXT_EXTENSIONS.has(ext) || targetPath.endsWith(".hbc") || targetPath.endsWith(".js")) {
      files.push(targetPath)
    }
    return files
  }
  for (const entry of readdirSync(targetPath, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue
    collectFiles(path.join(targetPath, entry.name), files)
  }
  return files
}

const args = process.argv.slice(2)
const bundleDirFlagIdx = args.indexOf("--bundle-dir")
const bundleDir =
  bundleDirFlagIdx !== -1 && args[bundleDirFlagIdx + 1]
    ? path.resolve(mobileRoot, args[bundleDirFlagIdx + 1])
    : null

const scanTargets = [
  path.join(mobileRoot, "App.tsx"),
  path.join(mobileRoot, "index.ts"),
  path.join(mobileRoot, "app.config.ts"),
  path.join(mobileRoot, "eas.json"),
  path.join(mobileRoot, "src"),
  path.join(mobileRoot, "plugins"),
  path.join(mobileRoot, "android"),
  path.join(mobileRoot, "ios"),
]
if (bundleDir) {
  scanTargets.push(bundleDir)
}

const findings = []
let scannedFiles = 0

for (const target of scanTargets) {
  for (const filePath of collectFiles(target)) {
    scannedFiles += 1
    const content = readFileSync(filePath, "utf8")
    for (const rule of FORBIDDEN_PATTERNS) {
      if (rule.regex.test(content)) {
        findings.push({
          file: path.relative(mobileRoot, filePath).replaceAll("\\", "/"),
          rule: rule.name,
        })
      }
    }
  }
}

if (findings.length > 0) {
  console.error(JSON.stringify({ ok: false, scannedFiles, findings }, null, 2))
  process.exit(1)
}

console.log(
  JSON.stringify(
    {
      ok: true,
      scannedFiles,
      checkedBundleDir: bundleDir ? path.relative(mobileRoot, bundleDir).replaceAll("\\", "/") : null,
      forbiddenCredentialsFound: 0,
    },
    null,
    2,
  ),
)
