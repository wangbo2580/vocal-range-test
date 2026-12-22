-- Additive. Existing orders, results, usage and progress remain intact.
CREATE TABLE IF NOT EXISTS range_selections(
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id),
  result_id INTEGER NOT NULL REFERENCES test_results(id), low INTEGER NOT NULL,
  high INTEGER NOT NULL CHECK(high>low), chosen_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS vrt_choices ON range_selections(user_id,id);
CREATE TABLE IF NOT EXISTS training_sessions(
  user_id INTEGER NOT NULL, attempt TEXT NOT NULL, order_id INTEGER NOT NULL REFERENCES orders(id),
  starts TEXT NOT NULL, selection_id INTEGER REFERENCES range_selections(id) ON DELETE SET NULL,
  day_no INTEGER NOT NULL, phase TEXT NOT NULL, targets TEXT NOT NULL,
  cents TEXT NOT NULL, score REAL NOT NULL, finished TEXT NOT NULL, units INTEGER NOT NULL CHECK(units IN (0,1)),
  PRIMARY KEY(user_id,attempt)
);
CREATE INDEX IF NOT EXISTS vrt_meter ON training_sessions(user_id,order_id,starts);
CREATE INDEX IF NOT EXISTS vrt_history ON training_sessions(user_id,order_id,finished);
CREATE UNIQUE INDEX IF NOT EXISTS vrt_once ON training_sessions(order_id,phase) WHERE phase IN ('baseline','final');
CREATE TABLE IF NOT EXISTS payment_receipts(
  event_id TEXT PRIMARY KEY, provider_order_id TEXT NOT NULL, event_type TEXT NOT NULL,
  occurred_at TEXT NOT NULL, period_end TEXT, txn TEXT
);
CREATE INDEX IF NOT EXISTS vrt_receipts ON payment_receipts(provider_order_id,event_type,occurred_at);
CREATE TABLE IF NOT EXISTS checkout_links (
  ref TEXT PRIMARY KEY, session_id TEXT NOT NULL UNIQUE REFERENCES checkouts(session_id)
);
CREATE TABLE IF NOT EXISTS legacy_meter(
  user_id INTEGER NOT NULL, month TEXT NOT NULL, used INTEGER NOT NULL, PRIMARY KEY(user_id,month)
);
-- Freeze old counters once, never combine the two legacy paths by addition.
INSERT OR IGNORE INTO legacy_meter(user_id,month,used)
SELECT uid, m, max(n) FROM (
 SELECT CAST(user_ref AS INTEGER) uid,month m,count n FROM practice_usage
 UNION ALL
 SELECT user_id,substr(completed_at,1,7),count(*) FROM practice_progress GROUP BY user_id,substr(completed_at,1,7)
) GROUP BY uid,m;
CREATE INDEX IF NOT EXISTS vrt_orders_user ON orders(user_id,status);
CREATE INDEX IF NOT EXISTS vrt_checkout_user ON checkouts(user_id,opened_at);
