# Zuri Python API (parallel rollout)

This FastAPI service is an additive replacement candidate for the Laravel API. It does not replace the Laravel service or change the website routing. Deploy it as a separate Railway service until the checks below pass.

## Runtime

- Python 3.12+
- FastAPI + Uvicorn
- Psycopg 3 (PostgreSQL)
- PlanetScale PostgreSQL
- Existing Zuri static frontend remains unchanged

## Environment

Set `DATABASE_URL` to the PlanetScale PostgreSQL connection string in Railway Variables (secret). Never commit it. Set `COOKIE_SECURE=true` in production. The service listens on Railway's `PORT`. The repository is a monorepo: create a separate Railway service connected to this repo and set its Root Directory to `/python-backend`. Set the Build Command to `pip install -r requirements.txt` and the Start Command to `uvicorn app.main:app --host 0.0.0.0 --port $PORT`. Use `/api/health` as the healthcheck path. These settings belong in the Railway service dashboard for a new service; Railway's legacy `railway.json` config-as-code is deprecated for new services.

## Database preparation

Run `migrations/postgres/0003_python_backend.sql` in the same PlanetScale database before starting this API. This only creates the additive `account_profiles` table; it does not alter, drop, or rewrite existing users or the 15 existing application tables.

The profile table stores phone, account type and account status separately because the current `users` table has only the original six columns. Existing users without a profile are treated as active clients until an administrator assigns their proper account type. New public registrations accept only `client` and `transporter`.

The current manually-created logistics tables use the column names in `0003_python_backend.sql` and the existing live schema. Do not apply the older draft `0002_logistics_tables.sql` again to an already-populated database.

## Run locally

```bash
cd python-backend
python -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt
export DATABASE_URL='postgresql://...'
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

## Initial API routes

- `GET /api/health`
- `POST /api/auth/register`
- `POST /api/auth/login`
- `GET /api/auth/me`
- `POST /api/auth/logout`
- `GET /api/loads`
- `POST /api/loads` (client)
- `GET /api/transporter/profile`
- `POST /api/transporter/vehicles` (transporter)

The API retains the `zuri_session` HttpOnly cookie and the original `users` / `sessions` / `password_reset_tokens` tables. Legacy PBKDF2 password hashes are verified and upgraded to bcrypt after a successful login; Laravel bcrypt hashes are also accepted.

## Safety and rollout

1. Keep the Laravel service live.
2. Apply the additive SQL migration and verify it.
3. Deploy this service separately with the same PlanetScale database URL.
4. Verify `/api/health`, then test registration and login with dedicated test accounts (one client and one transporter).
5. Verify that sessions are stored and revoked and that a client can publish a load and a transporter can register a vehicle.
6. Only after frontend contract tests and a full smoke test should routing be switched. Do not delete Laravel until the Python service has run successfully in production and a rollback window has passed.

This initial parallel slice deliberately does not claim parity for Google OAuth, email password reset delivery, admin permissions, marketplace products, quotation/invoice workflows, or document uploads. Those remain on Laravel until implemented and tested in later phases.
