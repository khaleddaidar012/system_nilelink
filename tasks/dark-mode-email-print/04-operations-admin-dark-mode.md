# Task 04 — Operations Admin Dark Mode

**Status:** complete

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

## Implementation Notes

- Migrated legacy dark surface, border, divider, and text utilities across the admin routes and shared operational components to the shared `app-*` tokens. Existing Guardian dashboard styles were included without changing its behavior.
- The admin shell now shares the customer portal's semantic canvas, surface, border, text, and accent tokens; the fixed navy background is removed and the shell's ambient lighting follows the Corten accent.
- Workspace, requests, quotes, shipments, customer records, invoices, notifications, email, staff, settings, documents, Drive, backup, and Guardian screens use the shared palette for dark-mode surfaces and controls.
- The shared System/Light/Dark selector remains in the admin header and is also available on the mailbox screen, which uses its own page header.
- Operations admin theme implementation is complete. Arabic/English, compact/mobile navigation, and dialog visual validation is tracked in [Task 10](./10-validation-and-release.md).
