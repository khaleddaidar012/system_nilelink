#!/usr/bin/env node
/**
 * Runs EAS Cloud Build in pure Expo Managed CNG mode from an isolated temp directory
 * (excluding partial local reference `android/` & `ios/` folders so EAS Prebuild
 * cleanly runs `withNileLinkNotificationSound`, `withGooglePlayReadiness`, and
 * `withAppStoreReadiness` on EAS Cloud without disturbing local git files or Metro).
 *
 * Usage:
 *   node ./scripts/eas-cloud-build.mjs --platform android --profile production --non-interactive --no-wait
 */

import { cpSync, existsSync, mkdirSync, rmSync, symlinkSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { spawnSync } from "node:child_process"
import { fileURLToPath } from "node:url"

const mobileRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const stageDir = path.join(os.tmpdir(), `nilelink-eas-cng-${Date.now()}`)
const extraArgs = process.argv.slice(2)

const SKIP_TOP = new Set(["android", "ios", "node_modules", ".expo", "dist", "web-build", ".git"])

try {
  mkdirSync(stageDir, { recursive: true })
  cpSync(mobileRoot, stageDir, {
    recursive: true,
    filter: (src) => {
      const rel = path.relative(mobileRoot, src).replaceAll("\\", "/")
      if (!rel) return true
      const top = rel.split("/")[0]
      if (SKIP_TOP.has(top)) return false
      if (rel.startsWith("assets/store/screenshots")) return false
      return true
    },
  })

  // Junction node_modules so expo config / plugins resolve instantaneously with zero copy
  symlinkSync(path.join(mobileRoot, "node_modules"), path.join(stageDir, "node_modules"), "junction")

  const easArgs = ["--yes", "eas-cli", "build", ...extraArgs]
  const isWin = process.platform === "win32"
  const quoteArg = (a) => (/\s/.test(a) ? `"${a.replaceAll('"', '\\"')}"` : a)
  const res = isWin
    ? spawnSync("cmd.exe", ["/d", "/s", "/c", `npx ${easArgs.map(quoteArg).join(" ")}`], {
        cwd: stageDir,
        stdio: "inherit",
        windowsVerbatimArguments: true,
        env: { ...process.env, EAS_NO_VCS: "1" },
      })
    : spawnSync("npx", easArgs, {
        cwd: stageDir,
        stdio: "inherit",
        env: { ...process.env, EAS_NO_VCS: "1" },
      })

  process.exitCode = res.status ?? 1
} finally {
  try {
    if (existsSync(path.join(stageDir, "node_modules"))) {
      rmSync(path.join(stageDir, "node_modules"), { recursive: false, force: true })
    }
    rmSync(stageDir, { recursive: true, force: true })
  } catch {
    // Best-effort cleanup in OS temp
  }
}
