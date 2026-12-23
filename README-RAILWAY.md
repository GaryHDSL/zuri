# Zuri Laravel + Railway
This branch introduces Laravel 12 for Railway and keeps the existing Zuri HTML pages and media available from the Laravel public directory.

## Railway variables
Set in the Railway service:
- APP_KEY: set a fresh Laravel application key directly as a Railway secret; do not commit or log its value
- APP_ENV=production
- APP_DEBUG=false
- APP_URL: Railway public URL or final custom domain
- DB_CONNECTION=pgsql
- DATABASE_URL: PlanetScale PostgreSQL connection URL for nova8i (store it as a Railway secret)
- DB_SSLMODE=require (Laravel enforces this for the PostgreSQL URL)
- DB_SCHEMA=public
- ADMIN_EMAIL
- ADMIN_SETUP_TOKEN: long random secret for first admin setup
- RESEND_API_KEY: needed for password recovery mail
- MAIL_FROM_ADDRESS and MAIL_FROM_NAME: verified sender identity for recovery mail
- GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET: Google OAuth web client credentials, stored as Railway secrets
- GOOGLE_REDIRECT_URI=https://zurilogisticsgroup.co.za/auth/google/callback
- ACCOUNT_SESSION_MINUTES and PASSWORD_RESET_MINUTES are optional (defaults are 10080 and 30)

Laravel also accepts DB_HOST, DB_PORT, DB_DATABASE, DB_USERNAME and DB_PASSWORD instead of DATABASE_URL. Do not set both forms unless their values agree. Set the URL to the PlanetScale PostgreSQL database `nova8i`; never print or commit its value.

The PostgreSQL URL must use a PostgreSQL scheme (`postgres`, `postgresql` or `pgsql`). Laravel removes an unsupported `sslrootcert=system` URL query option and forces `sslmode=require`, so encrypted connections do not depend on a certificate file path in the container. Run `php artisan db:check` for a secret-safe connectivity check; its output never includes the URL or driver exception text.

## Safe database rollout
1. Confirm the Railway service targets the intended PlanetScale PostgreSQL database and has the variables above. Do not use D1 migration files or KIN database credentials.
2. Take a backup and inspect existing table names and columns before applying migrations. The Laravel migration upgrades the existing users and enquiries tables and adds admins, sessions, password_reset_tokens and the quotation/invoice tables.
3. Run `php artisan migrate --force` once as a deliberate Railway release step. Do not run the old `migrations/postgres/0001_schema.sql` alongside Laravel migrations; Laravel migrations are the source of truth for this app.
4. Check `/api/health`; it reports connected only after the app can query the configured database and required tables exist. A deployment alone does not prove the database is connected.
5. Set ADMIN_EMAIL and a long random ADMIN_SETUP_TOKEN, visit `/admin-setup.html`, create the first account, then remove ADMIN_SETUP_TOKEN from Railway. The `php artisan admin:create` command is also an interactive first-admin option.
6. Verify login and the administrator dashboard, then retain the migration output and health response for the change record.
7. In Google Cloud Console, register `https://zurilogisticsgroup.co.za/auth/google/callback` as an authorized redirect URI for the OAuth web client. Configure the same URI in Railway as `GOOGLE_REDIRECT_URI`.

No production migration or deployment is performed by this repository change.

## GitHub Actions
Laravel CI validates Composer, boots the app, checks routes and runs tests on PRs and pushes. The Railway workflow is manual only and does not run after CI. The Railway service can also have its own GitHub source trigger; check its connected branch before pushing to that branch. A manual deploy requires repository secret RAILWAY_TOKEN and repository variables RAILWAY_SERVICE_ID and RAILWAY_ENVIRONMENT_ID.

## Account API
Public registration accepts only client and transporter account types; administrator accounts are created only through the protected setup process. Transporters can create and manage quotations and invoices through the protected `/api/transporter` endpoints. Legacy engineer and agent accounts are converted to transporter with `pending_review` status, preserving their identity, credentials and documents until an administrator with `admins.manage` approves them in the admin dashboard. Existing sessions for converted accounts are revoked; approved users must sign in again. Existing active clients and transporters are not changed.

Rollback of the account migration restores the prior role and status only for accounts still pending review. Approved accounts remain active transporters. Transporter document, marketplace and Google identity migrations refuse rollback while business records or provider links exist, preventing accidental data loss.

## Marketplace
Client and transporter accounts share the `/marketplace.html` dashboard and can both buy and sell. Marketplace API routes require an active client or transporter account. Listings and sourcing requests are owner-scoped; enquiry messages are visible only to the buyer and seller; order actions are limited to their two participants. Product photos are kept on Laravel's private local disk and served through an authenticated route. Attach a Railway persistent volume at `/var/www/html/storage/app/private` before accepting real product photos so uploads survive service replacement. The original transport and SADC fleet pages remain separate.

Run the added marketplace migration through the same manual `php artisan migrate --force` rollout step above. It creates listings, sourcing requests, enquiries/messages, offers and orders without changing the transport load board or fleet marketplace schema.
