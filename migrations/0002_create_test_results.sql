CREATE TABLE IF NOT EXISTS test_results (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  lowest_note TEXT NOT NULL,
  highest_note TEXT NOT NULL,
  semitones INTEGER NOT NULL,
  voice_type TEXT NOT NULL,
  source TEXT NOT NULL,
  client_id TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_test_results_user_created ON test_results(user_id, created_at);
