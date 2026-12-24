# Zuri modular Cloudflare D1 architecture

## Databases and bindings

The Cloudflare Pages project `zuri` has five module databases bound in preview and production:

- `zuri_users`: users, sessions, password reset tokens.
- `zuri_logistics`: enquiries, companies, trucks, drivers, loads, bookings, quotations.
- `zuri_finance`: invoices and payments.
- `zuri_documents`: document metadata (file bytes belong in object storage).
- `zuri_notifications`: messages and notifications.

The original `zuri` binding remains configured as a rollback/compatibility database. Do not delete it during this migration.

## API routing

- Registration, login, current-user, logout, administrator bootstrap and password recovery/reset use `zuri_users`.
- Public enquiries and administrator enquiry list/status updates use `zuri_logistics`. Administrator session validation uses `zuri_users`.
- Finance, document and notification tables are provisioned, but no existing public Pages API endpoints for these modules have been redirected yet. Add and test those endpoints before claiming those modules are fully operational.
- `GET /api/health` checks all five databases and their required tables.

## Schema migrations

The SQL files in `migrations/d1/` are the source-controlled schema definitions. The five database schemas were applied directly and verified. Each database has a `_schema_migrations` row for its initial schema version.

## Data migration

The original production D1 database contained only the four legacy tables `users`, `sessions`, `password_reset_tokens`, and `enquiries` (plus Cloudflare's internal `_cf_KV`). The observed user/session/reset/enquiry row counts were zero when the new module databases were provisioned. No records were copied. Existing legacy tables remain intact.

## Deployment and rollback

Deploy the feature branch to the Cloudflare Pages preview environment first. Verify `/api/health`, registration/login/logout, password recovery and enquiry submission/list/update before merging to `main`. Production cutover is the merge/deploy step. To roll back, revert the routing changes while retaining all six D1 bindings. Do not drop the legacy database.
