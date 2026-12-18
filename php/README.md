# Zuri PHP VPS migration (staging branch)

This branch is a PHP migration staging area. The live Cloudflare Pages site on `main` is not changed.

## Runtime requirements

- PHP 8.2 or newer
- PHP extensions: `pdo`, `pdo_pgsql`, `openssl`, `mbstring`
- Apache with mod_rewrite or Nginx with PHP-FPM
- Outbound TLS access from the VPS to the PlanetScale PostgreSQL host

## Environment variables

Set these in the VPS control panel or service environment. Do not put secrets in Git:

- `DB_HOST`: PlanetScale PostgreSQL host
- `DB_PORT`: `5432`
- `DB_NAME`: database name
- `DB_USER`: PlanetScale database role
- `DB_PASSWORD`: newly rotated PlanetScale role password

The previously shared database password should be rotated before VPS deployment.

## First connection test

After PHP and the environment variables are configured, open:

`https://YOUR-VPS-DOMAIN/php/api/health.php`

Expected response includes `"ok": true`, `"database": "connected"`, and all four required table names.

## Important schema compatibility check

The SQL previously run created BIGSERIAL IDs and an enquiries table with columns such as `subject`, `message`, and `enquiry_type`. The current Cloudflare JavaScript registration code expects text IDs and a `password_salt` column. The health check only verifies table names; it does not verify column compatibility.

Do not switch production traffic or run an additional schema migration until the actual columns are checked and the PHP authentication/enquiry handlers are aligned with them.

## Deployment status

Not deployed. A VPS provider, server address/control-panel access, and secure environment configuration are still required. Do not point the production domain at this staging branch until end-to-end tests pass.
