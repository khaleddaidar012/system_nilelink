import assert from "node:assert/strict"
import { existsSync } from "node:fs"
import { readFile } from "node:fs/promises"
import path from "node:path"
import { test } from "node:test"
import { canAccessRoute } from "../src/navigation/routingCore.ts"

const REPO_ROOT = path.resolve(import.meta.dirname, "..", "..")

test("MOB-037 release acceptance report, rollout & rollback SOP, and no-auto-publish guard are present", async () => {
  const reportPath = path.join(REPO_ROOT, "docs", "release", "MOB-037-release-acceptance-and-rollout.md")
  const d1SuitePath = path.join(REPO_ROOT, "tests", "d1", "mob-037-acceptance-a-to-h.test.mjs")
  const easPath = path.join(REPO_ROOT, "mobile", "eas.json")

  assert.equal(existsSync(reportPath), true)
  assert.equal(existsSync(d1SuitePath), true)
  assert.equal(existsSync(easPath), true)

  const report = await readFile(reportPath, "utf8")
  for (const letter of ["A", "B", "C", "D", "E", "F", "G", "H"]) {
    assert.match(report, new RegExp(`\\|\\s*\\*\\*${letter}\\*\\*\\s*\\|`), `Missing Journey ${letter} in acceptance report`)
  }
  assert.match(report, /Rollback/i)
  assert.match(report, /Release Decision Owner/i)
  assert.match(report, /STRICTLY DISABLED/i)

  const eas = JSON.parse(await readFile(easPath, "utf8"))
  // Ensure test/preview profiles NEVER auto-submit to stores!
  assert.equal(Boolean(eas.build?.preview?.autoSubmit), false)
  assert.equal(canAccessRoute("release_acceptance", null), true)
})
