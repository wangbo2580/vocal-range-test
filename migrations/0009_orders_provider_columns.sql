-- Orders remember the provider's product and subscription ids, so a later
-- renewal, cancellation or refund that carries no metadata still finds its row.
ALTER TABLE orders ADD COLUMN product_id TEXT;
ALTER TABLE orders ADD COLUMN provider_subscription_id TEXT;
