# Zuri Logistics Group — Laravel platform

Zuri is being moved to a Laravel 12 application on Railway with PlanetScale PostgreSQL database `nova8i`.

## Current implementation
- Laravel 12 application entry point and Railway Docker deployment.
- PostgreSQL configuration uses `DATABASE_URL` and SSL mode `require`.
- All application tables are Zuri-prefixed (`zuri_users`, `zuri_sessions`, `zuri_site_pages`, `zuri_site_settings`, `zuri_services`, `zuri_enquiries`, `zuri_password_reset_tokens`, and `zuri_migrations`) to protect any other data in the shared database.
- Existing Zuri HTML pages are preserved as Blade views, with the original CSS, JavaScript, images and libraries copied into Laravel's `public/` directory.
- A database seeder imports the migrated pages into the Laravel CMS on first deployment. Existing edits are preserved by `firstOrCreate`.
- Registration, login, Google OAuth callback, password-reset routes, JSON enquiry endpoint and owner/admin setup are implemented.
- Legacy `.html` URLs redirect to Laravel routes.

## Railway variables
Set these in the Zuri Railway service:
- `APP_KEY`: generate with `php artisan key:generate --show`, then save the returned value as a Railway secret (keep it private).
- `APP_URL`: the public Zuri Railway/custom-domain URL.
- `DATABASE_URL`: the PlanetScale PostgreSQL connection string for `nova8i`.
- `DB_CONNECTION=pgsql` and `DB_SSLMODE=require`.
- `SESSION_DRIVER=database`, `SESSION_DOMAIN` set to the production domain when using the Zuri custom domain, and `SESSION_SECURE_COOKIE=true`.
- `ZURI_ADMIN_SETUP_TOKEN`: a long random one-time setup token (for example, generate with `openssl rand -hex 32`). Keep it private.
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_REDIRECT_URI=https://YOUR_DOMAIN/auth/google/callback`.
- Configure SMTP mail variables before relying on password-reset email delivery.

## First owner account
After the first successful deployment and database migration, open `/admin/setup?token=YOUR_ZURI_ADMIN_SETUP_TOKEN`. Create the first owner account. The setup endpoint closes once an owner/admin already exists.

## Google OAuth
Register `https://YOUR_DOMAIN/auth/google/callback` as an authorized redirect URI in Google Cloud Console. Then add the client ID and secret to Railway.

## Important verification status
The GitHub changes are in this draft PR and have not been merged. The live PlanetScale credentials have not been added by this code change, migrations have not been run against the live database, and Railway deployment/HTTPS/Google OAuth/email delivery still need live verification. Do not switch production traffic until those checks pass.

## Data safety
No unprefixed tables are modified or dropped. Keep this Zuri project separate from the KIN repository and its application code.
