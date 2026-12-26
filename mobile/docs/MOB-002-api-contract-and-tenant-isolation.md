# MOB-002 — Unified Mobile API Contract & Tenant Isolation Specification

## 1. Source of Truth & Security Boundaries

- **Single Backend:** NileLink Next.js Worker on Cloudflare (`https://nilelinklogistics.com`) backed by **Cloudflare D1** and protected file storage.
- **No Mobile Database:** Never connect to D1 from the mobile device and never duplicate accounts or records in Firebase.
- **Server-Side Tenant Resolution:** Every customer route resolves `customerId` strictly from the authenticated server session (`getSessionFromRequest`), NEVER trusting a client-supplied company ID. Attempting to access Company A's request, quote, invoice, or document while authenticated as Company B returns `403` / `404` with zero data leakage.

## 2. Unified Error Taxonomy (`mobile/src/services/apiContract.ts`)

| HTTP / Transport | `NileLinkApiError.code` | Retryable | Auto-Retry Allowed | Client Action |
|---|---|---|---|---|
| `401` | `session_expired` | Yes (non-financial) | Single-flight refresh once | Run ONE `POST /api/auth/refresh` across concurrent requests; if refresh fails, wipe scope & prompt sign-in. |
| `403` | `forbidden` | No | No | Display permission / tenant denial without exposing hidden resource details. |
| `404` | `not_found` | No | No | Show clean "record not found or removed" state. |
| `409` | `conflict` | No | No | Prompt reload before retrying concurrent workflow edits. |
| `400` / `422` | `validation` | No | No | Render per-field `fieldErrors` inline while preserving form input. |
| `429` | `rate_limited` | Yes (manual) | No | Respect `Retry-After` (`retryAfterSeconds`) before allowing manual retry. |
| `5xx` | `server_error` | Yes | Only GET / non-financial idempotent writes | Never auto-retry financial decisions (`isFinancialDecision: true`). |
| Network / Timeout | `network_offline` | Yes | Only GET / non-financial idempotent writes | Preserve form state; query server result before re-submitting financial decisions. |

## 3. Idempotency & Account Switch Isolation

1. **Deterministic `Idempotency-Key`:** Unsafe writes (`POST /api/portal/requests`, `POST /api/portal/quotes/{id}/action`, `POST /api/portal/documents/upload`, `PUT /api/admin/requests/{id}/tracking`, `POST /api/admin/quotes`) attach header `Idempotency-Key: nl_<operation>_<fnv1a64(userId|operation|canonicalPayload)>`.
2. **Financial Decision Guard:** `submitQuoteDecision()` sets `isFinancialDecision: true`, guaranteeing zero automatic retries on `401`, `5xx`, or dropped connections.
3. **Account Switch Cleanup (`AccountScopeGuard`):** Switching `User A -> User B` or calling `logout()` immediately calls `AbortController.abort()` on all in-flight requests from User A, clears all scoped caches, and resets the refresh mutex.

## 4. Core Endpoint Contract Matrix (Anonymized Examples)

| Operation | Method & Path | Roles | Idempotency | Anonymized Response Shape |
|---|---|---|---|---|
| Session & Role | `GET /api/auth/me` | Authenticated | No | `{ "authenticated": true, "user": { "id": "u_anon_1", "role": "customer_admin" }, "customer": { "id": "c_anon_a", "companyName": "Sample Trading Co." } }` |
| Sign In | `POST /api/auth/login` | Public | No | `{ "success": true, "user": { "id": "u_anon_1", "role": "customer_admin" } }` |
| Refresh Session | `POST /api/auth/refresh` | Authenticated | Single-flight | `{ "success": true }` |
| List Requests | `GET /api/portal/requests` | Customer | No | `{ "requests": [{ "_id": "req_001", "trackingNumber": "NL-REQ-2026-0001", "status": "pending" }] }` |
| Create Request | `POST /api/portal/requests` | Customer | Required | `{ "success": true, "request": { "_id": "req_001", "trackingNumber": "NL-REQ-2026-0001" } }` |
| Request Tracking | `GET /api/portal/requests/{id}/tracking` | Customer (owner) | No | `{ "request": { "_id": "req_001", "status": "in_progress" }, "services": [] }` |
| Quote Details | `GET /api/portal/quotes/{id}` | Customer (owner) | No | `{ "success": true, "quote": { "_id": "qt_001", "currency": "EGP", "totalAmount": 14500 }, "items": [] }` |
| Quote Decision | `POST /api/portal/quotes/{id}/action` | Customer (owner) | Required (Financial) | `{ "success": true, "quote": { "_id": "qt_001", "status": "accepted" } }` |
| Financials | `GET /api/portal/financials` | Customer | No | `{ "invoices": [], "summary": { "totalDue": 0, "currency": "EGP" } }` |
| Notifications | `GET /api/portal/notifications` | Authenticated | No | `{ "notifications": [], "unreadCount": 0 }` |
| Staff Overview | `GET /api/admin/overview` | Staff / Super Admin | No | `{ "pendingRequests": 0, "pendingDocuments": 0 }` |
| Device Push | `POST /api/mobile/devices` | Authenticated | Upsert | `{ "success": true, "device": { "deviceId": "dev_01", "platform": "android" } }` |

## 5. Verified Contract Gaps Tracked Before Store Release

1. **Accounting Endpoints (`MOB-042`):** Live accounting APIs reside on `khaleddaidar012/nile_link_system` (`codex/accounting-workspace`) and will be verified directly before implementing `MOB-042`.
2. **Server-Side `Idempotency-Key` Enforcement:** Client sends deterministic `Idempotency-Key` headers today; server deduplication on `POST /api/portal/requests` and `POST /api/portal/documents/upload` should be verified before enabling `MOB-013` automatic retry queues.
3. **Login OTP Challenge (`MOB-005`):** Current D1 `/api/auth/login` issues a session after password verification; any future login OTP challenge must remain server-enforced rather than client-gated.
