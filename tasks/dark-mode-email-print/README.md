# Nile Link — Dark Mode, Email Signature & Printing

## Objective

Deliver the design update as small, reviewable implementation tasks. The package covers three connected product areas:

1. A consistent light/dark design system across the public website, customer portal, and operations admin.
2. A shared, bilingual company email signature that accompanies messages sent by the product.
3. Professional print and PDF output for the operational records staff and customers need to keep or share.

## Source Requirements

- `NileLink-DarkMode-EmailSignature-Update.pdf` (9 Dec 2026): design tokens, dark-mode behavior, website and portal/admin reference screens, and the company email signature.
- User-provided operations sidebar screenshot: identifies the staff modules to assess for print actions.
- User-provided customer shipment table screenshot and follow-up: print either one customer's record or the complete filtered result set, through a purpose-built print page.

## Scope Decisions

### Dark mode

- Support light and dark modes on public website, customer portal, and operations admin.
- Match the design token table and component behavior from the design PDF; do not apply the portal's old nearly-black palette as the global answer.
- Use the same mode across desktop and mobile. Respect system preference initially and persist a user's explicit choice.
- Keep the Corten brand mark and brand assets legible in both modes. Keep mode-independent document and email rendering intentional.

### Email signature

- Use one company signature for the whole team; do not inject personal staff names or job titles.
- Include it in outbound application email, including staff-composed/reply messages and system-generated customer messages, while avoiding duplicate signatures in quoted threads.
- Use the PDF's bilingual brand direction and approved company contact details. Keep the email markup compatible with common email clients.

### Print coverage

**Staff:** shipments and shipment detail; service requests and request detail; quotations; customer/company profile summaries where useful; invoices, payments, and customer account statements. Provide one-record printing and printing/export of all rows matching the active filters, not just the visible page.

**Customer:** shipment list/detail; service request list/detail; quotations; invoices, payment history, and account statement. Existing uploaded company documents remain downloadable/printable in their original form.

Do not add print actions to dashboard KPI cards, chat, notification inbox, email inbox, staff permissions, or system settings. Those screens do not represent a stable business record for a customer or operational report.

## Task Order

1. [01 — Audit and theme foundation](./01-theme-audit-and-foundation.md)
2. [02 — Public website dark mode](./02-public-website-dark-mode.md)
3. [03 — Customer portal dark mode](./03-customer-portal-dark-mode.md)
4. [04 — Operations admin dark mode](./04-operations-admin-dark-mode.md)
5. [05 — Company email signature template](./05-company-email-signature.md)
6. [06 — Attach signature to outbound email](./06-outbound-email-signature-integration.md)
7. [07 — Shared print and PDF foundation](./07-print-foundation.md)
8. [08 — Staff print workflows](./08-staff-print-workflows.md)
9. [09 — Customer print workflows](./09-customer-print-workflows.md)
10. [10 — Cross-product validation and release](./10-validation-and-release.md)

## Definition of Done

- Light and dark themes work across all three product surfaces, both locales, desktop, and mobile, with accessible contrast and complete interactive states.
- Every outbound product email has the company signature exactly once; supported languages render in the chosen locale.
- Staff and customers can preview and print one record or an entire filtered dataset on a dedicated, branded print page and save to PDF.
- Print output has correct pagination, repeatable headers, totals where applicable, clear date/filter context, and no navigation or screen-only controls.
- Authorization is enforced server-side for every printable record and export; bulk exports include only records the requesting user may view.
- No unrelated local work is included in this task package.
