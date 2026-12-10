# Task 07 — Shared Print Preview and PDF Foundation

**Status:** pending

**Priority:** high

**Dependencies:** [01 — Theme foundation](./01-theme-audit-and-foundation.md)

## Objective

Provide a reusable, professional print page and document rendering foundation for individual records and filtered report sets.

## Scope

- Define a branded print layout with company header, document/report title, customer or record identity, date range/filter summary, generated-at timestamp, page number, and footer.
- Provide a preview page with explicit Print and Save as PDF actions. Keep navigation and application controls out of print output.
- Support a single record and the full dataset matching active filters. For tables, export all matching authorized rows, not only the current client-side page.
- Use A4 portrait for documents and A4 landscape when a wide report table requires it; repeat table headers, avoid splitting important record blocks, and show totals where relevant.
- Force a clean print palette independent of dark mode; preserve status labels and contrast in grayscale.
- Support Arabic RTL and English LTR, localized dates/numbers/currency, long values, and multi-page output.
- Enforce the same server-side authorization and data visibility rules as the source page.

## Acceptance Criteria

- Every caller can request one record or the complete filtered result set, with explicit filter context.
- Preview and printed/PDF output share the same content and do not expose hidden columns or unauthorized data.
- Pagination, repeated headers, page numbers, margins, and totals remain correct across multiple pages.
- No dark-mode background, clipped column, blank overflow page, or screen-only control appears in print.
- Print routes cannot be used to bypass role permissions or customer ownership checks.
