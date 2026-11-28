-- Reference copy of the schema in server/lib.js (created automatically on first use).
CREATE TABLE IF NOT EXISTS contributors (
     email TEXT PRIMARY KEY,
     batch_size INTEGER NOT NULL DEFAULT 10,
     created_at TEXT NOT NULL,
     batches_reviewed INTEGER NOT NULL DEFAULT 0
   );

CREATE TABLE IF NOT EXISTS batches (
     id TEXT PRIMARY KEY,
     town TEXT NOT NULL,
     email TEXT NOT NULL,
     credit_name TEXT,
     allowed INTEGER NOT NULL,
     planned INTEGER NOT NULL,
     uploaded INTEGER NOT NULL DEFAULT 0,
     key_hash TEXT NOT NULL,
     terms_version TEXT NOT NULL,
     terms_accepted_at TEXT NOT NULL,
     status TEXT NOT NULL DEFAULT 'open',
     created_at TEXT NOT NULL,
     decided_at TEXT,
     outcome TEXT
   );

CREATE INDEX IF NOT EXISTS batches_email ON batches (email);

CREATE TABLE IF NOT EXISTS submissions (
     id TEXT PRIMARY KEY,
     batch_id TEXT NOT NULL,
     town TEXT NOT NULL,
     building_id TEXT NOT NULL,
     building_name TEXT NOT NULL,
     year_text TEXT,
     note TEXT,
     r2_key TEXT NOT NULL,
     mime TEXT NOT NULL,
     bytes INTEGER NOT NULL,
     gps_removed INTEGER NOT NULL DEFAULT 0,
     status TEXT NOT NULL DEFAULT 'pending',
     admin_note TEXT,
     decided_by TEXT,
     decided_at TEXT,
     created_at TEXT NOT NULL
   );

CREATE INDEX IF NOT EXISTS submissions_building ON submissions (town, building_id, status);

CREATE INDEX IF NOT EXISTS submissions_status ON submissions (status, created_at);

CREATE INDEX IF NOT EXISTS submissions_batch ON submissions (batch_id);
