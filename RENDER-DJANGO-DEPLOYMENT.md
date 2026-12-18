# Zuri Django + PlanetScale Render deployment (staging branch)

This branch is a separate, non-production deployment preparation. It does not modify the `main` branch, the Cloudflare Pages project, or the Cloudflare D1 database.

## Architecture

- Existing Zuri HTML/CSS/JavaScript pages are served from the repository root by Django.
- Django implements the existing `/api/*` account, enquiry, administrator and health endpoints.
- PostgreSQL is accessed through the Render `DATABASE_URL` secret.
- The existing PostgreSQL schema is expected to match `migrations/postgres/0001_schema.sql`.
- Passwords retain the existing PBKDF2-HMAC-SHA256 format (210,000 iterations) and existing session token hashes, so existing account records can remain usable after a verified data migration.

## Deploy as a separate Render service

1. Open https://dashboard.render.com/ and choose **New → Blueprint**.
2. Connect `GaryHDSL/zuri` and select branch `render-django-planetscale`.
3. Render should detect `render.yaml` and propose a free web service named `zuri-django`.
4. Before deploying, add the required secret values in the Render service environment:
   - `DATABASE_URL`: the PostgreSQL connection URL for the PlanetScale `nova8i` database and an active role. Copy it directly from PlanetScale's connection panel into Render. Never commit it to Git or share it in chat.
   - `ADMIN_SETUP_TOKEN`: a new, random secret of at least 32 characters.
   - `RESEND_API_KEY`: only needed for password-reset emails.
5. Keep `ADMIN_EMAIL` as `susugorger@gmail.com` unless the account owner explicitly changes it.
6. Deploy and wait for the build to complete. Render's health check calls `/api/health`.

## Database verification gate

The health endpoint verifies a live PostgreSQL connection and the four required existing tables:
`users`, `sessions`, `password_reset_tokens`, and `enquiries`.

Do not run destructive schema migrations, reset the database, or change the live Cloudflare Pages domain. If the health check reports missing tables or a connection failure, stop and fix the database configuration first.

The assistant cannot verify PlanetScale connectivity until the Render service has a valid `DATABASE_URL` secret. The URL and password must be entered directly in Render, not sent through chat.

## Cutover

Do not point `zurilogisticsgroup.co.za` at Render yet. First test:
- `/api/health` reports PostgreSQL connected and schema ready.
- Existing user login works.
- New client registration works.
- Admin sign-in and enquiry list work.
- Enquiry submission works.
- Password reset works after configuring Resend.

Only after these tests pass should a separate DNS cutover be considered. Keep Cloudflare D1 and the existing Cloudflare Pages deployment intact as rollback/backup until the new service has been verified and data consistency has been confirmed.

## Free-tier note

Render free web services may sleep when idle and can take time to wake. This is suitable for a staging test but may not be ideal for a business-critical production portal.
