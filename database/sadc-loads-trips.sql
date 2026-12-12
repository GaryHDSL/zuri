-- Zuri Logistics Group: SADC Loads & Trips
-- MySQL 8.0+ schema draft. Review and back up the production database before applying.
-- Passwords must be stored as PHP password_hash() hashes. Never store plaintext passwords.
CREATE TABLE IF NOT EXISTS slt_members (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  company_name VARCHAR(180) NOT NULL,
  contact_name VARCHAR(160) NOT NULL,
  email VARCHAR(190) NOT NULL UNIQUE,
  phone VARCHAR(40) NOT NULL,
  country VARCHAR(80) NOT NULL,
  business_registration VARCHAR(120) NULL,
  password_hash VARCHAR(255) NOT NULL,
  member_type ENUM('company','transporter','both') NOT NULL DEFAULT 'company',
  status ENUM('pending','approved','suspended') NOT NULL DEFAULT 'pending',
  email_verified_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_member_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS slt_listings (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  member_id BIGINT UNSIGNED NOT NULL,
  listing_type ENUM('load','truck','return_load') NOT NULL,
  origin_country VARCHAR(80) NOT NULL,
  origin_city VARCHAR(120) NOT NULL,
  destination_country VARCHAR(80) NOT NULL,
  destination_city VARCHAR(120) NOT NULL,
  cargo_description VARCHAR(220) NULL,
  truck_type VARCHAR(100) NULL,
  quantity_or_capacity VARCHAR(120) NULL,
  loading_date DATE NOT NULL,
  rate_amount DECIMAL(14,2) NULL,
  rate_currency ENUM('ZAR','USD') NULL,
  rate_terms VARCHAR(240) NULL,
  public_reference VARCHAR(40) NOT NULL UNIQUE,
  status ENUM('pending','published','booked','completed','rejected','expired','withdrawn') NOT NULL DEFAULT 'pending',
  moderation_note VARCHAR(500) NULL,
  published_at DATETIME NULL,
  expires_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_slt_listing_member FOREIGN KEY (member_id) REFERENCES slt_members(id),
  INDEX idx_slt_search (status, listing_type, origin_country, destination_country, loading_date),
  INDEX idx_slt_truck (truck_type),
  INDEX idx_slt_expiry (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS slt_enquiries (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  listing_id BIGINT UNSIGNED NOT NULL,
  sender_member_id BIGINT UNSIGNED NOT NULL,
  message TEXT NOT NULL,
  status ENUM('new','responded','closed','spam') NOT NULL DEFAULT 'new',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_slt_enquiry_listing FOREIGN KEY (listing_id) REFERENCES slt_listings(id),
  CONSTRAINT fk_slt_enquiry_sender FOREIGN KEY (sender_member_id) REFERENCES slt_members(id),
  INDEX idx_slt_enquiry_status (status, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS slt_listing_reports (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  listing_id BIGINT UNSIGNED NOT NULL,
  reporter_email VARCHAR(190) NULL,
  reason VARCHAR(240) NOT NULL,
  details TEXT NULL,
  status ENUM('open','reviewed','dismissed','actioned') NOT NULL DEFAULT 'open',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_slt_report_listing FOREIGN KEY (listing_id) REFERENCES slt_listings(id),
  INDEX idx_slt_report_status (status, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- SECURITY REQUIREMENTS FOR THE PHP API:
-- 1. Public endpoints return only published, unexpired listing fields; never select rate_amount/rate_currency.
-- 2. Member rate endpoint must verify an authenticated session AND approved member status server-side.
-- 3. Posting, editing, withdrawing and enquiries require authentication; members may change only their own records.
-- 4. New listings default to pending and require Zuri administrator approval before publication.
-- 5. Use PDO prepared statements, CSRF tokens, secure HttpOnly/SameSite cookies, session regeneration,
--    rate limiting, server-side validation and HTTPS. Expire stale listings with a scheduled cron job.
