-- Additive only. Moderation decisions, station map positions and local runtime state.
CREATE TABLE IF NOT EXISTS feedback_reviews(feedback TEXT PRIMARY KEY REFERENCES feedback ON DELETE CASCADE,status TEXT NOT NULL CHECK(status IN ('upheld','dismissed')),reviewer TEXT NOT NULL REFERENCES accounts,note TEXT NOT NULL,created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS directory_locations(service TEXT PRIMARY KEY REFERENCES service_directory ON DELETE CASCADE,lat REAL NOT NULL CHECK(lat BETWEEN -90 AND 90),lon REAL NOT NULL CHECK(lon BETWEEN -180 AND 180));
CREATE TABLE IF NOT EXISTS system_state(name TEXT PRIMARY KEY,value TEXT NOT NULL);
