-- Advertisers section of the admin site (admin.ustadt.com/admin/advertisers.html).
-- NOT applied to the live D1 database yet. It creates three new tables and
-- changes nothing that exists. Safe to run more than once.
-- No advertisers or schools are inserted here; Mark adds the real ones in the admin page.

CREATE TABLE IF NOT EXISTS schools (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  town TEXT NOT NULL DEFAULT '',
  county TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS advertisers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  signed_up_on TEXT,            -- date signed up as an advertiser, YYYY-MM-DD, blank if unknown
  business_name TEXT NOT NULL DEFAULT '',
  contact_name TEXT NOT NULL DEFAULT '',
  business_phone TEXT NOT NULL DEFAULT '',
  contact_phone TEXT NOT NULL DEFAULT '',
  business_address TEXT NOT NULL DEFAULT '',
  business_email TEXT NOT NULL DEFAULT '',
  contact_email TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  rate TEXT,                    -- holding column; what goes here is not decided yet, shown blank
  town TEXT NOT NULL DEFAULT '',
  county TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
-- Logos are not stored yet: the report shows a placeholder slot in the first column.

-- Many-to-many: an advertiser can be tied to several schools, and a school to several advertisers.
CREATE TABLE IF NOT EXISTS advertiser_schools (
  advertiser_id TEXT NOT NULL,
  school_id TEXT NOT NULL,
  PRIMARY KEY (advertiser_id, school_id)
);

CREATE INDEX IF NOT EXISTS advertiser_schools_school ON advertiser_schools (school_id);
CREATE INDEX IF NOT EXISTS advertisers_town ON advertisers (town COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS advertisers_county ON advertisers (county COLLATE NOCASE);
