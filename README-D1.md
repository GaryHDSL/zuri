# Zuri Cloudflare D1 setup

Zuri is deployed as a Cloudflare Pages site with Pages Functions. The production D1 database is named `zuri` and the binding is `zuri`.

## Database
- Production D1 database ID: `f4d6bd3b-b2d3-492a-b8c0-3faffb248546`
- Binding: `zuri`
- Apply future migrations: `npx wrangler d1 migrations apply zuri --remote`
- Health check: `/api/health`

The schema includes enquiries, customer users, hashed login sessions, password-reset tokens, and migration history.

## Sign-in and administration
- Customer registration/sign-in: `/account.html`
- Customer dashboard: `/dashboard.html`
- Administrator setup: `/admin-setup.html`
- Administrator dashboard: `/admin.html`
- API: `/api/auth/register`, `/api/auth/login`, `/api/auth/me`, `/api/auth/logout`, `/api/admin/setup`, `/api/admin/enquiries`

Passwords are PBKDF2-SHA-256 hashes with per-user salts. Sessions use random bearer tokens in Secure, HttpOnly, SameSite cookies; only token hashes are stored in D1.

## Deployment
The GitHub repository `GaryHDSL/zuri` deploys the `main` branch to Cloudflare Pages project `zuri`. Both preview and production environments must bind D1 as `zuri` using the database ID above. Keep administrator secrets in Cloudflare Pages environment variables; never commit passwords or setup tokens.
