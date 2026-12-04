-- A provider response can identify an accepted email. Delivery is a separate event.
CREATE TABLE IF NOT EXISTS email_acceptance (
 delivery_id TEXT PRIMARY KEY REFERENCES delivery(id) ON DELETE CASCADE,
 provider_message_id TEXT NOT NULL,
 accepted_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS email_acceptance_message ON email_acceptance(provider_message_id);
