-- A dispatch link remains the historical case/person relationship. Each new offer has its own lifecycle.
CREATE TABLE IF NOT EXISTS responder_duty (
 responder TEXT PRIMARY KEY REFERENCES accounts, status TEXT NOT NULL CHECK(status IN ('available','unavailable','off_duty','busy')),
 changed_by TEXT NOT NULL REFERENCES accounts, changed INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS responder_work (
 id TEXT PRIMARY KEY, report TEXT NOT NULL REFERENCES incident_cases, responder TEXT NOT NULL REFERENCES accounts,
 origin TEXT NOT NULL DEFAULT 'dispatch' CHECK(origin IN ('dispatch','legacy','handover')),
 team TEXT REFERENCES teams, assigned_by TEXT NOT NULL REFERENCES accounts, offered INTEGER NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('legacy','pending','accepted','rejected','transferred','completed','released')),
 accepted INTEGER, rejected INTEGER, rejection_reason TEXT, first_update INTEGER, ended INTEGER,
 outcome TEXT CHECK(outcome IN ('assistance_provided','referred','unable_to_complete','other')),
 completion_note TEXT, completed_by TEXT REFERENCES accounts
);
CREATE UNIQUE INDEX IF NOT EXISTS responder_work_open ON responder_work(report,responder)
 WHERE state IN ('legacy','pending','accepted');
CREATE INDEX IF NOT EXISTS responder_work_person ON responder_work(responder,state);
CREATE INDEX IF NOT EXISTS responder_work_period ON responder_work(offered,team);
CREATE INDEX IF NOT EXISTS responder_work_case ON responder_work(report,responder,offered);
-- Replaying this migration preserves previous decisions and never infers acceptance or completion.
INSERT INTO responder_work(id,report,responder,team,assigned_by,offered,state,origin)
 SELECT lower(hex(randomblob(16))),a.report,a.responder,a.team,a.assigned_by,a.created,'legacy','legacy'
 FROM assignments a WHERE NOT EXISTS
 (SELECT 1 FROM responder_work w WHERE w.report=a.report AND w.responder=a.responder);
CREATE TABLE IF NOT EXISTS work_handovers (
 id TEXT PRIMARY KEY, source TEXT NOT NULL REFERENCES responder_work, target TEXT NOT NULL REFERENCES accounts,
 target_team TEXT REFERENCES teams, requested_by TEXT NOT NULL REFERENCES accounts, reason TEXT NOT NULL, requested INTEGER NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('pending','accepted','rejected','cancelled')),
 decided_by TEXT REFERENCES accounts, decided INTEGER, decision_note TEXT, successor TEXT REFERENCES responder_work
);
CREATE UNIQUE INDEX IF NOT EXISTS handover_outstanding ON work_handovers(source) WHERE state='pending';
CREATE INDEX IF NOT EXISTS handover_recipient ON work_handovers(target,state);
CREATE TRIGGER IF NOT EXISTS record_first_responder_update AFTER INSERT ON case_history
 WHEN NEW.kind IN ('status','update','worsening','injuries','help arrived','false alarm')
 BEGIN
  UPDATE responder_work SET first_update=NEW.created WHERE report=NEW.report AND responder=NEW.actor
   AND state='accepted' AND first_update IS NULL;
 END;
CREATE TABLE IF NOT EXISTS case_confidence (
 report TEXT PRIMARY KEY REFERENCES incident_cases, version TEXT NOT NULL,
 score REAL CHECK(score BETWEEN 0 AND 1), basis TEXT NOT NULL,
 review_requested INTEGER NOT NULL CHECK(review_requested IN (0,1))
);
CREATE VIEW IF NOT EXISTS current_case_assignments AS
 SELECT a.*,w.id AS work_id,w.state AS work_state FROM assignments a
 JOIN incident_cases c ON c.report_id=a.report
 JOIN responder_work w ON w.id=(SELECT latest.id FROM responder_work latest
  WHERE latest.report=a.report AND latest.responder=a.responder ORDER BY latest.rowid DESC LIMIT 1)
 WHERE w.state IN ('legacy','pending','accepted') OR
 (w.state IN ('completed','released') AND c.stage IN ('Resolved','False / Needs Review'));
CREATE VIEW IF NOT EXISTS responder_availability AS
 SELECT u.id,u.name,u.department,d.changed,d.changed_by,coalesce(d.status,'unreported') AS duty,
 CASE WHEN EXISTS(SELECT 1 FROM responder_work w JOIN incident_cases c ON c.report_id=w.report
  WHERE w.responder=u.id AND w.state='accepted' AND c.stage NOT IN ('Resolved','False / Needs Review'))
 THEN 'busy' ELSE coalesce(d.status,'unreported') END AS availability
 FROM accounts u LEFT JOIN responder_duty d ON d.responder=u.id WHERE u.role='responder' AND u.status='active';
-- D1 batch has no application callback between statements. Fail the entire transaction if a prerequisite changed.
CREATE VIEW IF NOT EXISTS operations_precondition AS SELECT 1 AS satisfied;
CREATE TRIGGER IF NOT EXISTS enforce_operations_precondition INSTEAD OF INSERT ON operations_precondition
 WHEN NEW.satisfied IS NOT 1 BEGIN SELECT RAISE(ABORT,'HELPER_OPERATIONS_CONFLICT'); END;
-- Existing closure paths include reporter updates, staff status and review decisions.
CREATE TRIGGER IF NOT EXISTS release_closed_case_work AFTER UPDATE OF stage ON incident_cases
 WHEN NEW.stage IN ('Resolved','False / Needs Review') AND OLD.stage <> NEW.stage
 BEGIN
  UPDATE work_handovers SET state='cancelled',decided=NEW.changed,decision_note='Case closed or held'
   WHERE state='pending' AND source IN (SELECT id FROM responder_work WHERE report=NEW.report_id);
  UPDATE responder_work SET state='released',ended=NEW.changed WHERE report=NEW.report_id AND state IN ('pending','accepted','legacy');
 END;
