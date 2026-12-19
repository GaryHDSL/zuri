# Zuri Python backend

This branch keeps the existing public website files and moves the application API to Django.

## Architecture

- Public website: Cloudflare Pages (existing HTML, CSS, images and JavaScript).
- API: Django 5.2 / Gunicorn, deployed as the Render web service defined in `render.yaml`.
- Database: PostgreSQL through `DATABASE_URL`. Production deliberately refuses to start without this variable; it will not silently use an ephemeral SQLite file.
- Browser API paths remain `/api/...`. The Pages Function proxy forwards them to `https://api.zurilogisticsgroup.co.za` so the existing account, enquiry and admin pages keep their same-origin URLs and session cookie.

## Render service configuration

Create the Render service from this repository and this branch (`python-backend-repair)) using the root `render.yaml` Blueprint. The service root directory is `backend`. Add these secrets in Render:

- `DATABASE_URL`: the PostgreSQL connection URL for the selected production database, including SSL settings required by that provider.
- `EMAIL_HOST_PASSWORD`: the Resend SMTP API key. Do not commit it to GitHub.

The blueprint generates `DJANGO_SECRET_KEY` and `ADMIN_SETUP_TOKEN`. Do not expose either value.

Add the custom domain `api.zurilogisticsgroup.co.za` to the Render service and configure the DNS record Render provides. The Pages proxy already targets that hostname.

## Initial administrator

After the service is deployed and the database migrations have completed, open `/admin-setup.html` on the Zuri website. Use the generated `ADMIN_SETUP_TOKEN` from the Render service environment settings, then create the administrator account for the configured `ADMIN_EMAIL`. This is a one-time bootstrap; afterwards the endpoint refuses to create another account. The regular Django admin is at `/django-admin/` on the API host.

## Validation

Run from `backend`:

```bash
python -m pip install -r requirements.txt
python manage.py check
python manage.py makemigrations --check --dry-run
python manage.py migrate
python manage.py test
```

The API health endpoint is `/api/health`. Registration, login, session lookup, logout, password recovery, enquiries and admin enquiry management use the same endpoints already called by the Zuri website.

## Cutover safety

Do not delete the existing D1 database until the Django service, registration, login, password recovery, contact enquiries and admin dashboard have been verified end-to-end. The inspected D1 database currently has no user or enquiry records, but keep it intact until cutover is confirmed.
