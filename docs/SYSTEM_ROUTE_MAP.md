# NileLink Logistics — System Route Hierarchy Map (Task 76)

Complete route map for both internal scopes (**Staff / Admin `/admin/*`** and **Customer Portal `/portal/*`**).
Every internal page uses this map via `lib/navigation/route-map.ts` and `components/shared/SystemPageNavBar.tsx` to provide:
- **`Home` button**: returns to the scope's home page (`/admin` for staff, `/portal` for customers).
- **`Back` button**: goes **1 step back** like a browser (`router.back()`), falling back safely to the route's defined `Parent Fallback` when opened directly from a URL or new tab.

## 1. Staff & Admin Scope (`/admin`) — Home: `/admin`

| Route | Screen | Parent Fallback |
|---|---|---|
| `/admin` | Workspace (Home) | — (isHome) |
| `/admin/requests` | Service Requests | `/admin` |
| `/admin/requests/[id]` | Request Details | `/admin/requests` |
| `/admin/requests/[id]/quote` | Create / Edit Quote for Request | `/admin/requests/[id]` |
| `/admin/external-quotations` | External Quotations | `/admin` |
| `/admin/quotes` | Quotations | `/admin` |
| `/admin/operations` | Operations / Shipments | `/admin` |
| `/admin/coming-soon/[module]` | Shipment Data / Modules | `/admin` |
| `/admin/shipments/[id]` | Shipment Details (Task 81) | `/admin/coming-soon/shipments` |
| `/admin/shipment-registry` | Shipment Registry (Task 74) | `/admin` |
| `/admin/shipment-registry/[id]` | Shipment Registry Details (Task 74) | `/admin/shipment-registry` |
| `/admin/customers` | Accounts & Companies | `/admin` |
| `/admin/customers/[id]` | Company Profile & Sub-Accounts | `/admin/customers` |
| `/admin/documents/review` | Document Review | `/admin` |
| `/admin/invoices` | Invoices | `/admin` |
| `/admin/shipment-invoices` | Shipment Invoices | `/admin` |
| `/admin/shipment-invoices/[id]` | Shipment Invoice Details | `/admin/shipment-invoices` |
| `/admin/accounts-ready` | Staff / Transfer Requests | `/admin` |
| `/admin/drive` | NileLink Logistics Drive | `/admin` |
| `/admin/chat` | Internal Chat | `/admin` |
| `/admin/mailbox` | Mailbox | `/admin` |
| `/admin/activity` | Activity Log | `/admin` |
| `/admin/notifications` | Notifications | `/admin` |
| `/admin/pricing` | Pricing Rules | `/admin` |
| `/admin/staff` | Staff Management | `/admin` |
| `/admin/my-settings` | My Settings | `/admin` |
| `/admin/settings` | System Settings | `/admin` |
| `/admin/system/backups` | System Backups | `/admin` |

## 2. Customer Portal Scope (`/portal`) — Home: `/portal`

| Route | Screen | Parent Fallback |
|---|---|---|
| `/portal` | Client Dashboard (Home) | — (isHome) |
| `/portal/requests` | Service Requests | `/portal` |
| `/portal/requests/[id]` | Request Details | `/portal/requests` |
| `/portal/requests/new` | New Service Request Selector | `/portal/requests` |
| `/portal/requests/new/sea-freight` | New Sea Freight Request | `/portal/requests/new` |
| `/portal/requests/new/air-freight` | New Air Freight Request | `/portal/requests/new` |
| `/portal/requests/new/land-freight` | New Land Freight Request | `/portal/requests/new` |
| `/portal/requests/new/customs-clearance` | New Customs Clearance Request | `/portal/requests/new` |
| `/portal/requests/new/inland-transportation` | New Inland Transportation Request | `/portal/requests/new` |
| `/portal/requests/new/warehousing` | New Warehousing Request | `/portal/requests/new` |
| `/portal/requests/new/general-inquiry` | New General Inquiry | `/portal/requests/new` |
| `/portal/requests/new/details` | Request Details Wizard Step | `/portal/requests/new` |
| `/portal/shipments` | My Shipments (Task 87) | `/portal` |
| `/portal/shipments/[id]` | Shipment Details (Task 87) | `/portal/shipments` |
| `/portal/quotes` | Quotes | `/portal` |
| `/portal/quotes/[id]` | Quote Details | `/portal/quotes` |
| `/portal/documents` | Legal Documents | `/portal` |
| `/portal/financials` | Financials & Invoices | `/portal` |
| `/portal/chat` | Messages / Chat | `/portal` |
| `/portal/notifications` | Notifications | `/portal` |
| `/portal/profile` | Company Profile | `/portal` |
| `/portal/sub-accounts` | Company Sub-Accounts (Task 84) | `/portal` |
| `/portal/verification` | Account Verification | `/portal` |
