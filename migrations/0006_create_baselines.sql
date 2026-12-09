-- Cross-device saved range baselines for signed-in visitors (/account/ data).
CREATE TABLE IF NOT EXISTS baselines (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  lowest_note TEXT NOT NULL,
  highest_note TEXT NOT NULL,
  semitones INTEGER NOT NULL,
  voice_type TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_baselines_user_created ON baselines(user_id, created_at);
