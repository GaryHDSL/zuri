-- Zuri D1 module: documents metadata; binary files remain in object storage.
CREATE TABLE IF NOT EXISTS _schema_migrations (version TEXT PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS documents (id TEXT PRIMARY KEY, owner_type TEXT, owner_id TEXT, user_id TEXT, document_type TEXT, file_name TEXT NOT NULL, storage_key TEXT, mime_type TEXT, size_bytes INTEGER, status TEXT NOT NULL DEFAULT 'active', data_json TEXT NOT NULL DEFAULT '{}', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
INSERT OR IGNORE INTO _schema_migrations(version) VALUES ('001_documents_core');
