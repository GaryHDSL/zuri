-- Additive compatibility migration for the parallel FastAPI service.
-- Existing users and logistics rows are preserved; no existing table is altered.
CREATE TABLE IF NOT EXISTS account_profiles (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    phone TEXT,
    account_type TEXT NOT NULL DEFAULT 'client'
        CHECK (account_type IN ('client', 'transporter', 'admin')),
    status TEXT NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'pending_review', 'suspended')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_account_profiles_type_status
    ON account_profiles(account_type, status);
