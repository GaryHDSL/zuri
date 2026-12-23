import hashlib
import os
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from typing import Generator

import bcrypt
import psycopg
from fastapi import Depends, FastAPI, HTTPException, Request, Response, status
from pydantic import BaseModel, EmailStr, Field
from psycopg.rows import dict_row

APP_NAME = "zuri-python-api"
COOKIE_NAME = "zuri_session"
SESSION_DAYS = int(os.getenv("ACCOUNT_SESSION_DAYS", "7"))
DATABASE_URL = os.getenv("DATABASE_URL") or os.getenv("DB_URL") or ""
COOKIE_SECURE = os.getenv("COOKIE_SECURE", "true").lower() == "true"

app = FastAPI(title="Zuri Logistics Group API", version="0.1.0")


def get_db() -> Generator[psycopg.Connection, None, None]:
    if not DATABASE_URL:
        raise HTTPException(status_code=503, detail="Database is not configured")
    conn = psycopg.connect(DATABASE_URL, row_factory=dict_row, connect_timeout=8)
    try:
        yield conn
    finally:
        conn.close()


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt(rounds=12)).decode("ascii")


def verify_password(password: str, stored_hash: str, salt: str | None) -> tuple[bool, bool]:
    """Return (valid, is_legacy_pbkdf2)."""
    if salt:
        candidates = [
            hashlib.pbkdf2_hmac(
                "sha256", password.encode("utf-8"), salt.encode("utf-8"), 210000, dklen=size
            ).hex()
            for size in (32, 64)
        ]
        return any(secrets.compare_digest(candidate, stored_hash or "") for candidate in candidates), True
    if not stored_hash.startswith(("$2a$", "$2b$", "$2y$")):
        return False, False
    normalized = "$2b$" + stored_hash[4:] if stored_hash.startswith("$2y$") else stored_hash
    try:
        return bcrypt.checkpw(password.encode("utf-8"), normalized.encode("ascii")), False
    except ValueError:
        return False, False


def public_user(row: dict) -> dict:
    return {
        "id": row["id"],
        "name": row["name"],
        "email": row["email"],
        "phone": row.get("phone"),
        "account_type": row.get("account_type") or "client",
        "status": row.get("status") or "active",
    }


def current_user(request: Request, conn: psycopg.Connection) -> dict:
    token = request.cookies.get(COOKIE_NAME, "")
    if not token and request.headers.get("authorization", "").lower().startswith("bearer "):
        token = request.headers["authorization"][7:].strip()
    if not token or len(token) != 64:
        raise HTTPException(status_code=401, detail="Authentication required")
    with conn.cursor() as cur:
        cur.execute(
            """SELECT u.id, u.name, u.email, p.phone,
                      COALESCE(p.account_type, 'client') AS account_type,
                      COALESCE(p.status, 'active') AS status
               FROM sessions s
               JOIN users u ON u.id = s.user_id
               LEFT JOIN account_profiles p ON p.user_id = u.id
               WHERE s.token_hash = %s AND s.expires_at > NOW()""",
            (token_hash(token),),
        )
        row = cur.fetchone()
    if not row or row["status"] != "active":
        raise HTTPException(status_code=401, detail="Session expired or account inactive")
    return row


