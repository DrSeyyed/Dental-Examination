CREATE TABLE IF NOT EXISTS users (
 id TEXT PRIMARY KEY, first_name TEXT NOT NULL, last_name TEXT NOT NULL, english_first_name TEXT NOT NULL, english_last_name TEXT NOT NULL,
 student_id TEXT NOT NULL UNIQUE, semester TEXT NOT NULL, university TEXT NOT NULL, email TEXT NOT NULL UNIQUE COLLATE NOCASE,
 mobile_number TEXT NOT NULL, password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'student' CHECK(role IN ('student','admin')),
 is_active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,expires_at TEXT NOT NULL,created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS session_user ON sessions(user_id);
CREATE TABLE IF NOT EXISTS patients (
 id TEXT PRIMARY KEY,owner_user_id TEXT NOT NULL REFERENCES users(id),patient_file_number TEXT NOT NULL,first_name TEXT,last_name TEXT,father_name TEXT,date_of_birth TEXT,gender TEXT,marital_status TEXT,occupation TEXT,mobile_number TEXT,national_id TEXT,address TEXT,created_at TEXT NOT NULL,updated_at TEXT NOT NULL,
 UNIQUE(owner_user_id,patient_file_number)
);
CREATE UNIQUE INDEX IF NOT EXISTS patient_national ON patients(owner_user_id,national_id) WHERE national_id IS NOT NULL AND national_id<>'';
CREATE INDEX IF NOT EXISTS patient_owner ON patients(owner_user_id);
CREATE TABLE IF NOT EXISTS examinations (
 id TEXT PRIMARY KEY,patient_id TEXT NOT NULL REFERENCES patients(id),student_id TEXT NOT NULL REFERENCES users(id),student_information_snapshot TEXT NOT NULL,examination_date TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','processing','pending_review','finalised')),structured_data_json TEXT NOT NULL,version INTEGER NOT NULL DEFAULT 1,created_at TEXT NOT NULL,updated_at TEXT NOT NULL,finalised_at TEXT
);
CREATE INDEX IF NOT EXISTS exam_owner_date ON examinations(student_id,examination_date DESC);
CREATE TABLE IF NOT EXISTS recordings (
 id TEXT PRIMARY KEY,examination_id TEXT NOT NULL REFERENCES examinations(id) ON DELETE CASCADE,file_path TEXT NOT NULL,mime_type TEXT NOT NULL,file_size INTEGER NOT NULL,duration REAL NOT NULL,transcript TEXT,processing_status TEXT NOT NULL DEFAULT 'ready',lock_at TEXT,content_hash TEXT NOT NULL,consent_type TEXT NOT NULL,created_at TEXT NOT NULL,deleted_at TEXT,
 UNIQUE(examination_id,content_hash)
);
CREATE TABLE IF NOT EXISTS examination_revisions (
 id TEXT PRIMARY KEY,examination_id TEXT NOT NULL REFERENCES examinations(id) ON DELETE CASCADE,revision_number INTEGER NOT NULL,structured_data_json TEXT NOT NULL,change_source TEXT NOT NULL,changed_by TEXT NOT NULL REFERENCES users(id),created_at TEXT NOT NULL,UNIQUE(examination_id,revision_number)
);
CREATE TABLE IF NOT EXISTS ai_processing_logs (
 id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),examination_id TEXT REFERENCES examinations(id) ON DELETE SET NULL,recording_id TEXT REFERENCES recordings(id) ON DELETE SET NULL,processing_type TEXT NOT NULL,model TEXT NOT NULL,status TEXT NOT NULL,input_tokens INTEGER,output_tokens INTEGER,audio_duration REAL,estimated_cost REAL,processing_duration INTEGER,error_code TEXT,created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ai_user_day ON ai_processing_logs(user_id,created_at);
CREATE TABLE IF NOT EXISTS audit_logs (id TEXT PRIMARY KEY,user_id TEXT REFERENCES users(id),action TEXT NOT NULL,resource_type TEXT NOT NULL,resource_id TEXT,created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY,value TEXT NOT NULL);
INSERT OR IGNORE INTO settings VALUES ('registration_open','true'),('registration_requires_activation','false');
CREATE TABLE IF NOT EXISTS clinical_access_grants (id TEXT PRIMARY KEY,owner_user_id TEXT NOT NULL REFERENCES users(id),admin_user_id TEXT NOT NULL REFERENCES users(id),reason TEXT NOT NULL,expires_at TEXT NOT NULL,created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS access_grants ON clinical_access_grants(owner_user_id,admin_user_id,expires_at);
CREATE TABLE IF NOT EXISTS ai_proposals (id TEXT PRIMARY KEY,examination_id TEXT NOT NULL REFERENCES examinations(id) ON DELETE CASCADE,base_version INTEGER NOT NULL,input_hash TEXT NOT NULL,changes_json TEXT,warnings_json TEXT,status TEXT NOT NULL,created_at TEXT NOT NULL,UNIQUE(examination_id,input_hash,base_version));
CREATE TABLE IF NOT EXISTS rate_limits (key TEXT PRIMARY KEY,count INTEGER NOT NULL,reset_at INTEGER NOT NULL);
