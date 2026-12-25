-- Zuri SADC partner network and controlled outreach.
CREATE TABLE IF NOT EXISTS partner_prospects (
  id TEXT PRIMARY KEY,
  company_name TEXT NOT NULL,
  country TEXT NOT NULL,
  contact_name TEXT,
  email TEXT NOT NULL,
  phone TEXT,
  website TEXT,
  services TEXT NOT NULL DEFAULT '',
  routes TEXT NOT NULL DEFAULT '',
  capacity TEXT NOT NULL DEFAULT '',
  source_type TEXT NOT NULL DEFAULT 'registered' CHECK (source_type IN ('registered','external')),
  source_url TEXT,
  permission_basis TEXT NOT NULL,
  contact_permission INTEGER NOT NULL DEFAULT 0 CHECK (contact_permission IN (0,1)),
  public_listing_opt_in INTEGER NOT NULL DEFAULT 0 CHECK (public_listing_opt_in IN (0,1)),
  opt_out_token TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','declined','opted_out')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_partner_prospects_country_status ON partner_prospects(country,status);
CREATE INDEX IF NOT EXISTS idx_partner_prospects_email ON partner_prospects(email);
CREATE TABLE IF NOT EXISTS partner_outreach (
  id TEXT PRIMARY KEY,
  partner_id TEXT NOT NULL,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'email',
  status TEXT NOT NULL DEFAULT 'sent',
  provider_id TEXT,
  sent_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (partner_id) REFERENCES partner_prospects(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_partner_outreach_partner ON partner_outreach(partner_id,sent_at);
INSERT OR IGNORE INTO _schema_migrations(version) VALUES ('006_partner_network');