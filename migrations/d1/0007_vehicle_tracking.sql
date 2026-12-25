-- Zuri D1 logistics module: consent-based vehicle and shipment tracking.
CREATE TABLE IF NOT EXISTS tracking_sessions (
  id TEXT PRIMARY KEY,
  truck_id TEXT NOT NULL REFERENCES trucks(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'phone_gps' CHECK (source IN ('phone_gps','gps_device')),
  consented_at TEXT NOT NULL,
  started_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ended_at TEXT,
  last_seen_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_tracking_sessions_active ON tracking_sessions(truck_id, user_id, ended_at);
CREATE TABLE IF NOT EXISTS vehicle_locations (
  id TEXT PRIMARY KEY,
  truck_id TEXT NOT NULL REFERENCES trucks(id) ON DELETE CASCADE,
  session_id TEXT REFERENCES tracking_sessions(id) ON DELETE SET NULL,
  user_id TEXT NOT NULL,
  latitude REAL NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude REAL NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  accuracy REAL,
  speed REAL,
  heading REAL,
  source TEXT NOT NULL DEFAULT 'phone_gps' CHECK (source IN ('phone_gps','gps_device')),
  recorded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_vehicle_locations_latest ON vehicle_locations(truck_id, recorded_at DESC);
CREATE TABLE IF NOT EXISTS tracking_devices (
  id TEXT PRIMARY KEY,
  truck_id TEXT NOT NULL REFERENCES trucks(id) ON DELETE CASCADE,
  provider TEXT NOT NULL DEFAULT 'traccar' CHECK (provider IN ('traccar')),
  device_identifier TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0,1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(provider, device_identifier)
);
CREATE INDEX IF NOT EXISTS idx_tracking_devices_truck ON tracking_devices(truck_id, enabled);
CREATE TABLE IF NOT EXISTS shipment_tracking_events (
  id TEXT PRIMARY KEY,
  load_id TEXT NOT NULL REFERENCES loads(id) ON DELETE CASCADE,
  actor_user_id TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('load_confirmed','truck_assigned','collected','in_transit','border_crossing','customs_cleared','delivered','proof_of_delivery')),
  note TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_shipment_tracking_events_load ON shipment_tracking_events(load_id, created_at DESC);
INSERT OR IGNORE INTO _schema_migrations(version) VALUES ('007_vehicle_tracking');
