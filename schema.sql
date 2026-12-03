CREATE TABLE IF NOT EXISTS reports (
 id TEXT PRIMARY KEY, receipt TEXT NOT NULL UNIQUE, category TEXT NOT NULL,
 title TEXT NOT NULL, area TEXT NOT NULL, landmark TEXT NOT NULL, details TEXT NOT NULL,
 occurred TEXT NOT NULL, updated TEXT NOT NULL, state TEXT NOT NULL, lat REAL, lon REAL,
 reference TEXT NOT NULL, contact TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS reports_state ON reports(state,updated);
CREATE TABLE IF NOT EXISTS tips (
 id INTEGER PRIMARY KEY, report_id TEXT NOT NULL REFERENCES reports(id),
 message TEXT NOT NULL, contact TEXT NOT NULL, created TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS rate_windows (
  bucket TEXT PRIMARY KEY,
  expires INTEGER NOT NULL,
  attempts INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS rate_expiry ON rate_windows(expires);