class RegisterBody(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(min_length=12, max_length=200)
    phone: str | None = Field(default=None, max_length=40)
    account_type: str = Field(default="client", pattern="^(client|transporter)$")


class LoginBody(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=200)


class LoadBody(BaseModel):
    pickup_location: str = Field(min_length=2, max_length=500)
    delivery_location: str = Field(min_length=2, max_length=500)
    cargo_description: str = Field(min_length=2, max_length=5000)
    load_date: datetime | None = None


class VehicleBody(BaseModel):
    registration_number: str = Field(min_length=2, max_length=100)
    vehicle_type: str = Field(min_length=2, max_length=100)
    capacity: str | None = Field(default=None, max_length=100)


@app.get("/api/health")
def health(conn: psycopg.Connection = Depends(get_db)):
    required = {
        "users", "sessions", "password_reset_tokens", "enquiries",
        "account_profiles", "companies", "transporters", "vehicles",
        "loads", "bookings", "quotations", "invoices", "payments",
        "documents", "notifications", "messages",
    }
    with conn.cursor() as cur:
        cur.execute(
            "SELECT table_name FROM information_schema.tables "
            "WHERE table_schema = 'public' AND table_type = 'BASE TABLE'"
        )
        found = {row["table_name"] for row in cur.fetchall()}
        cur.execute("SELECT 1 AS ok")
        db_ok = cur.fetchone()["ok"] == 1
    missing = sorted(required - found)
    return {
        "ok": db_ok and not missing,
        "service": APP_NAME,
        "database": "connected" if db_ok else "unavailable",
        "schema": "ready" if not missing else "incomplete",
        "missing_tables": missing,
    }


@app.post("/api/auth/register", status_code=status.HTTP_201_CREATED)
def register(body: RegisterBody, response: Response, conn: psycopg.Connection = Depends(get_db)):
    email = str(body.email).strip().lower()
    user_id = str(uuid.uuid4())
    token = secrets.token_hex(32)
    expires = datetime.now(timezone.utc) + timedelta(days=SESSION_DAYS)
    try:
        with conn.transaction():
            with conn.cursor() as cur:
                cur.execute("SELECT 1 FROM users WHERE LOWER(email) = %s", (email,))
                if cur.fetchone():
                    raise HTTPException(status_code=409, detail="An account with this email already exists")
                cur.execute(
                    "INSERT INTO users (id, name, email, password_hash, password_salt) "
                    "VALUES (%s, %s, %s, %s, '')",
                    (user_id, body.name.strip(), email, hash_password(body.password)),
                )
                cur.execute(
                    "INSERT INTO account_profiles (user_id, phone, account_type, status) "
                    "VALUES (%s, %s, %s, 'active')",
                    (user_id, body.phone, body.account_type),
                )
                if body.account_type == "transporter":
                    cur.execute(
                        """INSERT INTO transporters
                           (id, user_id, transporter_type, service_regions, verification_status)
                           VALUES (%s, %s, %s, %s, 'pending')""",
                        (str(uuid.uuid4()), user_id, "general", "[]"),
                    )
                cur.execute(
                    "INSERT INTO sessions (token_hash, user_id, expires_at, created_at) "
                    "VALUES (%s, %s, %s, NOW())",
                    (token_hash(token), user_id, expires),
                )
    except psycopg.errors.UniqueViolation:
        raise HTTPException(status_code=409, detail="An account with this email already exists")
    response.set_cookie(
        COOKIE_NAME, token, max_age=SESSION_DAYS * 86400, httponly=True,
        secure=COOKIE_SECURE, samesite="lax", path="/",
    )
    return {"ok": True, "user": {
        "id": user_id, "name": body.name.strip(), "email": email,
        "phone": body.phone, "account_type": body.account_type, "status": "active",
    }}


@app.post("/api/auth/login")
def login(body: LoginBody, response: Response, conn: psycopg.Connection = Depends(get_db)):
    email = str(body.email).strip().lower()
    with conn.cursor() as cur:
        cur.execute(
            """SELECT u.id, u.name, u.email, u.password_hash, u.password_salt,
                      p.phone, COALESCE(p.account_type, 'client') AS account_type,
                      COALESCE(p.status, 'active') AS status
               FROM users u LEFT JOIN account_profiles p ON p.user_id = u.id
               WHERE LOWER(u.email) = %s""",
            (email,),
        )
        row = cur.fetchone()
    if not row or row["status"] != "active":
        raise HTTPException(status_code=401, detail="Email or password is incorrect")
    valid, legacy = verify_password(body.password, row["password_hash"], row["password_salt"])
    if not valid:
        raise HTTPException(status_code=401, detail="Email or password is incorrect")
    token = secrets.token_hex(32)
    with conn.transaction():
        with conn.cursor() as cur:
            if legacy:
                cur.execute(
                    "UPDATE users SET password_hash = %s, password_salt = '' WHERE id = %s",
                    (hash_password(body.password), row["id"]),
                )
            cur.execute(
                "INSERT INTO sessions (token_hash, user_id, expires_at, created_at) "
                "VALUES (%s, %s, NOW() + (%s * INTERVAL '1 day'), NOW())",
                (token_hash(token), row["id"], SESSION_DAYS),
            )
    response.set_cookie(
        COOKIE_NAME, token, max_age=SESSION_DAYS * 86400, httponly=True,
        secure=COOKIE_SECURE, samesite="lax", path="/",
    )
    return {"ok": True, "user": public_user(row)}


@app.get("/api/auth/me")
def me(request: Request, conn: psycopg.Connection = Depends(get_db)):
    return {"ok": True, "user": public_user(current_user(request, conn))}


@app.post("/api/auth/logout")
def logout(request: Request, response: Response, conn: psycopg.Connection = Depends(get_db)):
    token = request.cookies.get(COOKIE_NAME, "")
    if token:
        with conn.cursor() as cur:
            cur.execute("DELETE FROM sessions WHERE token_hash = %s", (token_hash(token),))
        conn.commit()
    response.delete_cookie(COOKIE_NAME, path="/", httponly=True, secure=COOKIE_SECURE, samesite="lax")
    return {"ok": True}


@app.get("/api/loads")
def list_loads(request: Request, conn: psycopg.Connection = Depends(get_db)):
    current_user(request, conn)
    with conn.cursor() as cur:
        cur.execute(
            """SELECT id, pickup_location, delivery_location, cargo_description,
                      load_date, status, created_at
               FROM loads WHERE status = 'open' ORDER BY created_at DESC LIMIT 100"""
        )
        rows = cur.fetchall()
    return {"ok": True, "loads": rows}


@app.post("/api/loads", status_code=status.HTTP_201_CREATED)
def create_load(body: LoadBody, request: Request, conn: psycopg.Connection = Depends(get_db)):
    actor = current_user(request, conn)
    if actor["account_type"] != "client":
        raise HTTPException(status_code=403, detail="Only client accounts can publish loads")
    load_id = str(uuid.uuid4())
    with conn.cursor() as cur:
        cur.execute(
            """INSERT INTO loads
               (id, client_id, pickup_location, delivery_location, cargo_description, load_date, status)
               VALUES (%s, %s, %s, %s, %s, %s, 'open')
               RETURNING id, pickup_location, delivery_location, cargo_description, load_date, status, created_at""",
            (load_id, actor["id"], body.pickup_location, body.delivery_location,
             body.cargo_description, body.load_date.date() if body.load_date else None),
        )
        row = cur.fetchone()
    conn.commit()
    return {"ok": True, "load": row}


@app.get("/api/transporter/profile")
def transporter_profile(request: Request, conn: psycopg.Connection = Depends(get_db)):
    actor = current_user(request, conn)
    if actor["account_type"] != "transporter":
        raise HTTPException(status_code=403, detail="Transporter account required")
    with conn.cursor() as cur:
        cur.execute(
            """SELECT t.id, t.user_id, t.company_id, t.transporter_type,
                      t.service_regions, t.verification_status, t.created_at
               FROM transporters t WHERE t.user_id = %s""",
            (actor["id"],),
        )
        profile = cur.fetchone()
        cur.execute(
            """SELECT id, registration_number, vehicle_type, capacity, status, created_at
               FROM vehicles WHERE transporter_id = %s ORDER BY created_at DESC""",
            (profile["id"],),
        ) if profile else None
        vehicles = cur.fetchall() if profile else []
    return {"ok": True, "profile": profile, "vehicles": vehicles}


@app.post("/api/transporter/vehicles", status_code=status.HTTP_201_CREATED)
def add_vehicle(body: VehicleBody, request: Request, conn: psycopg.Connection = Depends(get_db)):
    actor = current_user(request, conn)
    if actor["account_type"] != "transporter":
        raise HTTPException(status_code=403, detail="Transporter account required")
    vehicle_id = str(uuid.uuid4())
    with conn.cursor() as cur:
        cur.execute("SELECT id FROM transporters WHERE user_id = %s", (actor["id"],))
        transporter = cur.fetchone()
        if not transporter:
            raise HTTPException(status_code=404, detail="Transporter profile not found")
        cur.execute(
            """INSERT INTO vehicles (id, transporter_id, registration_number, vehicle_type, capacity)
               VALUES (%s, %s, %s, %s, %s)
               RETURNING id, transporter_id, registration_number, vehicle_type, capacity, status, created_at""",
            (vehicle_id, transporter["id"], body.registration_number.strip().upper(),
             body.vehicle_type.strip(), body.capacity),
        )
        vehicle = cur.fetchone()
    conn.commit()
    return {"ok": True, "vehicle": vehicle}
