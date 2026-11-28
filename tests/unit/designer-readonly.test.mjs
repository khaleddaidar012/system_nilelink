import assert from "node:assert/strict"
import test from "node:test"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import {
  DESIGNER_PRESET,
  isReadOnlyDesigner,
  sanitizeStaffPermissions,
  userCanMarkReadyForAccounts,
} from "../../lib/auth/staff-categories.ts"

test("Designer read-only preset enforces readOnly=true and blocks mutations", () => {
  assert.equal(DESIGNER_PRESET.staffCategory, "designer")
  assert.equal(DESIGNER_PRESET.readOnly, true)
  assert.equal(DESIGNER_PRESET.createInvoice, false)
  assert.equal(DESIGNER_PRESET.editInvoice, false)

  const designerAccount = { role: "super_admin", staffPermissions: { ...DESIGNER_PRESET } }
  assert.equal(isReadOnlyDesigner(designerAccount), true)
  assert.equal(userCanMarkReadyForAccounts(designerAccount), false)

  const sanitized = sanitizeStaffPermissions({ staffCategory: "designer", createInvoice: true, editInvoice: true, readOnly: false })
  assert.equal(sanitized.readOnly, true)
  assert.equal(sanitized.createInvoice, false)
  assert.equal(sanitized.editInvoice, false)
})

test("Middleware and D1 workflow handler enforce global 403 block for read-only designer mutations", () => {
  const mw = readFileSync(resolve(process.cwd(), "middleware.ts"), "utf8")
  assert.ok(mw.includes("DESIGNER_READ_ONLY"), "middleware must block mutating API calls for designer accounts")
  assert.ok(mw.includes("/api/:path*"), "middleware matcher must cover /api/:path*")

  const d1h = readFileSync(resolve(process.cwd(), "lib/workflows/d1-handlers.ts"), "utf8")
  assert.ok(d1h.includes("isReadOnlyDesigner"), "D1 workflow handler must enforce read-only designer guard")

  const adminLayout = readFileSync(resolve(process.cwd(), "app/[locale]/admin/layout.tsx"), "utf8")
  assert.ok(
    adminLayout.includes("!technicalOverviewEmails.has(session.email.toLowerCase())"),
    "All new admin and designer accounts must default to the cards workspace view"
  )
})
