# MOB-040 — Privacy Policy, Data Inventory & Shared Account Deletion Governance

## 1. Public Store-Review URLs (Unauthenticated, Bilingual AR/EN)
- **Privacy Policy (Arabic):** `https://nilelinklogistics.com/ar/privacy`
- **Privacy Policy (English):** `https://nilelinklogistics.com/en/privacy`
- **Public Account Deletion Portal (Arabic):** `https://nilelinklogistics.com/ar/delete-account`
- **Public Account Deletion Portal (English):** `https://nilelinklogistics.com/en/delete-account`
- **In-App Account Deletion Path:** `Account → Settings → Delete Account` (`portal_delete_account`)
- **Non-Sensitive Status Lookup Endpoint:** `GET /api/public/account-deletion/status?ref=NL-DEL-YYYYMMDD-XXXXXX`

## 2. Data Inventory (Google Play Data Safety & Apple App Privacy Alignment)
| Data Category | Exact Fields Collected | Purpose | Shared with 3rd Parties? | Deletion / Retention Behavior |
|---|---|---|---|---|
| Identity & Contact | `firstName`, `lastName`, `email`, `phone`, `username`, `avatarUrl` | Authentication, OTP verification, operations contact | No (Cloudflare infrastructure only) | **Erased immediately** (`status: deleted`, synthetic erased email, cleared credentials) |
| Company & KYC | `companyName`, `commercialRegisterNumber`, `taxCardNumber`, `address`, KYC docs | Customs clearance, statutory invoicing | No | Preserved for remaining active company members when a sub-account deletes; statutory tax docs anonymized & retained 5 years |
| Shipments, Quotes & Invoices | `customer_requests`, `quotes`, `invoices`, `payments` | Freight execution & billing | No | Statutory commercial/tax retention: **5 years** (Egyptian law), with deleted user's personal identity scrubbed |
| Messages & Files | `chat_messages`, `documents` | Customer–operations coordination | No | User removed from `chat_members` immediately; local device drafts & temporary scan files wiped immediately |
| Device & Push Identifiers | `deviceId`, `pushToken` (FCM/APNs), `soundPreference`, `locale` | Shipment/quote/invoice push notifications | FCM / APNs delivery transport only (zero sensitive payloads) | **Revoked immediately** (`revokedAt = now()`) on logout or account deletion; buffered notifications cancelled |
| Crash & Diagnostics | Non-PII connectivity/error codes | App reliability | No third-party ad/analytics SDKs | Zero PII; never linked to advertising IDs (`IDFA`/`AAID` not collected; ATT not required) |

## 3. Shared Account Deletion Contract (iOS, Android & Public Web)
- **Authenticated Preflight:** `GET /api/auth/account-deletion`
- **Authenticated Deletion (iOS / Android / Signed-in Web):** `POST /api/auth/account-deletion` (requires `currentPassword` + `Idempotency-Key` header + same-origin / Bearer token).
- **Public Web Deletion (works after uninstalling mobile app):** `POST /api/public/account-deletion` (requires `email` + `password` + `Idempotency-Key` header + rate limit).
- **Sub-Account Isolation:** Deleting a sub-account (`role: "customer"` / `isSubAccount: true`) erases ONLY that user and strictly preserves the parent company (`customers`) and all other members.
- **Sole Company Admin Handling:**
  - If other active same-company members exist, prompts admin handoff (`transferAdminToUserId` strictly validated for same `customerId`; cross-company rejected `403`).
  - If no other active members exist, allows non-blocking deletion with explicit `soleAdminClosureConfirmed: true` (and optional `nominatedSuccessorEmail`).
- **Idempotency & Resume Safety:** Re-sending the same `Idempotency-Key` returns `200 replayed: true` with the identical non-sensitive tracking reference (`NL-DEL-...`) and zero duplicate mutations.
- **Local Mobile Device Wipe:** On confirmed deletion, mobile immediately wipes auth session metadata, biometric binding, encrypted offline cache, pending upload queue + temporary scan files, chat drafts, and local push device registration.

## 4. Backup-Restore Resurrection Prevention
- Every completed deletion writes a non-reversible SHA-256 tombstone into `account_deletion_tombstones` (`userId`, `emailHash`, `trackingReference`, `deletedAt`).
- Post-restore SOP invokes `applyDeletionTombstones(db)` (`lib/workflows/account-deletion.ts`) immediately after any D1 backup restore to re-scrub any restored deleted user rows and revoke restored push tokens before traffic resumes.
