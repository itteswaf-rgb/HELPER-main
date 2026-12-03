PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS departments (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE);
INSERT OR IGNORE INTO departments VALUES ('police','Police'),('fire','Fire Department'),('medical','Medical Services'),('ambulance','Ambulance Services'),('army','Army'),('disaster','Disaster Response'),('other','Other emergency agencies');
CREATE TABLE IF NOT EXISTS accounts (
 id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE COLLATE NOCASE, phone TEXT NOT NULL UNIQUE,
 password TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'citizen' CHECK(role IN ('citizen','responder','supervisor','agency_admin','system_admin','super_admin')),
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','active','rejected','suspended','banned','inactive','deleted')),
 department TEXT REFERENCES departments, designation TEXT, office TEXT, document_type TEXT NOT NULL, document_enc TEXT,
 email_ok INTEGER NOT NULL DEFAULT 0, phone_ok INTEGER NOT NULL DEFAULT 0, identity_ok INTEGER NOT NULL DEFAULT 0,
 failed INTEGER NOT NULL DEFAULT 0, locked_until INTEGER NOT NULL DEFAULT 0, mfa TEXT NOT NULL DEFAULT 'email', totp_enc TEXT,
 preferences TEXT NOT NULL DEFAULT '{}', created INTEGER NOT NULL, last_login INTEGER, avatar TEXT);
CREATE INDEX IF NOT EXISTS accounts_status ON accounts(status,department,role);
CREATE TABLE IF NOT EXISTS challenges (id TEXT PRIMARY KEY, account TEXT NOT NULL REFERENCES accounts ON DELETE CASCADE,
 purpose TEXT NOT NULL, digest TEXT NOT NULL, expires INTEGER NOT NULL, tries INTEGER NOT NULL DEFAULT 0, used INTEGER NOT NULL DEFAULT 0,
 UNIQUE(account,purpose));
CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, account TEXT NOT NULL REFERENCES accounts ON DELETE CASCADE, device TEXT NOT NULL, created INTEGER NOT NULL, expires INTEGER NOT NULL, revoked INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS sessions_owner ON sessions(account,expires);
CREATE TABLE IF NOT EXISTS verification_records(id TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES accounts, reviewer TEXT REFERENCES accounts,kind TEXT NOT NULL,result TEXT NOT NULL,note TEXT NOT NULL,created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS incident_cases (report_id TEXT PRIMARY KEY REFERENCES reports, owner TEXT NOT NULL REFERENCES accounts, visibility TEXT NOT NULL CHECK(visibility IN ('authority','nearby')), anonymous INTEGER NOT NULL, severity TEXT NOT NULL, sos INTEGER NOT NULL, affected INTEGER, accuracy REAL,
 stage TEXT NOT NULL CHECK(stage IN ('Pending','In Progress','Responders Dispatched','Help on the Way','Resolved','False / Needs Review')), verified INTEGER NOT NULL DEFAULT 0, department TEXT REFERENCES departments, created INTEGER NOT NULL, changed INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS case_owner ON incident_cases(owner,changed); CREATE INDEX IF NOT EXISTS case_board ON incident_cases(verified,visibility,changed); CREATE INDEX IF NOT EXISTS case_department ON incident_cases(department,stage,changed);
CREATE TABLE IF NOT EXISTS report_submissions (id INTEGER PRIMARY KEY, actor TEXT NOT NULL, created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS submission_time ON report_submissions(actor,created);
CREATE TRIGGER IF NOT EXISTS submission_limit BEFORE INSERT ON report_submissions WHEN (SELECT COUNT(*) FROM report_submissions WHERE actor=NEW.actor AND created>NEW.created-600000)>=3 BEGIN SELECT RAISE(ABORT,'HELPER_REPORT_LIMIT'); END;
CREATE TABLE IF NOT EXISTS case_history (id INTEGER PRIMARY KEY,report TEXT NOT NULL REFERENCES incident_cases,actor TEXT REFERENCES accounts,kind TEXT NOT NULL,body TEXT NOT NULL,created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS case_history_report ON case_history(report,id);
CREATE TABLE IF NOT EXISTS teams(id TEXT PRIMARY KEY,department TEXT NOT NULL REFERENCES departments,name TEXT NOT NULL,available INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS assignments(report TEXT NOT NULL REFERENCES incident_cases, responder TEXT NOT NULL REFERENCES accounts,assigned_by TEXT NOT NULL REFERENCES accounts,team TEXT REFERENCES teams,created INTEGER NOT NULL,lat REAL,lon REAL,accuracy REAL,seen INTEGER,PRIMARY KEY(report,responder));
CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY,report TEXT NOT NULL REFERENCES incident_cases,sender TEXT NOT NULL REFERENCES accounts,body TEXT NOT NULL,created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS messages_report ON messages(report,id);
CREATE TABLE IF NOT EXISTS evidence(id TEXT PRIMARY KEY,report TEXT NOT NULL REFERENCES incident_cases,actor TEXT NOT NULL REFERENCES accounts,mime TEXT NOT NULL,size INTEGER NOT NULL,digest TEXT NOT NULL,created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS contacts(id TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES accounts,name TEXT NOT NULL,phone TEXT NOT NULL,trusted INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS notifications(id INTEGER PRIMARY KEY,account TEXT NOT NULL REFERENCES accounts,report TEXT REFERENCES incident_cases,kind TEXT NOT NULL,body TEXT NOT NULL,created INTEGER NOT NULL,seen INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS notifications_owner ON notifications(account,id);
CREATE TABLE IF NOT EXISTS delivery(id TEXT PRIMARY KEY,channel TEXT NOT NULL,recipient_enc TEXT NOT NULL,body_enc TEXT NOT NULL,state TEXT NOT NULL DEFAULT 'queued',attempts INTEGER NOT NULL DEFAULT 0,next_try INTEGER NOT NULL,valid_until INTEGER NOT NULL,lease TEXT,created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS delivery_ready ON delivery(state,next_try);
CREATE TABLE IF NOT EXISTS announcements(id TEXT PRIMARY KEY,author TEXT NOT NULL REFERENCES accounts,kind TEXT NOT NULL,area TEXT NOT NULL,body TEXT NOT NULL,created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS feedback(id TEXT PRIMARY KEY,report TEXT NOT NULL REFERENCES incident_cases,author TEXT NOT NULL REFERENCES accounts,target TEXT NOT NULL,rating INTEGER CHECK(rating BETWEEN 1 AND 5),body TEXT NOT NULL,created INTEGER NOT NULL,UNIQUE(report,author,target));
CREATE TABLE IF NOT EXISTS analysis(report TEXT PRIMARY KEY REFERENCES incident_cases,suggested TEXT NOT NULL,flags TEXT NOT NULL,model TEXT NOT NULL,created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY,actor TEXT REFERENCES accounts,action TEXT NOT NULL,target TEXT NOT NULL,note TEXT NOT NULL,created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS platform_config(name TEXT PRIMARY KEY,value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS role_rules(role TEXT NOT NULL,permission TEXT NOT NULL,enabled INTEGER NOT NULL,PRIMARY KEY(role,permission));
CREATE TABLE IF NOT EXISTS public_keys(id TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES accounts,credential TEXT NOT NULL,counter INTEGER NOT NULL DEFAULT 0);

CREATE TABLE IF NOT EXISTS web_challenges(id TEXT PRIMARY KEY,account TEXT REFERENCES accounts,kind TEXT NOT NULL,challenge TEXT NOT NULL,expires INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS notice_recent ON notifications(created,account);

CREATE TABLE IF NOT EXISTS location_shares(report TEXT PRIMARY KEY REFERENCES incident_cases,owner TEXT NOT NULL REFERENCES accounts,lat REAL NOT NULL,lon REAL NOT NULL,accuracy REAL,expires INTEGER NOT NULL);

CREATE TABLE IF NOT EXISTS service_directory(id TEXT PRIMARY KEY,name TEXT NOT NULL,area TEXT NOT NULL,phone TEXT NOT NULL,source TEXT NOT NULL,department TEXT NOT NULL,checked INTEGER NOT NULL,published INTEGER NOT NULL);
INSERT OR IGNORE INTO service_directory VALUES('national-999','National emergency service','Bangladesh','999','https://telecom-police.portal.gov.bd/pages/static-pages/695e3b0cc4774958d7b72321','Police, fire and ambulance',0,1);

CREATE TABLE IF NOT EXISTS avatars(account TEXT PRIMARY KEY REFERENCES accounts,content BLOB NOT NULL,mime TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS case_delivery_jobs(report TEXT PRIMARY KEY REFERENCES incident_cases);

CREATE TABLE IF NOT EXISTS case_requests(owner TEXT REFERENCES accounts,request_id TEXT,report TEXT NOT NULL REFERENCES incident_cases,PRIMARY KEY(owner,request_id));

CREATE TABLE IF NOT EXISTS alert_locations(account TEXT PRIMARY KEY REFERENCES accounts,lat REAL NOT NULL,lon REAL NOT NULL,updated INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS alert_locations_bounds ON alert_locations(lat,lon);

CREATE TABLE IF NOT EXISTS case_delivery_ledger(report TEXT PRIMARY KEY REFERENCES incident_cases);
