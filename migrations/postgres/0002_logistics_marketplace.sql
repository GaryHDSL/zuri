-- Zuri logistics marketplace and operations schema (PostgreSQL / PlanetScale).
-- Additive and repeatable: preserves existing users, sessions and enquiries.
ALTER TABLE users ADD COLUMN IF NOT EXISTS account_type TEXT NOT NULL DEFAULT 'client';
DO $$ BEGIN
  ALTER TABLE users ADD CONSTRAINT users_account_type_check CHECK (account_type IN ('client','transporter'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS truck_listings (
 id TEXT PRIMARY KEY, transporter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 truck_type TEXT NOT NULL, registration_number TEXT, capacity_kg NUMERIC(14,2),
 dimensions_json JSONB NOT NULL DEFAULT '{}'::jsonb, loading_city TEXT NOT NULL,
 loading_country TEXT NOT NULL, destination TEXT, available_from DATE NOT NULL,
 available_until DATE, requirements TEXT, photo_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
 status TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available','reserved','unavailable','archived')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_truck_listings_search ON truck_listings(status, loading_country, loading_city, available_from);
CREATE INDEX IF NOT EXISTS idx_truck_listings_owner ON truck_listings(transporter_id);

CREATE TABLE IF NOT EXISTS load_posts (
 id TEXT PRIMARY KEY, client_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 title TEXT NOT NULL, cargo_description TEXT NOT NULL, collection_city TEXT NOT NULL,
 collection_country TEXT NOT NULL, delivery_city TEXT NOT NULL, delivery_country TEXT NOT NULL,
 weight_kg NUMERIC(14,2), dimensions_json JSONB NOT NULL DEFAULT '{}'::jsonb,
 truck_type_required TEXT, loading_date DATE NOT NULL, offloading_requirements TEXT,
 hazchem BOOLEAN NOT NULL DEFAULT FALSE, permits_required TEXT, budget_amount NUMERIC(14,2),
 budget_currency CHAR(3) NOT NULL DEFAULT 'ZAR', status TEXT NOT NULL DEFAULT 'open'
 CHECK (status IN ('open','in_progress','fulfilled','cancelled','archived')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_load_posts_search ON load_posts(status, collection_country, delivery_country, loading_date);
CREATE INDEX IF NOT EXISTS idx_load_posts_client ON load_posts(client_id);

CREATE TABLE IF NOT EXISTS load_quotes (
 id TEXT PRIMARY KEY, load_id TEXT NOT NULL REFERENCES load_posts(id) ON DELETE CASCADE,
 transporter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 amount NUMERIC(14,2) NOT NULL, currency CHAR(3) NOT NULL DEFAULT 'ZAR',
 message TEXT, valid_until DATE, status TEXT NOT NULL DEFAULT 'pending'
 CHECK (status IN ('pending','accepted','rejected','withdrawn')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 UNIQUE(load_id, transporter_id)
);
CREATE INDEX IF NOT EXISTS idx_load_quotes_transporter ON load_quotes(transporter_id, status);

CREATE TABLE IF NOT EXISTS marketplace_listings (
 id TEXT PRIMARY KEY, seller_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 title TEXT NOT NULL, category TEXT NOT NULL, description TEXT NOT NULL,
 price_amount NUMERIC(14,2), currency CHAR(3) NOT NULL DEFAULT 'ZAR',
 quantity NUMERIC(14,3), quantity_unit TEXT, location TEXT NOT NULL,
 photo_urls JSONB NOT NULL DEFAULT '[]'::jsonb, listing_type TEXT NOT NULL DEFAULT 'sale'
 CHECK (listing_type IN ('sale','wanted','sourcing_request')),
 status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','reserved','sold','closed')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_marketplace_search ON marketplace_listings(status, category, location);
CREATE INDEX IF NOT EXISTS idx_marketplace_seller ON marketplace_listings(seller_id);

CREATE TABLE IF NOT EXISTS marketplace_enquiries (
 id TEXT PRIMARY KEY, listing_id TEXT NOT NULL REFERENCES marketplace_listings(id) ON DELETE CASCADE,
 buyer_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 message TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'new'
 CHECK (status IN ('new','replied','closed')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_marketplace_enquiries_listing ON marketplace_enquiries(listing_id, created_at);

CREATE TABLE IF NOT EXISTS conversations (
 id TEXT PRIMARY KEY, subject TEXT NOT NULL,
 created_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 related_type TEXT, related_id TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS conversation_participants (
 conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 last_read_at TIMESTAMPTZ, PRIMARY KEY(conversation_id,user_id)
);
CREATE TABLE IF NOT EXISTS messages (
 id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
 sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 body TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages(conversation_id, created_at);

CREATE TABLE IF NOT EXISTS news_articles (
 id TEXT PRIMARY KEY, title TEXT NOT NULL, summary TEXT NOT NULL, category TEXT NOT NULL
 CHECK (category IN ('farming','mining','logistics','shipping','trade')),
 source_name TEXT NOT NULL, source_url TEXT NOT NULL UNIQUE, published_at TIMESTAMPTZ,
 status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','published','rejected')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_news_published ON news_articles(status, published_at DESC);

CREATE TABLE IF NOT EXISTS shipping_rate_cards (
 id TEXT PRIMARY KEY, origin_port TEXT NOT NULL, destination_port TEXT NOT NULL,
 container_type TEXT NOT NULL CHECK (container_type IN ('20ft','40ft','40ft_hc')),
 ocean_freight NUMERIC(14,2) NOT NULL, port_charges NUMERIC(14,2) NOT NULL DEFAULT 0,
 customs_estimate NUMERIC(14,2) NOT NULL DEFAULT 0, inland_transport NUMERIC(14,2) NOT NULL DEFAULT 0,
 insurance NUMERIC(14,2) NOT NULL DEFAULT 0, currency CHAR(3) NOT NULL DEFAULT 'USD',
 transit_days_min INTEGER, transit_days_max INTEGER, valid_from DATE NOT NULL,
 valid_until DATE, source_name TEXT, updated_by TEXT REFERENCES users(id) ON DELETE SET NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_shipping_rates_route ON shipping_rate_cards(origin_port,destination_port,container_type,valid_from);

CREATE TABLE IF NOT EXISTS shipping_quote_requests (
 id TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
 origin_port TEXT NOT NULL, destination_port TEXT NOT NULL, container_type TEXT NOT NULL,
 container_count INTEGER NOT NULL CHECK (container_count > 0), cargo_description TEXT,
 cargo_weight_kg NUMERIC(14,2), estimate_json JSONB NOT NULL DEFAULT '{}'::jsonb,
 contact_name TEXT NOT NULL, contact_email TEXT NOT NULL, contact_phone TEXT,
 status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','in_progress','quoted','closed')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS user_notifications (
 id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 type TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL,
 related_type TEXT, related_id TEXT, read_at TIMESTAMPTZ,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON user_notifications(user_id, read_at, created_at DESC);

CREATE TABLE IF NOT EXISTS outbound_message_log (
 id TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
 recipient_email TEXT NOT NULL, template_key TEXT NOT NULL, subject TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','sent','failed')),
 provider_message_id TEXT, error_summary TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_outbound_log_status ON outbound_message_log(status, created_at);
