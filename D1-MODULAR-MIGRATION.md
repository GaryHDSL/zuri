# Zuri modular D1 migration

## Cloudflare resources

The five module databases have been created and bound to both Pages environments (preview and production). The original `zuri` database remains bound as the compatibility database during migration.

## Apply / verify schema

The module schemas are recorded in:
- `migrations/d1/0001_users.sql`
- `migrations/d1/0002_logistics.sql`
- `migrations/d1/0003_finance.sql`
- `migrations/d1/0004_documents.sql`
- `migrations/d1/0005_notifications.sql`

These migrations have already been applied to the corresponding Cloudflare D1 databases. Each database records its schema version in `_schema_migrations`.

## Runtime routing

`functions/api/_db.js` exports one getter per D1 binding. Existing `getDb(env)` still returns the legacy `zuri` binding so existing routes continue to work. Move each API route to its module getter only after its SQL has been checked against that module's schema.

## Data migration and cutover

A live source check found zero rows in the legacy `users`, `enquiries`, `sessions`, and `password_reset_tokens` tables at the time of setup. No user or enquiry records therefore needed copying. Session and password-reset tokens should not be copied during a future cutover; users should sign in again and request new reset tokens.

Do not remove the legacy `zuri` database or change the active API database routing until all routes have been migrated and tested. These databases are additive infrastructure, not a completed application cutover.
