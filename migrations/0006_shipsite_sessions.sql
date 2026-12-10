-- Buyer sessions in the shape the platform's real-use checks sign in through
-- (owner-accounts.md): QA inserts a row and sets the shipsite_session cookie;
-- the checkout route reads the session as /api/auth/me does. The site's own
-- Google sign-in writes the same shape (token_hash = hex SHA-256 of the
-- cookie token); the legacy `sessions` table keeps working beside it.
CREATE TABLE IF NOT EXISTS shipsite_sessions (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  user_sub TEXT NOT NULL,
  user_email TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

-- One provider webhook event is handled once: its provider event id lives
-- here, so a retried delivery never grants a plan twice.
CREATE TABLE IF NOT EXISTS webhook_events (
  provider_event_id TEXT PRIMARY KEY,
  handled_at TEXT NOT NULL
);
