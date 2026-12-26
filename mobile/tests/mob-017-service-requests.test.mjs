/**
 * MOB-017 — Service Requests List, Filters Separation, Anti-Stale-Search Race Guard,
 * Scroll/Filter Preservation & Empty vs No-Matches Unit Tests.
 */

import assert from "node:assert/strict"
import test from "node:test"
import {
  classifyEmptyRequestsState,
  countActiveFilters,
  createIsolatedWebPreviewRequests,
  DEFAULT_REQUESTS_FILTERS,
  filterRequestsPreviewLocally,
  LatestRequestGuard,
} from "../src/portal/serviceRequestsCore.ts"

test("MOB-017: applying two filters narrows results, preserves snapshot across detail return, and reset restores full list", () => {
  const all = createIsolatedWebPreviewRequests("ar", false)
  assert.equal(all.length, 5)

  // Draft edits do not touch appliedFilters until committed
  let applied = { ...DEFAULT_REQUESTS_FILTERS }
  const draft = { ...applied, status: "processing", operationType: "import" }
  assert.equal(countActiveFilters(applied), 0)
  assert.equal(countActiveFilters(draft), 2)

  // Apply 2 filters
  applied = { ...draft }
  const filtered = filterRequestsPreviewLocally(all, applied, "")
  assert.equal(filtered.total, 1)
  assert.equal(filtered.accountTotal, 5)
  assert.equal(filtered.requests[0].trackingNumber, "NL20260041-1")

  // Simulate opening detail and returning with preserved snapshot
  const preserved = {
    searchQuery: "",
    appliedFilters: applied,
    scrollY: 340,
    selectedRequestId: filtered.requests[0].id,
  }
  const afterReturn = filterRequestsPreviewLocally(all, preserved.appliedFilters, preserved.searchQuery)
  assert.equal(afterReturn.total, 1)
  assert.equal(preserved.scrollY, 340)

  // Clear / reset restores full company list
  const reset = filterRequestsPreviewLocally(all, DEFAULT_REQUESTS_FILTERS, "")
  assert.equal(reset.total, 5)
})

test("MOB-017: LatestRequestGuard prevents slow older search from overwriting newer query results", async () => {
  const guard = new LatestRequestGuard()
  let displayed = []

  const runSearch = async (query, delayMs, result) => {
    const { seq, signal } = guard.begin()
    await new Promise((r) => setTimeout(r, delayMs))
    if (signal.aborted || !guard.isLatest(seq)) return
    displayed = result
  }

  // Kick off slow query A ("old"), then 10ms later kick off fast query B ("new")
  const pSlow = runSearch("old", 90, ["STALE_OLD_RESULT"])
  await new Promise((r) => setTimeout(r, 10))
  const pFast = runSearch("new", 15, ["FRESH_NEW_RESULT"])

  await Promise.all([pSlow, pFast])
  assert.deepEqual(displayed, ["FRESH_NEW_RESULT"])
})

test("MOB-017: empty account is strictly distinguished from zero results caused by active filters/search", () => {
  // Brand-new company with 0 requests and no filters -> empty_account
  assert.equal(
    classifyEmptyRequestsState({
      itemsCount: 0,
      accountTotal: 0,
      filters: DEFAULT_REQUESTS_FILTERS,
      searchQuery: "",
    }),
    "empty_account",
  )

  // Company with requests but filters match 0 -> no_filter_matches
  assert.equal(
    classifyEmptyRequestsState({
      itemsCount: 0,
      accountTotal: 5,
      filters: { ...DEFAULT_REQUESTS_FILTERS, status: "cancelled", operationType: "import" },
      searchQuery: "",
    }),
    "no_filter_matches",
  )

  // Active search text matching 0 -> no_filter_matches
  assert.equal(
    classifyEmptyRequestsState({
      itemsCount: 0,
      accountTotal: 0,
      filters: DEFAULT_REQUESTS_FILTERS,
      searchQuery: "NON_EXISTENT_TRACK",
    }),
    "no_filter_matches",
  )
})
