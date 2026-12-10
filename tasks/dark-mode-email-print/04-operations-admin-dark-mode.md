# Task 04 — Operations Admin Dark Mode

**Status:** pending

**Priority:** high

**Dependencies:** [01 — Theme foundation](./01-theme-audit-and-foundation.md)

## Objective

Apply the shared theme to the operations admin, including the modules shown in the provided sidebar reference.

## Scope

- Cover workspace/overview, shipments, service requests, quotations, approvals/document review, companies/customer details, document review, invoices and billing, account statements, notifications, email, staff and permissions, settings, and backup screens.
- Include sidebar groups, active/hover/focus states, collapsed and mobile navigation, search, filters, tables, drawers, dialogs, charts, status badges, and toasts.
- Keep sensitive or high-impact actions visually distinct in either mode without using color as the only signal.
- Preserve role-based access and all current workflows.
- Keep the theme switch reachable from both expanded and compact navigation.

## Acceptance Criteria

- All admin modules and modal/drawer states work in both modes, Arabic RTL and English LTR.
- Dense financial and operational tables preserve contrast and scanability.
- Existing permissions, review decisions, invoice actions, and backup actions are unchanged.
- No admin screen falls back to an unrelated legacy background or unreadable hard-coded color.
