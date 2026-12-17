# Zuri Cloudflare D1 setup

Zuri is deployed as a Cloudflare Pages site with Pages Functions. The D1 binding is named `zuri` and points to the production database named `zuri`.

## Database
- Production D1 database ID: `3e37c72f-d28b-4a2a-bebd-278b38896fa1`
- Binding: `zuri`
- Apply future migrations: `npx wrangler d1 migrations apply zuri --remote`
- Health check: `/api/health`

The database contains enquiries, customer users, hashed login sessions, password-reset tokens, and migration history.

## Sign-in and administration
- Customer registration/sign-in: `/account.html`
- Customer dashboard: `/dashboard.html`
- Administrator setup: `/admin-setup.html`
- Administrator dashboard: `/admin.html`
- API: `/api/auth/register`, `/api/auth/login`, `/api/auth/me`, `/api/auth/logout`, `/api/admin/setup`, `/api/admin/enquiries`

Production administrator email and the one-time setup key are stored as Cloudflare Pages environment variables/secrets. Do not commit the setup key or passwords to source control. To administer the site, use the configured `ADMIN_EMAIL` value in Cloudflare Pages.

Passwords are PBKDF2-SHA-256 hashes with per-user salts. Sessions use random bearer tokens in Secure, HttpOnly, SameSite cookies; only token hashes are stored in D1.

## Deployment
The GitHub repository `GaryHDSL/zuri` deploys the `main` branch to Cloudflare Pages project `zuri`. The production and preview D1 bindings both point to the database above.
