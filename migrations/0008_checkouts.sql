-- One row per checkout the Worker opened with the payment platform, so an
-- abandoned checkout can be told from a paid one by the platform's own word
-- (the webhook), never by a timeout alone. A row is "opened" until the
-- provider says completed (paid) or expired (expired unpaid).
-- remind_consent is 0 unless the buyer explicitly agreed to a reminder at
-- checkout; nothing is ever sent without it, and at most one reminder is
-- recorded (reminded_at).
CREATE TABLE IF NOT EXISTS checkouts (
  session_id TEXT PRIMARY KEY,
  user_id INTEGER,
  tier TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'opened',
  provider_order_id TEXT,
  expires_at TEXT,
  opened_at TEXT NOT NULL,
  remind_consent INTEGER NOT NULL DEFAULT 0,
  reminded_at TEXT,
  settled_at TEXT
);
CREATE INDEX IF NOT EXISTS checkouts_opened_at ON checkouts (opened_at);
CREATE INDEX IF NOT EXISTS checkouts_order ON checkouts (provider_order_id);
