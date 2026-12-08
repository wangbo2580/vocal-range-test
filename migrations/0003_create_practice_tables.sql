CREATE TABLE IF NOT EXISTS practice_plan_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  day_index INTEGER NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  target_low TEXT NOT NULL,
  target_high TEXT NOT NULL,
  generated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_plan_user_day ON practice_plan_items(user_id, day_index);
CREATE TABLE IF NOT EXISTS practice_progress (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  plan_item_id INTEGER NOT NULL REFERENCES practice_plan_items(id),
  day_index INTEGER NOT NULL,
  completed_at TEXT NOT NULL,
  UNIQUE(plan_item_id, day_index)
);
