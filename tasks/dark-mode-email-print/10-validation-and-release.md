# Task 10 — Cross-Product Validation and Release

**Status:** pending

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
