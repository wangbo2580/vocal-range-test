-- Rename the one-time tier from 'pass' to 'practice-pass' (pricing contract 1.3).
DELETE FROM plans WHERE tier = 'pass';
INSERT OR IGNORE INTO plans (tier, price, practice_plan, retest_tracking, pass_days)
  VALUES
  ('free', '$0', 0, 0, NULL),
  ('pro', '$5.99/mo', 1, 1, NULL),
  ('pro-annual', '$59.99/yr', 1, 1, NULL),
  ('practice-pass', '$4.99 once', 1, 0, 30);
