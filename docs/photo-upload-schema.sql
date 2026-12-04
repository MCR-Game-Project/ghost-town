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
     street_address TEXT,
     view TEXT NOT NULL DEFAULT 'exterior',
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

CREATE TABLE IF NOT EXISTS renderings (
     id TEXT PRIMARY KEY,
     submission_id TEXT NOT NULL,
     town TEXT NOT NULL,
     building_id TEXT NOT NULL,
     status TEXT NOT NULL DEFAULT 'requested',
     round INTEGER NOT NULL DEFAULT 1,
     summary TEXT,
     branch TEXT,
     commit_sha TEXT,
     before_key TEXT,
     after_key TEXT,
     before_bytes INTEGER,
     after_bytes INTEGER,
     posted_by TEXT,
     posted_at TEXT,
     decided_by TEXT,
     decided_at TEXT,
     created_at TEXT NOT NULL,
     updated_at TEXT NOT NULL
   );

CREATE UNIQUE INDEX IF NOT EXISTS renderings_submission ON renderings (submission_id);

CREATE INDEX IF NOT EXISTS renderings_status ON renderings (status, updated_at);

CREATE TABLE IF NOT EXISTS rendering_notes (
     id TEXT PRIMARY KEY,
     rendering_id TEXT NOT NULL,
     round INTEGER NOT NULL,
     kind TEXT NOT NULL,
     note TEXT,
     by TEXT NOT NULL,
     at TEXT NOT NULL
   );

CREATE INDEX IF NOT EXISTS rendering_notes_rendering ON rendering_notes (rendering_id, at);

-- Safe migration for databases that already exist (the live D1
-- ghost-town-photos was created before street_address). CREATE TABLE IF NOT
-- EXISTS does not add a column to an existing table. The server runs this
-- automatically on first use after deploy if the column is missing, after
-- checking PRAGMA table_info(submissions). Website Manager can also run it
-- once in the dashboard (D1 > ghost-town-photos > Console) before or after
-- deploy. It does not change existing rows; older photos keep a blank address.
ALTER TABLE submissions ADD COLUMN street_address TEXT;

-- Safe migration for databases that already exist (the live D1
-- ghost-town-photos was created before the view column). The server runs this
-- automatically on first use after deploy if the column is missing, after
-- checking PRAGMA table_info(submissions). Website Manager can also run these
-- once in the dashboard (D1 > ghost-town-photos > Console). Existing rows are
-- set to exterior, which is the older meaning of a photo of the building.
ALTER TABLE submissions ADD COLUMN view TEXT DEFAULT 'exterior';
UPDATE submissions SET view = 'exterior' WHERE view IS NULL OR view = '';
