-- The plan's practice pass tier is "practice-pass" ($4.99 once), not "pass".
-- The carried schema seeded it as 'pass'; rename the row. Any order already
-- granted under the old id keeps working: entitlement lookups normalise it.
DELETE FROM plans WHERE tier = 'pass';
INSERT OR REPLACE INTO plans (tier, price, practice_plan, retest_tracking, pass_days)
  VALUES ('practice-pass', '$4.99 once', 1, 0, 30);
