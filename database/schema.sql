-- Police Records database schema (police_records)
-- Generated from src/db/schema.js. The app runs this automatically on first launch.
PRAGMA foreign_keys = ON;

-- migration 1
CREATE TABLE IF NOT EXISTS fir_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  police_station TEXT,          -- added in v1.2 (migration 2)
  fir_number TEXT,
  fir_date TEXT,
  complainant_name TEXT,
  complainant_father_name TEXT,
  complainant_address TEXT,
  complainant_phone TEXT,
  investigation_status TEXT,
  arrest_status TEXT,
  completion_date TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS fir_complainants (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  fir_id INTEGER NOT NULL REFERENCES fir_records(id) ON DELETE CASCADE,
  name TEXT,
  father_name TEXT,
  address TEXT,
  phone TEXT
);

CREATE TABLE IF NOT EXISTS fir_accused (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  fir_id INTEGER NOT NULL REFERENCES fir_records(id) ON DELETE CASCADE,
  accused_name TEXT,
  father_name TEXT,
  address TEXT,
  phone TEXT
);

CREATE TABLE IF NOT EXISTS fir_workflow (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  fir_id INTEGER NOT NULL UNIQUE REFERENCES fir_records(id) ON DELETE CASCADE,
  police_remand_status TEXT,
  police_remand_date TEXT,
  police_remand_start_date TEXT,
  police_remand_end_date TEXT,
  judicial_remand_status TEXT,
  judicial_remand_date TEXT,
  report_173_status INTEGER DEFAULT 0,
  report_173_date TEXT,
  report_173_category TEXT,
  report_173_remarks TEXT,
  warrant_status INTEGER DEFAULT 0,
  warrant_date TEXT,
  ishtiharat_status INTEGER DEFAULT 0,
  ishtiharat_date TEXT,
  section_512_status INTEGER DEFAULT 0,
  section_512_date TEXT,
  munshi_status INTEGER DEFAULT 0,
  munshi_date TEXT,
  front_desk_status INTEGER DEFAULT 0,
  front_desk_date TEXT,
  prosecution_status INTEGER DEFAULT 0,
  prosecution_date TEXT,
  prosecution_remarks TEXT,
  final_road_status TEXT,
  final_road_date TEXT,
  final_road_remarks TEXT,
  remarks TEXT
);

CREATE TABLE IF NOT EXISTS misaal_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  police_station TEXT,          -- added in v1.2 (migration 2)
  misaal_number TEXT,
  muqadma_number TEXT,
  record_date TEXT,
  subject TEXT,
  remarks TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS misaal_movements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  misaal_id INTEGER NOT NULL UNIQUE REFERENCES misaal_records(id) ON DELETE CASCADE,
  tafteeshi_status INTEGER DEFAULT 0,
  tafteeshi_date TEXT,
  tafteeshi_remarks TEXT,
  afsaran_bala_status INTEGER DEFAULT 0,
  afsaran_bala_date TEXT,
  afsaran_bala_remarks TEXT,
  court_status INTEGER DEFAULT 0,
  court_date TEXT,
  court_name TEXT,
  court_remarks TEXT,
  prosecution_status INTEGER DEFAULT 0,
  prosecution_date TEXT,
  prosecution_remarks TEXT
);

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT
);

CREATE INDEX IF NOT EXISTS idx_fir_number ON fir_records(fir_number);

CREATE INDEX IF NOT EXISTS idx_fir_date ON fir_records(fir_date);

CREATE INDEX IF NOT EXISTS idx_fir_complainant ON fir_records(complainant_name);

CREATE INDEX IF NOT EXISTS idx_fir_inv ON fir_records(investigation_status);

CREATE INDEX IF NOT EXISTS idx_fir_arrest ON fir_records(arrest_status);

CREATE INDEX IF NOT EXISTS idx_accused_fir ON fir_accused(fir_id);

CREATE INDEX IF NOT EXISTS idx_accused_name ON fir_accused(accused_name);

CREATE INDEX IF NOT EXISTS idx_compl_fir ON fir_complainants(fir_id);

CREATE INDEX IF NOT EXISTS idx_workflow_road ON fir_workflow(final_road_status);

CREATE INDEX IF NOT EXISTS idx_misaal_number ON misaal_records(misaal_number);

CREATE INDEX IF NOT EXISTS idx_muqadma_number ON misaal_records(muqadma_number);

CREATE INDEX IF NOT EXISTS idx_misaal_date ON misaal_records(record_date);
CREATE INDEX IF NOT EXISTS idx_fir_station ON fir_records(police_station);

CREATE INDEX IF NOT EXISTS idx_misaal_station ON misaal_records(police_station);

-- version 3
ALTER TABLE fir_records ADD COLUMN dafa_muqadma TEXT;
CREATE INDEX IF NOT EXISTS idx_fir_dafa ON fir_records(dafa_muqadma);
-- version 4
ALTER TABLE fir_records ADD COLUMN district TEXT;
ALTER TABLE fir_records ADD COLUMN fir_time TEXT;
ALTER TABLE fir_records ADD COLUMN occurrence_date TEXT;
ALTER TABLE fir_records ADD COLUMN occurrence_time TEXT;
ALTER TABLE fir_records ADD COLUMN occurrence_place TEXT;
ALTER TABLE fir_records ADD COLUMN complainant_cnic TEXT;
ALTER TABLE fir_records ADD COLUMN incident_description TEXT;
ALTER TABLE fir_records ADD COLUMN io_details TEXT;
ALTER TABLE fir_records ADD COLUMN police_officials TEXT;
PRAGMA user_version = 4;
