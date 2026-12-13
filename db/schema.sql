-- The site's whole D1 schema in one file: every CREATE TABLE/INDEX from
-- migrations/0001..0004, all IF NOT EXISTS, so an environment that seeds a
-- fresh database from a single schema file (QA's tool smoke) gets the same
-- tables a `wrangler d1 migrations apply DB` gives preview and production.
-- Keep in step with migrations/ when a new migration lands.
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  google_sub TEXT UNIQUE,
  email TEXT,
  name TEXT,
  picture TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  product TEXT NOT NULL,
  status TEXT NOT NULL,
  period_end TEXT,
  provider_order_id TEXT,
  amount_usd REAL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS plans (
  tier TEXT PRIMARY KEY,
  price TEXT NOT NULL,
  practice_plan INTEGER NOT NULL DEFAULT 0,
  retest_tracking INTEGER NOT NULL DEFAULT 0,
  pass_days INTEGER
);
INSERT OR IGNORE INTO plans (tier, price, practice_plan, retest_tracking, pass_days) VALUES
  ('free', '$0', 0, 0, NULL),
  ('practice', '$6.99/mo', 1, 1, NULL),
  ('practice-annual', '$69/yr', 1, 1, NULL),
  ('range-program', '$19 once', 1, 0, 30);
CREATE TABLE IF NOT EXISTS shipsite_contact_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL,
  email TEXT,
  name TEXT,
  message TEXT NOT NULL,
  path TEXT,
  user_agent TEXT
);
CREATE TABLE IF NOT EXISTS test_results (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  lowest_note TEXT NOT NULL,
  highest_note TEXT NOT NULL,
  semitones INTEGER NOT NULL,
  voice_type TEXT NOT NULL,
  source TEXT NOT NULL,
  client_id TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_test_results_user_created ON test_results(user_id, created_at);
CREATE TABLE IF NOT EXISTS practice_plan_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  day_index INTEGER NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  target_low TEXT NOT NULL,
  target_high TEXT NOT NULL,
  generated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_plan_user_day ON practice_plan_items(user_id, day_index);
CREATE TABLE IF NOT EXISTS practice_progress (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES practice_plan_items(id),
  plan_item_id INTEGER NOT NULL REFERENCES practice_plan_items(id),
  day_index INTEGER NOT NULL,
  completed_at TEXT NOT NULL,
  UNIQUE(plan_item_id, day_index)
);
-- Guided-practice session quota (backend contract, POST /api/practice/session):
-- one row per user per calendar month.
CREATE TABLE IF NOT EXISTS practice_usage (
  user_ref TEXT NOT NULL,
  month TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_ref, month)
);
CREATE TABLE IF NOT EXISTS shipsite_events (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  path TEXT,
  props TEXT,
  occurred_at TEXT NOT NULL,
  sid TEXT
);
CREATE INDEX IF NOT EXISTS idx_shipsite_events_occurred_at ON shipsite_events (occurred_at);
