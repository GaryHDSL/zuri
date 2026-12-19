"""Idempotently create the Zuri PostgreSQL tables during Render deployment.

This only uses CREATE TABLE/INDEX IF NOT EXISTS from the checked-in schema.
It does not drop, truncate, or alter existing data.
"""
import os
from pathlib import Path

import psycopg


def main():
    database_url = os.environ.get("DATABASE_URL", "").strip()
    if not database_url:
        raise SystemExit(
            "DATABASE_URL is missing. Add the PlanetScale nova8i connection string "
            "to the zuri-django Render service environment."
        )

    schema_path = Path(__file__).resolve().parents[1] / "migrations" / "postgres" / "0001_schema.sql"
    if not schema_path.is_file():
        raise SystemExit(f"PostgreSQL schema file not found: {schema_path}")

    sql = schema_path.read_text(encoding="utf-8")
    try:
        with psycopg.connect(database_url, connect_timeout=15) as conn:
            with conn.cursor() as cur:
                cur.execute(sql, prepare=False)
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT table_name FROM information_schema.tables "
                    "WHERE table_schema = current_schema() AND table_type = 'BASE TABLE'"
                )
                found = {row[0] for row in cur.fetchall()}

        required = {"users", "sessions", "password_reset_tokens", "enquiries"}
        missing = sorted(required - found)
        if missing:
            raise SystemExit("PostgreSQL schema setup incomplete; missing tables: " + ", ".join(missing))
        print("PostgreSQL schema verified: users, sessions, password_reset_tokens, enquiries")
    except psycopg.Error as exc:
        # Never print the connection URL or credentials.
        detail = f"SQLSTATE={exc.sqlstate}" if exc.sqlstate else type(exc).__name__
        raise SystemExit(
            "Could not connect to PostgreSQL or initialise the Zuri schema. "
            f"{detail}. Check DATABASE_URL in Render and confirm it belongs to PlanetScale nova8i."
        ) from None


if __name__ == "__main__":
    main()
