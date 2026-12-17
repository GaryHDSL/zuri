-- Zuri client portal requests
CREATE TABLE IF NOT EXISTS client_requests (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category TEXT NOT NULL CHECK (category IN ('transport','mining','sourcing','repairs','other')),
  subject TEXT NOT NULL,
  details TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','in_progress','waiting_for_client','completed','cancelled')),
  admin_note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_client_requests_user_created ON client_requests(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_client_requests_status_created ON client_requests(status, created_at DESC);
