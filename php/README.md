# Zuri PHP + PostgreSQL VPS migration

This is a staged PHP migration for the existing Zuri website. The PHP front controller serves all existing `.html` page templates through PHP without changing their design, URLs, SEO metadata, CSS, JavaScript or images. All server-side database, authentication and enquiry operations are handled by PHP + PDO PostgreSQL. The current Cloudflare production deployment and `main` branch are not changed.

## VPS requirements

- Ubuntu 22.04/24.04 or a managed Linux VPS
- PHP 8.2+ with `pdo_pgsql`, `mbstring`, `curl`, `openssl`
- Apache 2.4 with `mod_rewrite` and `AllowOverride All`, or equivalent Nginx rewrite rules
- TLS/HTTPS certificate
- Outbound TLS connectivity to the PlanetScale PostgreSQL endpoint

## Deployment layout

Set the web document root to the repository root (the directory containing `index.php` and `index.html`). The root `.htaccess` routes existing `.html` page URLs through `php/page.php` and `/api/*` requests into the PHP handlers under `php/api/`. Existing public pages and assets are retained without redesign.

## Required environment variables

Configure these in the VPS service environment or hosting control panel. Do not add secrets to Git or paste them into chat.

- `DB_HOST`: PlanetScale PostgreSQL hostname
- `DB_PORT`: `5432`
- `DB_NAME`: database name used by the PlanetScale branch
- `DB_USER`: database role username
- `DB_PASSWORD`: newly rotated PlanetScale password
- `ADMIN_EMAIL`: Zuri administrator email
- `ADMIN_SETUP_TOKEN`: long random one-time setup key
- `APP_URL`: final HTTPS website URL
- `RESEND_API_KEY`: optional until password recovery email is enabled

The database password previously shared in chat must be rotated before deployment.

## Existing PostgreSQL schema compatibility

The PHP handlers are written for the four tables created in the PlanetScale SQL console:

- `users`: BIGSERIAL id, name, email, password_hash, created_at, updated_at
- `sessions`: BIGSERIAL id, user_id BIGINT, token_hash, expires_at, created_at
- `password_reset_tokens`: BIGSERIAL id, user_id BIGINT, token_hash, expires_at, created_at
- `enquiries`: BIGSERIAL id, name, email, phone, subject, message, enquiry_type, status, created_at, updated_at

The health endpoint checks table presence only; run it and the end-to-end tests after configuring the VPS. Do not run the older `migrations/postgres/0001_schema.sql` against this database without a reviewed migration because it describes a different column layout.

## Implemented PHP routes

- `/api/health`
- `/api/auth/register`
- `/api/auth/login`
- `/api/auth/me`
- `/api/auth/logout`
- `/api/auth/forgot`
- `/api/auth/reset`
- `/api/enquiries`
- `/api/admin/setup`
- `/api/admin/enquiries` (GET and PATCH)

## Before production cutover

1. Provision the VPS and configure PHP extensions, Apache/Nginx and HTTPS.
2. Rotate the PlanetScale role password and set the new environment variables.
3. Deploy this branch to a staging hostname, not the production domain.
4. Verify database health, registration, login, logout, administrator setup, enquiry storage and password reset email.
5. Only after passing tests, schedule the domain/DNS move. Keep Cloudflare production unchanged until then.

## Current status

PHP backend source and routing are committed to the `php-vps-migration` branch. It is not deployed to a VPS yet. A VPS provider/server and its secure environment configuration are still required.