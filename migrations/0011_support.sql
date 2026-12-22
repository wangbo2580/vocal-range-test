CREATE TABLE IF NOT EXISTS vrt_ticket_state (
 message_id INTEGER PRIMARY KEY REFERENCES shipsite_contact_messages(id) ON DELETE CASCADE,
 seen_at TEXT, closed_at TEXT, held INTEGER NOT NULL DEFAULT 0 CHECK(held IN (0,1))
);
CREATE INDEX IF NOT EXISTS vrt_ticket_age ON vrt_ticket_state(held,closed_at);
CREATE INDEX IF NOT EXISTS vrt_log_age ON shipsite_events(occurred_at);
