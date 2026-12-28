-- MOB-040: Shared Account Deletion & Privacy Tombstones (iOS, Android & Web).
-- Additive migration compatible with Cloudflare D1 tables and backup-restore suppression.

CREATE TABLE account_deletion_requests (
  id TEXT PRIMARY KEY NOT NULL,
  trackingReference TEXT NOT NULL UNIQUE,
  userId TEXT NOT NULL,
  customerId TEXT,
  emailHash TEXT NOT NULL,
  idempotencyKey TEXT NOT NULL UNIQUE,
  sourceChannel TEXT NOT NULL CHECK (sourceChannel IN ('ios', 'android', 'web')),
  accountKind TEXT NOT NULL CHECK (accountKind IN ('sub_account', 'company_admin', 'sole_admin', 'staff')),
  status TEXT NOT NULL CHECK (status IN ('completed', 'pending_admin_transfer', 'failed')),
  transferredToUserId TEXT,
  nominatedSuccessorEmailHash TEXT,
  expectedCompletionDays INTEGER NOT NULL DEFAULT 0,
  retentionSummaryJson TEXT NOT NULL CHECK (json_valid(retentionSummaryJson)),
  requestedAt TEXT NOT NULL,
  completedAt TEXT,
  updatedAt TEXT NOT NULL
);

CREATE INDEX account_deletion_requests_user ON account_deletion_requests(userId, requestedAt DESC);
CREATE INDEX account_deletion_requests_email_hash ON account_deletion_requests(emailHash);

CREATE TABLE account_deletion_tombstones (
  userId TEXT PRIMARY KEY NOT NULL,
  emailHash TEXT NOT NULL UNIQUE,
  trackingReference TEXT NOT NULL,
  deletedAt TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT 'user_requested'
);

CREATE INDEX account_deletion_tombstones_deleted_at ON account_deletion_tombstones(deletedAt DESC);
