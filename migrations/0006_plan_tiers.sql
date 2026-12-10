-- Migration 0006: the pricing contract's tiers (2026-12 plan). The Range
-- Builder sells at $9/month and $89/year; the 30-Day Range Program is a one-
-- time $19.99. The carried launch prices ($5.99/$59.99, pass at $4.99) are
-- replaced; buyers keep their granted plans — orders rows are untouched, and
-- entitlements accept both the legacy practice-pass product and pass-30.
UPDATE plans SET price = '$9/mo' WHERE tier = 'pro';
UPDATE plans SET price = '$89/yr' WHERE tier = 'pro-annual';
UPDATE plans SET tier = 'pass-30', price = '$19.99 once', pass_days = 30 WHERE tier IN ('pass', 'practice-pass');
INSERT OR IGNORE INTO plans (tier, price, practice_plan, retest_tracking, pass_days)
  VALUES ('pass-30', '$19.99 once', 1, 0, 30);
