# Zuri Cloudflare D1 setup

Zuri is deployed as a Cloudflare Pages site with Pages Functions. The production D1 binding is named `zuri` and points to the production database named `zuri`.

## Database
- Production D1 database ID: `3e37c72f-d28b-4a2a-bebd-278b38896fa1`
- Binding: `zuri`
- Migrations: `migrations/`
- Health check: `/api/health`

The database stores website enquiries, customer users, hashed login sessions, password-reset tokens, client service requests, and migration history.

## Client portal
- Registration/sign-in: `/account.html`
- Client dashboard: `/dashboard.html`
- Client request API: `GET/POST /api/client/requests`
- Each client can read only requests attached to their own authenticated user ID.
- Client request data is stored in D1 table `client_requests`.

## Administration
- Administrator dashboard: `/admin.html`
- Administrator setup page: `/admin-setup.html`
- Enquiry API: `/api/admin/enquiries`
- Client request management API: `/api/admin/client-requests`
- Admin access is checked against the authenticated session and the Cloudflare Pages `ADMIN_EMAIL` variable.

## Security
Passwords are PBKDF2-SHA-256 hashes with per-user salts. Sessions use random bearer tokens in Secure, HttpOnly, SameSite cookies; only token hashes are stored in D1. Client request APIs derive the owner from the session cookie and never accept a client-supplied user ID.

## Deployment
The GitHub repository `GaryHDSL/zuri` deploys the `main` branch to Cloudflare Pages project `zuri`. Production and preview D1 bindings should both use the database above. Cloudflare Pages Functions use the `context.env.zuri` binding.
