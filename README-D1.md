# Zuri Cloudflare D1 setup

The site is a Cloudflare Pages static site with Pages Functions. The D1 binding is named `zuri` and points to the existing Cloudflare D1 database `zuri`.

## Database

- Apply migrations: `npx wrangler d1 migrations apply zuri --remote`
- Check the binding: open `/api/health` after the Pages deployment.
- The migrations create customer accounts and hashed login sessions and add enquiry workflow status.

## Administrator access

The production Cloudflare Pages variable `ADMIN_EMAIL` is configured as `sales@zurilogisticsgroup.co.za`. Register an account using this email address to access `/admin.html`.

## Required Pages environment variable

Set `ADMIN_EMAIL` in Cloudflare Pages → Settings → Variables and Secrets for Production (and Preview if required). Use the exact email address that should administer the dashboard. Register a customer account with that email to receive admin access. Do not put this email in source code.

## Customer and admin pages

- Customer registration/sign-in: `/account.html`
- Customer dashboard: `/dashboard.html`
- Admin enquiry dashboard: `/admin.html`
- API: `/api/auth/register`, `/api/auth/login`, `/api/auth/me`, `/api/auth/logout`, `/api/admin/enquiries`

Passwords are PBKDF2-SHA-256 hashes with per-user salts. Sessions use random bearer tokens in Secure, HttpOnly, SameSite cookies; only token hashes are stored in D1.

## Deployment

The repository is configured with `wrangler.toml` for Cloudflare Pages and D1. Confirm the Pages project builds from the repository root, then deploy the branch or merge the pull request. The D1 migration must be applied once to the remote database.
