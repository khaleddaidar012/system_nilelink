# Task 09 — Customer Portal Print Workflows

**Status:** complete

**Priority:** high

**Dependencies:** [07 — Print foundation](./07-print-foundation.md)

## Objective

Let customers print or save the business records available to them from the portal, using the same professional output foundation as staff.

## Print Coverage

| Customer area | One-record output | All filtered rows |
|---|---|---|
| Shipments | Shipment summary/detail | Customer's shipment register matching current filters |
| Service requests | Request summary/detail | Customer's request register matching current filters |
| Quotations | Branded quotation and line-item breakdown | Customer's quotation register matching current filters |
| Financials | Invoice or receipt | Customer's invoice/payment history matching current filters |
| Account statement | Date-bounded customer statement | One statement per customer; never expose another customer's ledger |
| Company documents | Open/download/print original uploaded file | No combined re-rendering of source documents |

## Acceptance Criteria

- Customers can open a dedicated print preview for one accessible record or all matching rows in their own account.
- Filtered exports include all matching records, not just the visible page.
- Server checks enforce customer ownership even if a record ID or export URL is changed.
- Staff-only comments, internal approval notes, and private operational fields never appear.
- Documents, invoices, quotations, and statements use the selected locale and clear company branding.
- A customer on mobile can preview, print through the device, or save a PDF without losing filters.
