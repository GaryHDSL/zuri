# Zuri Logistics — Python + PostgreSQL deployment

This branch runs the Zuri website through a Python Flask application and Gunicorn. The existing HTML, CSS, JavaScript, images and vendor assets are retained and served by Flask so the current site presentation is preserved while the server, routing and API move to Python. PostgreSQL is the only database. This application does not use Cloudflare D1 or R2.

## Runtime
- Python 3.11+
- Flask and Gunicorn
- psycopg 3 with TLS (`sslmode=require`)
- PlanetScale PostgreSQL

## Environment variables
Preferred: set one `DATABASE_URL` secret containing the full PostgreSQL connection URL supplied by PlanetScale. The Flask app reads this URL directly, including its port and TLS query parameters; an explicit URL `sslmode` is preserved. If the URL has no `sslmode`, the app requires TLS by default. Alternatively, set `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, and `DB_PASSWORD` separately (with `DB_SSLMODE` optional). Set `ADMIN_EMAIL`, `ADMIN_SETUP_TOKEN`, and `APP_URL`; set `RESEND_API_KEY` and `RESET_FROM_EMAIL` for password-reset email delivery. Never commit `.env`, a real connection URL, or database credentials. Rotate any database password previously pasted into chat or committed to a file before using it.

## Database compatibility
The app targets the PostgreSQL tables previously created for Zuri: `users`, `sessions`, `password_reset_tokens`, and `enquiries`. Expected user columns include `id`, `name`, `email`, `password_hash`, `created_at`, and `updated_at`; session columns include `id`, `user_id`, `token_hash`, `expires_at`, and `created_at`; reset-token columns include `id`, `user_id`, `token_hash`, `expires_at`, and `created_at`; enquiry columns include `id`, `name`, `email`, `phone`, `subject`, `message`, `enquiry_type`, `status`, `created_at`, and `updated_at`. Check the live schema before enabling traffic; do not run destructive schema changes.

## Run locally
1. Create a Python virtual environment.
2. Install dependencies with `pip install -r requirements.txt`.
3. Set environment variables from `.env.example` in your shell or hosting dashboard.
4. Run `python app.py` for a local smoke test, or `gunicorn --bind 0.0.0.0:8000 app:app`.
5. Test `/api/health`, registration, login, logout, enquiry submission and admin access over HTTPS.

## Hosting
Deploy this branch to a Python-capable VPS or application host, configure the environment variables, and point the domain to the Python service using the host's HTTPS reverse proxy. Cloudflare Pages cannot execute this Flask application as a normal Python server; do not deploy this branch as a static Pages site. Keep the existing production site untouched until the Python host passes end-to-end tests.

## Important
- Session cookies are Secure, HttpOnly and SameSite=Lax; use HTTPS.
- The administrator is identified by `ADMIN_EMAIL`.
- Password reset emails require a working Resend API key and verified sender domain.
- Existing browser HTML/CSS/JavaScript remain frontend assets. Python now serves the pages and owns all server-side routes and API operations.
