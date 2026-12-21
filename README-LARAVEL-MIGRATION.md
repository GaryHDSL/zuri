# Zuri Logistics Group — Laravel migration

This branch begins migration of the Zuri website from static HTML to Laravel 12 with PostgreSQL.

## Database
The requested PlanetScale PostgreSQL database is `nova8i`. Because this database may contain data used by another project, this migration deliberately uses Zuri-prefixed tables: `zuri_users`, `zuri_sessions`, `zuri_site_pages`, `zuri_site_settings`, `zuri_services`, `zuri_enquiries`, and `zuri_migrations`. It does not drop or overwrite unprefixed tables.

## Railway variables
Set `APP_KEY`, `APP_URL`, `DATABASE_URL`, `DB_CONNECTION=pgsql`, `DB_SSLMODE=require`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_REDIRECT_URI`. Use the PlanetScale PostgreSQL connection string as Railway's `DATABASE_URL`. Never commit credentials.

## Google OAuth
Register the callback URL `https://YOUR_DOMAIN/auth/google/callback` in Google Cloud Console and configure the client ID and secret in Railway.

## Deployment
Railway uses Nixpacks and the start command in `railway.json`. It runs Laravel migrations before serving the application. Configure a valid `APP_KEY` and database URL before deploying.

## Remaining migration work
This is an initial Laravel foundation, not a completed production migration. Existing static HTML pages and media must still be moved into `public/` and converted into editable database-backed content. Existing Cloudflare/D1 functions must be audited, remaining Laravel configuration and automated tests must be completed, and Railway deployment must be verified before switching production traffic.
