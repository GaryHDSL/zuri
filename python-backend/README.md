# Zuri FastAPI service

This is a parallel API service. Laravel remains the production application and the frontend's current service until the Python API passes integration and acceptance tests. Do not change DNS, the Laravel Railway service, or production routing as part of deploying this service.

## Railway service setup

Create a separate Railway service from the same repository with root directory `/python-backend`.

- Build command: `pip install -r requirements.txt`
- Start command: `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
- Healthcheck path: `/api/health`
- Set `DATABASE_URL` in Railway's encrypted Variables UI to the PlanetScale PostgreSQL connection for `nova8i`. Do not put it in Git, a build argument, or logs.
- Set `COOKIE_SECURE=true` and `ACCOUNT_SESSION_DAYS=7`.
- Optional pool size: `DB_POOL_MAX_SIZE` (default 8; max 50).

The service requires a PlanetScale PostgreSQL hostname ending in `.pg.psdb.cloud`, database path `postgres`, and verifies TLS with `sslmode=verify-full` and a CA bundle. Use only the connection string supplied for the intended `nova8i` database. A successful build or health response from a local fake DB does not prove Railway-to-PlanetScale connectivity. `/api/health` checks connectivity and required tables and returns no database name or credentials.

## Data and migrations

The service targets the existing text-ID PostgreSQL schema described by `../migrations/postgres/0001_schema.sql`, `0002_logistics_tables.sql`, and `0003_python_backend.sql`. Existing Laravel tables and rows must be preserved. The service does not auto-run migrations at startup. Review the migration state and schema in the intended database before applying any migration; never point migration commands at production by default.

## Local checks

Use Python 3.12, install `requirements-dev.txt`, then run `python -m compileall -q app tests` and `python -m pytest -q`. The live integration test requires a separately provisioned disposable database via `TEST_DATABASE_URL`; the suite deliberately does not use `DATABASE_URL` for writes.

## Current implementation boundary

Implemented in this parallel service: account registration/login/logout/session lookup, Laravel bcrypt and legacy PBKDF2 password verification, enquiries, owned company creation/listing, transporter profile and vehicle registration, load listing/publishing, booking applications, quotation creation, and dashboard counts.

Still required before this service can replace or receive production traffic: email verification and password reset delivery/completion; login/reset rate limiting; full company/profile/vehicle/load/booking/quotation lifecycle management; invoices and payments; private document storage/verification; notifications and messaging; administrative APIs; end-to-end Laravel frontend contract checks; and a real dedicated PlanetScale schema/workflow test. The current API does not claim those features are complete.

## Rollback

Keep the Laravel service and its routing active. If this service fails, stop or roll back only the separate Python Railway service; frontend traffic remains on Laravel. Do not drop existing database tables or reverse shared migrations as part of an application rollback.
