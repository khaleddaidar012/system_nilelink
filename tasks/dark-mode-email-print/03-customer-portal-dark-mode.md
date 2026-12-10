# Task 03 — Customer Portal Dark Mode

**Status:** pending

**Priority:** high

**Dependencies:** [01 — Theme foundation](./01-theme-audit-and-foundation.md)

## Objective

Bring the authenticated customer portal, sign-in/register flow, and mobile navigation into the shared light/dark system.

## Scope

- Apply tokens to sign-in and registration, overview, shipments and shipment details, service requests, quotations, financials, company documents, profile/settings, messages, notifications, and shared portal navigation.
- Include tables, status chips, progress timelines, upload areas, document previews, dialogs, forms, and empty/error/loading states.
- Ensure the desktop sidebar and mobile bottom navigation remain legible, with active, locked, and alert states visible in both modes.
- Preserve downloaded source documents and existing generated PDFs; the portal theme must not recolor official document output.
- Use the shared theme preference behavior, including first-visit system mode and persisted override.

## Acceptance Criteria

- Every customer-facing route and interactive state supports both modes in Arabic RTL and English LTR.
- Existing account lockout, notification, upload, shipment, and payment behavior is unaffected.
- Dense data tables remain readable on mobile and do not rely on color alone for status.
- The portal no longer has an isolated, unexplained dark palette.
- Official PDFs and print layouts use their defined document palette regardless of portal mode.
