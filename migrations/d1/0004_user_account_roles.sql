-- Add explicit account role and review state to the Pages auth database.
-- Existing accounts remain clients and active unless an administrator changes them.
ALTER TABLE users ADD COLUMN account_type TEXT NOT NULL DEFAULT 'client'
  CHECK (account_type IN ('client','transporter'));
ALTER TABLE users ADD COLUMN status TEXT NOT NULL DEFAULT 'active'
  CHECK (status IN ('active','pending_review','suspended'));
