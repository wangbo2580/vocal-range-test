-- Plan change (this build): the tiers are Free, Practice ($6.99/mo),
-- Practice annual ($69/yr) and the one-time Range Program ($19, 30 days of
-- guided practice). The old tiers stop being sold; a carried buyer keeps
-- their granted plan through the legacy mapping in backend/auth.mjs.
DELETE FROM plans WHERE tier IN ('pro', 'pro-annual', 'pass-30', 'practice-pass');
INSERT OR REPLACE INTO plans (tier, price, practice_plan, retest_tracking, pass_days) VALUES
  ('free', '$0', 0, 0, NULL),
  ('practice', '$6.99/mo', 1, 1, NULL),
  ('practice-annual', '$69/yr', 1, 1, NULL),
  ('range-program', '$19 once', 1, 0, 30);

-- Guided-practice session quota (backend contract, POST /api/practice/session):
-- one row per user per calendar month.
CREATE TABLE IF NOT EXISTS practice_usage (
  user_ref TEXT NOT NULL,
  month TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_ref, month)
);
