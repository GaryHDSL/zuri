# Zuri PostgreSQL migration

The Pages Functions use the Cloudflare Pages binding `HYPERDRIVE` to reach the PlanetScale PostgreSQL database. The shared adapter is `functions/api/_db.js` and uses `postgres.js` with prepared statements disabled for Hyperdrive compatibility.

## Apply the database schema

Open the PlanetScale `nova8i` PostgreSQL branch and run the complete SQL in `migrations/postgres/0001_schema.sql` in its SQL console. The script is safe to re-run and creates the enquiries, users, sessions, and password-reset tables plus indexes.

## Verify

After applying the SQL, open `/api/health` on the Zuri website. A successful response reports PostgreSQL connected and schema ready.

Do not commit database credentials or connection strings. Rotate any credential that has been exposed and keep the replacement only in the PlanetScale role / Cloudflare Hyperdrive configuration.


## Add the logistics tables

After the initial schema is installed, run the complete SQL in
`migrations/postgres/0002_logistics_tables.sql` in the same PlanetScale
PostgreSQL branch. This is an additive migration and keeps the existing
authentication and enquiry tables intact.

It creates: `companies`, `transporters`, `vehicles`, `loads`,
`bookings`, `quotations`, `invoices`, `payments`, `documents`,
`notifications`, and `messages`.

The migration does not contain credentials and does not upload document files;
`documents.storage_key` stores a reference to the configured file-storage
system. Apply the SQL once in PlanetScale, then verify the tables in the
PlanetScale database console before connecting application features.
