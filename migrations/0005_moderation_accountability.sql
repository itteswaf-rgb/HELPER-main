CREATE TRIGGER IF NOT EXISTS audit_no_update BEFORE UPDATE ON audit
BEGIN
 SELECT RAISE(ABORT, 'Audit history is append-only');
END;

CREATE TRIGGER IF NOT EXISTS audit_no_delete BEFORE DELETE ON audit
BEGIN
 SELECT RAISE(ABORT, 'Audit history is append-only');
END;

CREATE TRIGGER IF NOT EXISTS audit_no_replace BEFORE INSERT ON audit
WHEN EXISTS (SELECT 1 FROM audit WHERE id=NEW.id)
BEGIN
 SELECT RAISE(ABORT, 'Audit history is append-only');
END;

CREATE TABLE IF NOT EXISTS account_complaints (
 id TEXT PRIMARY KEY,
 reporter TEXT NOT NULL REFERENCES accounts,
 subject TEXT NOT NULL REFERENCES accounts,
 department TEXT REFERENCES departments,
 reason TEXT NOT NULL CHECK(reason IN ('suspected_scam','impersonation','harassment','other')),
 details TEXT NOT NULL CHECK(length(details)<=1600),
 created INTEGER NOT NULL,
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','dismissed','concern_recorded')),
 reviewer TEXT REFERENCES accounts,
 reviewed INTEGER,
 review_note TEXT CHECK(length(review_note) BETWEEN 3 AND 1600),
 CHECK(reporter<>subject),
 CHECK((status='pending' AND reviewer IS NULL AND reviewed IS NULL AND review_note IS NULL)
    OR (status<>'pending' AND reviewer IS NOT NULL AND reviewer<>reporter AND reviewer<>subject
        AND reviewed IS NOT NULL AND review_note IS NOT NULL))
);

CREATE UNIQUE INDEX IF NOT EXISTS one_pending_account_complaint
 ON account_complaints(reporter,subject) WHERE status='pending';
CREATE INDEX IF NOT EXISTS account_complaints_reporter_created
 ON account_complaints(reporter,created DESC);
CREATE INDEX IF NOT EXISTS account_complaints_queue
 ON account_complaints(status,created DESC);

CREATE TRIGGER IF NOT EXISTS account_complaint_limit BEFORE INSERT ON account_complaints
WHEN (SELECT count(*) FROM account_complaints WHERE reporter=NEW.reporter AND created>NEW.created-3600000)>=5
BEGIN
 SELECT RAISE(ABORT, 'HELPER_COMPLAINT_LIMIT');
END;
