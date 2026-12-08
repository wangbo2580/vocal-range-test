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
  ('pro', '$5.99/mo', 1, 1, NULL),
  ('pro-annual', '$59.99/yr', 1, 1, NULL),
  ('pass', '$4.99 once', 1, 0, 30);
CREATE TABLE IF NOT EXISTS shipsite_contact_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL,
  email TEXT,
  name TEXT,
  message TEXT NOT NULL,
  path TEXT,
  user_agent TEXT
);
