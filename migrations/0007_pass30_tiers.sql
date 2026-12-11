-- Migration 0007: the approved pricing contract's final tiers. Pro sells at
-- $9.99/month and the annual plan at $99/year; the one-time pass is tier id
-- "pass30" ($19.99 once). Migration 0006's intermediate prices ($9/$89) and
-- the pass-30 id are replaced. Orders rows are untouched — entitlement
-- lookups still accept the legacy product ids (practice-pass, pass-30), so
-- every buyer keeps the plan they paid for.
UPDATE plans SET price = '$9.99/mo' WHERE tier = 'pro';
UPDATE plans SET price = '$99/yr' WHERE tier = 'pro-annual';
UPDATE plans SET tier = 'pass30' WHERE tier IN ('pass', 'practice-pass', 'pass-30');
UPDATE plans SET price = '$19.99 once', pass_days = 30 WHERE tier = 'pass30';
INSERT OR IGNORE INTO plans (tier, price, practice_plan, retest_tracking, pass_days)
  VALUES ('pass30', '$19.99 once', 1, 0, 30);
