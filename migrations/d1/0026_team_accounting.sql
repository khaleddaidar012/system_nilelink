-- MOB-042: Team Accounting module tables (accounts directory, multi-currency ledger entries,
-- official customs exchange rates, and monthly reconciliation closes).
-- Additive migration compatible with existing Cloudflare D1 tables and WorkflowStore revisions.

CREATE TABLE accounting_accounts (
  id TEXT PRIMARY KEY NOT NULL,
  data TEXT NOT NULL CHECK (json_valid(data) AND json_type(data) = 'object'
    AND json_type(data, '$._id') IS 'text' AND json_extract(data, '$._id') = id),
  revision INTEGER NOT NULL DEFAULT 0 CHECK (revision >= 0),
  category TEXT GENERATED ALWAYS AS (json_extract(data, '$.category')) VIRTUAL NOT NULL,
  name TEXT GENERATED ALWAYS AS (json_extract(data, '$.name')) VIRTUAL NOT NULL,
  defaultCurrency TEXT GENERATED ALWAYS AS (json_extract(data, '$.defaultCurrency')) VIRTUAL NOT NULL,
  isArchived INTEGER GENERATED ALWAYS AS (coalesce(json_extract(data, '$.isArchived'), 0)) VIRTUAL NOT NULL,
  createdAt TEXT GENERATED ALWAYS AS (json_extract(data, '$.createdAt')) VIRTUAL
);

CREATE INDEX accounting_accounts_category_archive ON accounting_accounts(category, isArchived, name);
CREATE INDEX accounting_accounts_currency ON accounting_accounts(defaultCurrency);

CREATE TABLE accounting_entries (
  id TEXT PRIMARY KEY NOT NULL,
  data TEXT NOT NULL CHECK (json_valid(data) AND json_type(data) = 'object'
    AND json_type(data, '$._id') IS 'text' AND json_extract(data, '$._id') = id),
  revision INTEGER NOT NULL DEFAULT 0 CHECK (revision >= 0),
  accountId TEXT GENERATED ALWAYS AS (json_extract(data, '$.accountId')) VIRTUAL NOT NULL REFERENCES accounting_accounts(id),
  monthKey TEXT GENERATED ALWAYS AS (json_extract(data, '$.monthKey')) VIRTUAL NOT NULL,
  entryDate TEXT GENERATED ALWAYS AS (json_extract(data, '$.entryDate')) VIRTUAL NOT NULL,
  currency TEXT GENERATED ALWAYS AS (json_extract(data, '$.currency')) VIRTUAL NOT NULL,
  idempotencyKey TEXT GENERATED ALWAYS AS (json_extract(data, '$.idempotencyKey')) VIRTUAL,
  createdAt TEXT GENERATED ALWAYS AS (json_extract(data, '$.createdAt')) VIRTUAL
);

CREATE INDEX accounting_entries_account_month_currency ON accounting_entries(accountId, monthKey, currency, entryDate ASC);
CREATE INDEX accounting_entries_month_currency ON accounting_entries(monthKey, currency);
CREATE UNIQUE INDEX accounting_entries_idempotency
  ON accounting_entries(accountId, idempotencyKey)
  WHERE idempotencyKey IS NOT NULL;

CREATE TABLE accounting_exchange_rates (
  id TEXT PRIMARY KEY NOT NULL,
  data TEXT NOT NULL CHECK (json_valid(data) AND json_type(data) = 'object'
    AND json_type(data, '$._id') IS 'text' AND json_extract(data, '$._id') = id),
  revision INTEGER NOT NULL DEFAULT 0 CHECK (revision >= 0),
  currency TEXT GENERATED ALWAYS AS (json_extract(data, '$.currency')) VIRTUAL NOT NULL,
  effectiveDate TEXT GENERATED ALWAYS AS (json_extract(data, '$.effectiveDate')) VIRTUAL NOT NULL,
  createdAt TEXT GENERATED ALWAYS AS (json_extract(data, '$.createdAt')) VIRTUAL
);

CREATE INDEX accounting_exchange_rates_currency_date ON accounting_exchange_rates(currency, effectiveDate DESC, createdAt DESC);

CREATE TABLE accounting_month_closes (
  id TEXT PRIMARY KEY NOT NULL,
  data TEXT NOT NULL CHECK (json_valid(data) AND json_type(data) = 'object'
    AND json_type(data, '$._id') IS 'text' AND json_extract(data, '$._id') = id),
  revision INTEGER NOT NULL DEFAULT 0 CHECK (revision >= 0),
  accountId TEXT GENERATED ALWAYS AS (json_extract(data, '$.accountId')) VIRTUAL NOT NULL REFERENCES accounting_accounts(id),
  monthKey TEXT GENERATED ALWAYS AS (json_extract(data, '$.monthKey')) VIRTUAL NOT NULL,
  currency TEXT GENERATED ALWAYS AS (json_extract(data, '$.currency')) VIRTUAL NOT NULL,
  closedAt TEXT GENERATED ALWAYS AS (json_extract(data, '$.closedAt')) VIRTUAL
);

CREATE UNIQUE INDEX accounting_month_closes_unique
  ON accounting_month_closes(accountId, monthKey, currency);
