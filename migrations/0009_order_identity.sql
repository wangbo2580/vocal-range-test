-- Payment chain review: an order is identified by the provider's order id
-- (one activation per order, retries replayed without a second row), can be
-- recorded before its buyer signs in (keyed by buyer email), and keeps the
-- paid period after a cancellation.
ALTER TABLE orders ADD COLUMN buyer_email TEXT;

-- Earlier retries could record one order twice: keep the newest row of each
-- (a refund or cancellation is the later event), then enforce uniqueness.
DELETE FROM orders
WHERE provider_order_id IS NOT NULL
  AND id NOT IN (
    SELECT MAX(id) FROM orders WHERE provider_order_id IS NOT NULL GROUP BY provider_order_id
  );
CREATE UNIQUE INDEX IF NOT EXISTS orders_provider_order ON orders (provider_order_id) WHERE provider_order_id IS NOT NULL;

-- Orders the webhook recorded before the users row existed: attached to the
-- buyer's account on sign-in (auth.mjs claims them by email).
CREATE TABLE IF NOT EXISTS orders_pending (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  buyer_email TEXT NOT NULL,
  user_id TEXT,
  product TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  period_end TEXT,
  provider_order_id TEXT,
  amount_usd REAL,
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS orders_pending_provider_order ON orders_pending (provider_order_id) WHERE provider_order_id IS NOT NULL;
