# Zuri Laravel + Railway
This branch introduces Laravel 12 for Railway and keeps the existing Zuri HTML pages and media available from the Laravel public directory.

## Railway variables
Set in the Railway service:
- APP_KEY: generate using php artisan key:generate --show and set the generated value
- APP_ENV=production
- APP_DEBUG=false
- APP_URL: Railway public URL or final custom domain
- DATABASE_URL: PlanetScale PostgreSQL connection URL for nova8i
- DB_SSLMODE=require
- ADMIN_EMAIL
- ADMIN_SETUP_TOKEN: long random secret for first admin setup
- RESEND_API_KEY (password-recovery mail is not yet migrated)

Apply migrations/postgres/0001_schema.sql to nova8i before the health check will report ready. Never commit database credentials.

## GitHub Actions
Laravel CI validates Composer, boots the app, checks routes and runs tests on PRs and pushes. Railway deploy runs after successful CI on main. Add repository secret RAILWAY_TOKEN and repository variables RAILWAY_SERVICE_ID and RAILWAY_ENVIRONMENT_ID.

## Important
The first Laravel pass migrates health, enquiries, registration, login, session lookup/logout, admin setup and enquiry management APIs. Password-reset email delivery remains to be ported and tested before switching off the previous production host.
