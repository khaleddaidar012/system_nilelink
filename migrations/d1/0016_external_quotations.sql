CREATE TABLE external_quotations (
  id TEXT PRIMARY KEY NOT NULL,
  fingerprint TEXT NOT NULL,
  data TEXT NOT NULL CHECK (json_valid(data)),
  created_at TEXT NOT NULL,
  replied_at TEXT,
  replied_by TEXT,
  reply_fingerprint TEXT
);
CREATE INDEX external_quotations_queue ON external_quotations(replied_at, created_at DESC);
