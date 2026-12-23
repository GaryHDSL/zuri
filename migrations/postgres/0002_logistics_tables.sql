-- Zuri Logistics Group: operational tables for PlanetScale PostgreSQL.
-- Additive migration: preserves the existing users, enquiries, sessions and
-- password_reset_tokens tables. IDs are application-generated text identifiers.

CREATE TABLE IF NOT EXISTS companies (
  id TEXT PRIMARY KEY,
  owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  registration_number TEXT,
  tax_number TEXT,
  email TEXT,
  phone TEXT,
  address TEXT,
  city TEXT,
  country TEXT NOT NULL DEFAULT 'South Africa',
  company_type TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_companies_owner ON companies(owner_user_id);
CREATE INDEX IF NOT EXISTS idx_companies_name ON companies(name);

CREATE TABLE IF NOT EXISTS transporters (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  company_id TEXT REFERENCES companies(id) ON DELETE SET NULL,
  display_name TEXT NOT NULL,
  operating_regions TEXT NOT NULL DEFAULT '[]',
  service_types TEXT NOT NULL DEFAULT '[]',
  fleet_size INTEGER NOT NULL DEFAULT 0 CHECK (fleet_size >= 0),
  cross_border BOOLEAN NOT NULL DEFAULT FALSE,
  hazchem_certified BOOLEAN NOT NULL DEFAULT FALSE,
  git_cover_amount NUMERIC(14,2),
  verification_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (verification_status IN ('pending','verified','rejected')),
  profile_status TEXT NOT NULL DEFAULT 'draft'
    CHECK (profile_status IN ('draft','active','suspended')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_transporters_company ON transporters(company_id);
CREATE INDEX IF NOT EXISTS idx_transporters_status ON transporters(profile_status, verification_status);

CREATE TABLE IF NOT EXISTS vehicles (
  id TEXT PRIMARY KEY,
  transporter_id TEXT NOT NULL REFERENCES transporters(id) ON DELETE CASCADE,
  vehicle_type TEXT NOT NULL,
  registration_number TEXT NOT NULL UNIQUE,
  make TEXT,
  model TEXT,
  year INTEGER CHECK (year IS NULL OR year BETWEEN 1900 AND 2200),
  load_capacity_kg NUMERIC(12,2),
  status TEXT NOT NULL DEFAULT 'available'
    CHECK (status IN ('available','booked','maintenance','inactive')),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_vehicles_transporter ON vehicles(transporter_id);
CREATE INDEX IF NOT EXISTS idx_vehicles_status_type ON vehicles(status, vehicle_type);

CREATE TABLE IF NOT EXISTS loads (
  id TEXT PRIMARY KEY,
  client_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  company_id TEXT REFERENCES companies(id) ON DELETE SET NULL,
  reference_number TEXT UNIQUE,
  title TEXT NOT NULL,
  cargo_description TEXT NOT NULL,
  cargo_type TEXT,
  weight_kg NUMERIC(12,2),
  origin_address TEXT NOT NULL,
  origin_city TEXT,
  origin_country TEXT,
  destination_address TEXT NOT NULL,
  destination_city TEXT,
  destination_country TEXT,
  loading_date DATE,
  delivery_date DATE,
  budget_amount NUMERIC(14,2),
  currency CHAR(3) NOT NULL DEFAULT 'ZAR',
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft','open','assigned','in_transit','delivered','cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_loads_client ON loads(client_user_id);
CREATE INDEX IF NOT EXISTS idx_loads_status_dates ON loads(status, loading_date);
CREATE INDEX IF NOT EXISTS idx_loads_route ON loads(origin_country, destination_country);

CREATE TABLE IF NOT EXISTS bookings (
  id TEXT PRIMARY KEY,
  load_id TEXT NOT NULL REFERENCES loads(id) ON DELETE RESTRICT,
  transporter_id TEXT NOT NULL REFERENCES transporters(id) ON DELETE RESTRICT,
  vehicle_id TEXT REFERENCES vehicles(id) ON DELETE SET NULL,
  accepted_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  agreed_amount NUMERIC(14,2),
  currency CHAR(3) NOT NULL DEFAULT 'ZAR',
  status TEXT NOT NULL DEFAULT 'requested'
    CHECK (status IN ('requested','accepted','rejected','in_transit','completed','cancelled')),
  pickup_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_bookings_load ON bookings(load_id);
CREATE INDEX IF NOT EXISTS idx_bookings_transporter_status ON bookings(transporter_id, status);

CREATE TABLE IF NOT EXISTS quotations (
  id TEXT PRIMARY KEY,
  load_id TEXT REFERENCES loads(id) ON DELETE SET NULL,
  client_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  transporter_id TEXT REFERENCES transporters(id) ON DELETE SET NULL,
  quote_number TEXT NOT NULL UNIQUE,
  amount NUMERIC(14,2) NOT NULL CHECK (amount >= 0),
  currency CHAR(3) NOT NULL DEFAULT 'ZAR',
  description TEXT,
  valid_until DATE,
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft','sent','accepted','declined','expired','cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_quotations_client_status ON quotations(client_user_id, status);
CREATE INDEX IF NOT EXISTS idx_quotations_load ON quotations(load_id);

CREATE TABLE IF NOT EXISTS invoices (
  id TEXT PRIMARY KEY,
  quotation_id TEXT REFERENCES quotations(id) ON DELETE SET NULL,
  booking_id TEXT REFERENCES bookings(id) ON DELETE SET NULL,
  client_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  invoice_number TEXT NOT NULL UNIQUE,
  subtotal NUMERIC(14,2) NOT NULL CHECK (subtotal >= 0),
  tax_amount NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (tax_amount >= 0),
  total_amount NUMERIC(14,2) NOT NULL CHECK (total_amount >= 0),
  currency CHAR(3) NOT NULL DEFAULT 'ZAR',
  issued_at DATE NOT NULL DEFAULT CURRENT_DATE,
  due_at DATE,
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft','issued','part_paid','paid','overdue','void')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_invoices_client_status ON invoices(client_user_id, status);
CREATE INDEX IF NOT EXISTS idx_invoices_due_at ON invoices(due_at);

CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE RESTRICT,
  payer_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  currency CHAR(3) NOT NULL DEFAULT 'ZAR',
  payment_method TEXT,
  provider_reference TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','successful','failed','refunded')),
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_payments_invoice ON payments(invoice_id);
CREATE INDEX IF NOT EXISTS idx_payments_status ON payments(status);

CREATE TABLE IF NOT EXISTS documents (
  id TEXT PRIMARY KEY,
  owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  company_id TEXT REFERENCES companies(id) ON DELETE CASCADE,
  transporter_id TEXT REFERENCES transporters(id) ON DELETE CASCADE,
  vehicle_id TEXT REFERENCES vehicles(id) ON DELETE CASCADE,
  document_type TEXT NOT NULL,
  file_name TEXT NOT NULL,
  storage_key TEXT NOT NULL,
  mime_type TEXT,
  file_size_bytes BIGINT CHECK (file_size_bytes IS NULL OR file_size_bytes >= 0),
  expires_at DATE,
  verification_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (verification_status IN ('pending','verified','rejected','expired')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_documents_owner ON documents(owner_user_id);
CREATE INDEX IF NOT EXISTS idx_documents_expiry ON documents(expires_at);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  notification_type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT,
  action_url TEXT,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_notifications_user_created ON notifications(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_unread ON notifications(user_id) WHERE read_at IS NULL;

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  sender_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  recipient_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  load_id TEXT REFERENCES loads(id) ON DELETE SET NULL,
  booking_id TEXT REFERENCES bookings(id) ON DELETE SET NULL,
  subject TEXT,
  body TEXT NOT NULL,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (sender_user_id <> recipient_user_id)
);
CREATE INDEX IF NOT EXISTS idx_messages_recipient_created ON messages(recipient_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_messages_load ON messages(load_id);
