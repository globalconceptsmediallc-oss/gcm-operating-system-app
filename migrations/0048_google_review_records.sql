-- =========================================================
-- Global Concepts Media Operating System
-- File: migrations/0048_google_review_records.sql
-- Version: 1.0.0
-- Additive review ledger. No historical email or client data is rewritten.
-- =========================================================
CREATE TABLE IF NOT EXISTS google_review_batches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  workspace_key TEXT NOT NULL,
  client_id INTEGER NOT NULL REFERENCES clients(id),
  source_intake_id INTEGER NOT NULL REFERENCES email_intake(id),
  operation_token TEXT NOT NULL,
  recorded_by TEXT NOT NULL,
  profile_total INTEGER CHECK(profile_total IS NULL OR profile_total >= 0),
  profile_rating REAL CHECK(profile_rating IS NULL OR profile_rating BETWEEN 1 AND 5),
  profile_observed_on TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(workspace_key, source_intake_id),
  CHECK((profile_total IS NULL AND profile_rating IS NULL AND profile_observed_on IS NULL)
     OR (profile_total IS NOT NULL AND profile_rating IS NOT NULL AND profile_observed_on IS NOT NULL))
);
CREATE TABLE IF NOT EXISTS google_review_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  workspace_key TEXT NOT NULL,
  client_id INTEGER NOT NULL REFERENCES clients(id),
  source_intake_id INTEGER NOT NULL REFERENCES email_intake(id),
  review_key TEXT NOT NULL,
  platform_review_id TEXT,
  reviewer TEXT NOT NULL,
  rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
  review_date TEXT,
  review_month TEXT NOT NULL,
  date_basis TEXT NOT NULL CHECK(date_basis IN ('review_date','notification_date')),
  review_text TEXT NOT NULL DEFAULT '',
  response_status TEXT NOT NULL CHECK(response_status IN ('unverified','pending','published')),
  response_verified_at TEXT,
  response_verified_by TEXT,
  recorded_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(workspace_key, client_id, review_key),
  UNIQUE(workspace_key, client_id, platform_review_id),
  CHECK((response_status = 'published' AND response_verified_at IS NOT NULL AND response_verified_by IS NOT NULL)
     OR (response_status <> 'published' AND response_verified_at IS NULL AND response_verified_by IS NULL))
);
CREATE TABLE IF NOT EXISTS google_review_batch_items (
  batch_id INTEGER NOT NULL REFERENCES google_review_batches(id),
  review_id INTEGER NOT NULL REFERENCES google_review_records(id),
  PRIMARY KEY(batch_id, review_id)
);
CREATE INDEX IF NOT EXISTS idx_google_review_records_month
  ON google_review_records(workspace_key,client_id,review_month);
CREATE INDEX IF NOT EXISTS idx_google_review_records_status
  ON google_review_records(workspace_key,client_id,response_status);
CREATE INDEX IF NOT EXISTS idx_google_review_batches_profile
  ON google_review_batches(workspace_key,client_id,profile_observed_on);
