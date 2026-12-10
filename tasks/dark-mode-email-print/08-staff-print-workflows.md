# Task 08 — Staff Print Workflows

**Status:** complete

**Priority:** high

**Dependencies:** [07 — Print foundation](./07-print-foundation.md)

## Objective

Add print/preview/export to staff modules that produce operational or customer-shareable records.

## Print Coverage

| Staff area | One-record output | All filtered rows |
|---|---|---|
| Shipments | Shipment summary/detail | Shipment register matching current filters |
| Service requests | Request summary/detail and history | Request register matching current filters |
| Quotations | Branded quotation | Quotation list where staff needs a working register |
| Customer/company profile | Customer profile summary when explicitly requested | Customer/company directory when useful for operations |
| Invoices and billing | Invoice/receipt | Invoice/payment register matching current filters |
| Account statements | One customer's date-bounded statement | Statements remain per customer; do not combine customer ledgers into one printout |

## Explicit Exclusions

- Dashboard KPI cards, chats, notification inbox, mail inbox, staff permissions, system settings, and backup screens have no print action in this scope.
- Document review opens/prints the original uploaded file; it does not recreate that file as a report.

## Acceptance Criteria

- Print actions appear only on covered lists and record details, with clear labels for Print, Preview, and PDF.
- A list export honors search, date range, status, customer, and other active filters and includes every authorized match across pagination.
- Single-record output includes a stable reference number, customer, dates, status, relevant shipment/request/financial details, and audit/history fields appropriate to that document.
- Quotations, invoices, receipts, and statements use their approved customer-facing formats and currency totals.
- Sensitive internal notes and staff-only fields are excluded from customer-shareable outputs unless the user has explicitly selected an internal report format.
- Arabic and English outputs retain correct RTL/LTR layout and currency/date formatting.
