from __future__ import annotations

import logging
import os
from contextlib import asynccontextmanager
from typing import Any, AsyncIterator, Generator
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

import certifi
import psycopg
from fastapi import HTTPException, Request
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool

logger = logging.getLogger("zuri.database")


def database_url() -> str:
    value = os.getenv("DATABASE_URL", "").strip()
    if not value:
        raise ValueError("DATABASE_URL is required")
    parts = urlsplit(value)
    if parts.scheme not in {"postgres", "postgresql", "pgsql"}:
        raise ValueError("DATABASE_URL must use PostgreSQL")
    if not (parts.hostname or "").lower().endswith(".pg.psdb.cloud"):
        raise ValueError("DATABASE_URL must target PlanetScale PostgreSQL")
    if parts.path.strip("/") != "postgres":
        raise ValueError("PlanetScale PostgreSQL requires the postgres database path")

    query = dict(parse_qsl(parts.query, keep_blank_values=True))
    query["sslmode"] = "verify-full"
    query["sslrootcert"] = certifi.where()
    return urlunsplit((parts.scheme, parts.netloc, parts.path, urlencode(query), parts.fragment))


def create_pool(url: str | None = None) -> ConnectionPool:
    max_size = int(os.getenv("DB_POOL_MAX_SIZE", "8"))
    if not 1 <= max_size <= 50:
        raise ValueError("DB_POOL_MAX_SIZE must be between 1 and 50")
    return ConnectionPool(
        conninfo=url or database_url(),
        min_size=1,
        max_size=max_size,
        timeout=8,
        kwargs={"row_factory": dict_row, "connect_timeout": 8, "application_name": "zuri-fastapi"},
        open=False,
    )


@asynccontextmanager
async def lifespan(app: Any) -> AsyncIterator[None]:
    pool: ConnectionPool | None = None
    if os.getenv("DATABASE_URL", "").strip():
        pool = create_pool()
        pool.open(wait=False)
    app.state.db_pool = pool
    try:
        yield
    finally:
        if pool is not None:
            pool.close()


def get_db(request: Request) -> Generator[psycopg.Connection, None, None]:
    pool: ConnectionPool | None = getattr(request.app.state, "db_pool", None)
    if pool is None:
        raise HTTPException(status_code=503, detail="Database is unavailable")
    try:
        with pool.connection() as conn:
            yield conn
    except psycopg.Error as exc:
        logger.error("database checkout failed", extra={"sqlstate": exc.sqlstate})
        raise HTTPException(status_code=503, detail="Database is unavailable") from None


def safe_database_error(exc: Exception) -> dict[str, str]:
    sqlstate = getattr(exc, "sqlstate", None)
    if sqlstate:
        logger.error("database operation failed", extra={"sqlstate": sqlstate})
    else:
        logger.error("database operation failed", extra={"error_type": type(exc).__name__})
    return {"ok": "false", "error": "The database operation could not be completed."}
