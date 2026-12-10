# Task 10 — Cross-Product Validation and Release

**Status:** in progress — local static checks passed; client rendering matrix remains open

**Priority:** high

**Dependencies:** Tasks 02–09

## Objective

Verify the completed dark theme, email signature, and print workflows together before release.

## Validation Matrix

- Public, portal, and admin surfaces: light/dark, desktop/mobile, Arabic RTL/English LTR.
- Email: automated and staff-composed, HTML and plain text, both locales, common desktop/web/mobile clients, images blocked, and reply/thread scenarios.
- Printing: one record, zero results, one page, multiple pages, long values, filtered/all-matching list, Arabic/English, and role/ownership boundaries.
- Print palette while app is in dark mode; ensure no screen chrome or hidden fields leaks into output.
- Regression check navigation, forms, upload, shipment/request status, quotations, billing, email attachments, role permissions, and customer data isolation.

## Acceptance Criteria

- No contrast, clipping, duplicate signature, missing page, RTL ordering, wrong total, locale, permission, or data-isolation defect remains.
- The task checklist links to implementation evidence and any intentionally deferred screen.
- Release notes identify theme preference behavior, email coverage, print coverage, and supported browser/email-client matrix.

## Release Notes Draft

- **Theme:** Light and dark appearance follow the system preference initially. A user-selected mode is saved for later visits across public, portal, and admin surfaces.
- **Email:** Product-generated and staff-composed outbound messages use the shared bilingual company signature. Client rendering and reply-thread behavior remain subject to the validation matrix below.
- **Printing:** Staff and customers have branded A4 print previews for covered individual records and matching filtered lists. Customer exports are scoped to the signed-in account; account statements are generated for one customer and a selected date range. Uploaded company documents open as their original files.
- **Browser and email-client support:** No compatibility matrix is claimed until the desktop, web, and mobile client checks in this task are completed.

## Current Implementation Evidence

- [Task 02 — Public website dark mode](./02-public-website-dark-mode.md)
- [Task 03 — Customer portal dark mode](./03-customer-portal-dark-mode.md)
- [Task 04 — Operations admin dark mode](./04-operations-admin-dark-mode.md)
- [Task 05 — Company email signature](./05-company-email-signature.md)
- [Task 06 — Outbound email integration](./06-outbound-email-signature-integration.md)
- [Task 07 — Shared print foundation](./07-print-foundation.md)
- [Task 08 — Staff print workflows](./08-staff-print-workflows.md)
- [Task 09 — Customer print workflows](./09-customer-print-workflows.md)

## Validation Run — 10 Dec 2026

- **TypeScript:** `npx tsc --noEmit` passed after fixing the shared email HTML-to-text import and the customer payment-row identifier.
- **ESLint:** targeted lint for the changed print and customer-finance files completed with zero errors. Two image optimization warnings remain in the document viewer and branded print header.
- **D1 regression suite:** `npm run test:d1` completed with 339 passing and 19 failing out of 358 tests. The failing set includes backup-schema/migration, database-foundation, operations, transfer, and finance-list checks in the current working tree, which also contains separate uncommitted Guardian and backup-agent work. The task-specific statement authorization/PDF and email-delivery cases reported passing. Review the unrelated D1 failures before using this result as a release gate.
- **General unit suite:** `npm run test` did not start because `tsx` is not available locally; `npx` attempted to fetch it from npm, and network access was denied.
- **Production build:** attempted with Wrangler configuration redirected to a writable temporary directory. The build reached font compilation but could not fetch Cairo, IBM Plex Sans Arabic, and Inter from Google Fonts because this environment has no network access; no production build result is available.
- **Email source review:** confirmed the Arabic and English logo files exist and reviewed the shared signature insertion path, mailbox default-on signature behavior, and the product email send call sites. Actual provider delivery, blocked-image rendering, and quoted-thread behavior remain unverified.
- **Interactive checks:** no local app response was available on ports 3000 or 3001. Arabic/English, light/dark, desktop/mobile, printed pagination, and real email-client rendering have not been manually verified. Keep the compatibility matrix unclaimed until those checks are completed.
