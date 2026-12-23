from __future__ import annotations

import logging
import os
import secrets
import uuid
from datetime import date, datetime, timedelta, timezone
from typing import Any

import psycopg
from fastapi import Depends, FastAPI, HTTPException, Request, Response, status
from pydantic import BaseModel, EmailStr, Field
from psycopg.rows import dict_row

from app.database import get_db, lifespan
from app.security import hash_password, token_hash, verify_password

logger = logging.getLogger("zuri.api")
COOKIE_NAME = "zuri_session"
SESSION_DAYS = min(max(int(os.getenv("ACCOUNT_SESSION_DAYS", "7")), 1), 30)
COOKIE_SECURE = os.getenv("COOKIE_SECURE", "true").lower() == "true"
app = FastAPI(title="Zuri Logistics Group API", version="1.0.0", lifespan=lifespan)


class Register(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(min_length=12, max_length=200)
    phone: str | None = Field(default=None, max_length=40)
    account_type: str = Field(default="client", pattern="^(client|transporter)$")


class Login(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=200)


class Enquiry(BaseModel):
    form_type: str = Field(default="contact", pattern="^(contact|sourcing)$")
    name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    phone: str | None = Field(default=None, max_length=40)
    company: str | None = Field(default=None, max_length=200)
    service: str | None = Field(default=None, max_length=120)
    details: str = Field(min_length=5, max_length=10000)
    source_page: str | None = Field(default=None, max_length=300)


class Company(BaseModel):
    name: str = Field(min_length=2, max_length=200)
    registration_number: str | None = Field(default=None, max_length=100)
    tax_number: str | None = Field(default=None, max_length=100)
    email: EmailStr | None = None
    phone: str | None = Field(default=None, max_length=40)
    address: str | None = Field(default=None, max_length=500)
    city: str | None = Field(default=None, max_length=120)
    country: str = Field(default="South Africa", max_length=100)
    company_type: str | None = Field(default=None, max_length=100)


class TransporterProfile(BaseModel):
    display_name: str = Field(min_length=2, max_length=200)
    operating_regions: str = "[]"
    service_types: str = "[]"
    cross_border: bool = False
    hazchem_certified: bool = False
    git_cover_amount: float | None = Field(default=None, ge=0)


class Vehicle(BaseModel):
    registration_number: str = Field(min_length=2, max_length=100)
    vehicle_type: str = Field(min_length=2, max_length=100)
    make: str | None = Field(default=None, max_length=100)
    model: str | None = Field(default=None, max_length=100)
    year: int | None = Field(default=None, ge=1900, le=2200)
    load_capacity_kg: float | None = Field(default=None, gt=0)
    notes: str | None = Field(default=None, max_length=2000)


class Load(BaseModel):
    title: str = Field(min_length=2, max_length=200)
    cargo_description: str = Field(min_length=2, max_length=5000)
    cargo_type: str | None = Field(default=None, max_length=100)
    weight_kg: float | None = Field(default=None, gt=0)
    origin_address: str = Field(min_length=2, max_length=500)
    origin_city: str | None = Field(default=None, max_length=120)
    origin_country: str | None = Field(default=None, max_length=100)
    destination_address: str = Field(min_length=2, max_length=500)
    destination_city: str | None = Field(default=None, max_length=120)
    destination_country: str | None = Field(default=None, max_length=100)
    loading_date: date | None = None
    delivery_date: date | None = None
    budget_amount: float | None = Field(default=None, ge=0)
    currency: str = Field(default="ZAR", min_length=3, max_length=3)
    status: str = Field(default="open", pattern="^(draft|open)$")


class Booking(BaseModel):
    vehicle_id: str | None = None
    agreed_amount: float | None = Field(default=None, ge=0)
    currency: str = Field(default="ZAR", min_length=3, max_length=3)
    notes: str | None = Field(default=None, max_length=3000)


class Quote(BaseModel):
    load_id: str | None = None
    transporter_id: str | None = None
    amount: float = Field(ge=0)
    currency: str = Field(default="ZAR", min_length=3, max_length=3)
    description: str | None = Field(default=None, max_length=5000)
    valid_until: date | None = None


def user_public(row: dict[str, Any]) -> dict[str, Any]:
    return {k: row.get(k) for k in ("id", "name", "email", "phone", "account_type", "status")}


def actor(request: Request, conn: psycopg.Connection = Depends(get_db)) -> dict[str, Any]:
    token = request.cookies.get(COOKIE_NAME, "")
    if not token and request.headers.get("authorization", "").lower().startswith("bearer "):
        token = request.headers["authorization"][7:].strip()
    if len(token) != 64:
        raise HTTPException(401, "Authentication required")
    with conn.cursor() as cur:
        cur.execute("""SELECT u.id,u.name,u.email,p.phone,COALESCE(p.account_type,'client') account_type,
                              COALESCE(p.status,'active') status
                       FROM sessions s JOIN users u ON u.id=s.user_id
                       LEFT JOIN account_profiles p ON p.user_id=u.id
                       WHERE s.token_hash=%s AND s.expires_at>NOW()""", (token_hash(token),))
        row = cur.fetchone()
    if not row or row["status"] != "active":
        raise HTTPException(401, "Session expired or account inactive")
    return row


def require_role(user: dict[str, Any], *roles: str) -> None:
    if user["account_type"] not in roles:
        raise HTTPException(403, "Account is not permitted to perform this action")


@app.get("/api/health")
def health(conn: psycopg.Connection = Depends(get_db)):
    required = {"users", "sessions", "password_reset_tokens", "enquiries", "account_profiles", "companies", "transporters", "vehicles", "loads", "bookings", "quotations", "invoices", "payments", "documents", "notifications", "messages"}
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE'")
            found = {r["table_name"] for r in cur.fetchall()}
            cur.execute("SELECT current_database() AS name")
            database = cur.fetchone()["name"]
        ready = required <= found and database == "postgres"
        return {"ok": ready, "service": "zuri-python-api", "database": "connected", "schema": "ready" if ready else "incomplete"}
    except psycopg.Error:
        logger.exception("database health check failed")
        raise HTTPException(503, "Database is unavailable") from None


@app.post("/api/auth/register", status_code=201)
def register(body: Register, response: Response, conn: psycopg.Connection = Depends(get_db)):
    email = str(body.email).strip().lower()
    user_id, raw_token = str(uuid.uuid4()), secrets.token_hex(32)
    try:
        with conn.transaction(), conn.cursor() as cur:
            cur.execute("INSERT INTO users(id,name,email,password_hash,password_salt) VALUES(%s,%s,%s,%s,'')", (user_id, body.name.strip(), email, hash_password(body.password)))
            cur.execute("INSERT INTO account_profiles(user_id,phone,account_type,status) VALUES(%s,%s,%s,'active')", (user_id, body.phone, body.account_type))
            if body.account_type == "transporter":
                cur.execute("INSERT INTO transporters(id,user_id,display_name) VALUES(%s,%s,%s)", (str(uuid.uuid4()), user_id, body.name.strip()))
            cur.execute("INSERT INTO sessions(token_hash,user_id,expires_at,created_at) VALUES(%s,%s,NOW()+(%s*INTERVAL '1 day'),NOW())", (token_hash(raw_token), user_id, SESSION_DAYS))
    except psycopg.errors.UniqueViolation:
        raise HTTPException(409, "An account with this email already exists") from None
    response.set_cookie(COOKIE_NAME, raw_token, max_age=SESSION_DAYS*86400, httponly=True, secure=COOKIE_SECURE, samesite="lax", path="/")
    return {"ok": True, "user": {"id": user_id, "name": body.name.strip(), "email": email, "phone": body.phone, "account_type": body.account_type, "status": "active"}}


@app.post("/api/auth/login")
def login(body: Login, response: Response, conn: psycopg.Connection = Depends(get_db)):
    with conn.cursor() as cur:
        cur.execute("""SELECT u.id,u.name,u.email,u.password_hash,u.password_salt,p.phone,
                             COALESCE(p.account_type,'client') account_type,COALESCE(p.status,'active') status
                      FROM users u LEFT JOIN account_profiles p ON p.user_id=u.id WHERE LOWER(u.email)=%s""", (str(body.email).lower(),))
        row = cur.fetchone()
    if not row or row["status"] != "active":
        raise HTTPException(401, "Email or password is incorrect")
    valid, legacy = verify_password(body.password, row.get("password_hash"), row.get("password_salt"))
    if not valid:
        raise HTTPException(401, "Email or password is incorrect")
    raw_token = secrets.token_hex(32)
    with conn.transaction(), conn.cursor() as cur:
        if legacy:
            cur.execute("UPDATE users SET password_hash=%s,password_salt='' WHERE id=%s", (hash_password(body.password), row["id"]))
        cur.execute("INSERT INTO sessions(token_hash,user_id,expires_at,created_at) VALUES(%s,%s,NOW()+(%s*INTERVAL '1 day'),NOW())", (token_hash(raw_token), row["id"], SESSION_DAYS))
    response.set_cookie(COOKIE_NAME, raw_token, max_age=SESSION_DAYS*86400, httponly=True, secure=COOKIE_SECURE, samesite="lax", path="/")
    return {"ok": True, "user": user_public(row)}


@app.post("/api/auth/logout")
def logout(request: Request, response: Response, conn: psycopg.Connection = Depends(get_db)):
    token = request.cookies.get(COOKIE_NAME, "")
    if len(token) == 64:
        with conn.cursor() as cur:
            cur.execute("DELETE FROM sessions WHERE token_hash=%s", (token_hash(token),))
        conn.commit()
    response.delete_cookie(COOKIE_NAME, path="/", httponly=True, secure=COOKIE_SECURE, samesite="lax")
    return {"ok": True}


@app.get("/api/auth/me")
def me(user: dict = Depends(actor)):
    return {"ok": True, "user": user_public(user)}


@app.post("/api/enquiries", status_code=201)
def create_enquiry(body: Enquiry, conn: psycopg.Connection = Depends(get_db)):
    # Schema contract is intentionally limited to the documented legacy fields.
    with conn.cursor() as cur:
        cur.execute("INSERT INTO enquiries(id,form_type,name,email,phone,company,service,details,payload_json,source_page,status,created_at) VALUES(%s,%s,%s,%s,%s,%s,%s,%s,'{}',%s,'new',NOW()) RETURNING id,form_type,name,email,phone,company,service,details,source_page,status,created_at", (str(uuid.uuid4()),body.form_type,body.name,str(body.email).lower(),body.phone,body.company,body.service,body.details,body.source_page))
        row = cur.fetchone()
    conn.commit()
    return {"ok": True, "enquiry": row}


@app.post("/api/companies", status_code=201)
def create_company(body: Company, user: dict = Depends(actor), conn: psycopg.Connection = Depends(get_db)):
    require_role(user, "client", "transporter")
    row_id = str(uuid.uuid4())
    with conn.cursor() as cur:
        cur.execute("""INSERT INTO companies(id,owner_user_id,name,registration_number,tax_number,email,phone,address,city,country,company_type)
                    VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *""", (row_id,user["id"],body.name,body.registration_number,body.tax_number,str(body.email).lower() if body.email else None,body.phone,body.address,body.city,body.country,body.company_type))
        row = cur.fetchone()
    conn.commit()
    return {"ok": True, "company": row}


@app.get("/api/companies")
def list_companies(user: dict = Depends(actor), conn: psycopg.Connection = Depends(get_db)):
    with conn.cursor() as cur:
        cur.execute("SELECT * FROM companies WHERE owner_user_id=%s ORDER BY created_at DESC", (user["id"],))
        rows = cur.fetchall()
    return {"ok": True, "companies": rows}


@app.get("/api/transporter/profile")
def transporter_profile(user: dict = Depends(actor), conn: psycopg.Connection = Depends(get_db)):
    require_role(user, "transporter")
    with conn.cursor() as cur:
        cur.execute("SELECT * FROM transporters WHERE user_id=%s", (user["id"],))
        profile = cur.fetchone()
        cur.execute("SELECT * FROM vehicles WHERE transporter_id=%s ORDER BY created_at DESC", (profile["id"],)) if profile else None
        vehicles = cur.fetchall() if profile else []
    return {"ok": True, "profile": profile, "vehicles": vehicles}


@app.put("/api/transporter/profile")
def update_transporter_profile(body: TransporterProfile, user: dict = Depends(actor), conn: psycopg.Connection = Depends(get_db)):
    require_role(user, "transporter")
    with conn.cursor() as cur:
        cur.execute("UPDATE transporters SET display_name=%s,operating_regions=%s,service_types=%s,cross_border=%s,hazchem_certified=%s,git_cover_amount=%s,updated_at=NOW() WHERE user_id=%s RETURNING *", (body.display_name,body.operating_regions,body.service_types,body.cross_border,body.hazchem_certified,body.git_cover_amount,user["id"]))
        row = cur.fetchone()
    conn.commit()
    if not row: raise HTTPException(404, "Transporter profile not found")
    return {"ok": True, "profile": row}


@app.post("/api/transporter/vehicles", status_code=201)
def add_vehicle(body: Vehicle, user: dict = Depends(actor), conn: psycopg.Connection = Depends(get_db)):
    require_role(user, "transporter")
    with conn.cursor() as cur:
        cur.execute("SELECT id FROM transporters WHERE user_id=%s", (user["id"],))
        transporter = cur.fetchone()
        if not transporter: raise HTTPException(404, "Transporter profile not found")
        cur.execute("INSERT INTO vehicles(id,transporter_id,registration_number,vehicle_type,make,model,year,load_capacity_kg,notes) VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *", (str(uuid.uuid4()),transporter["id"],body.registration_number.upper(),body.vehicle_type,body.make,body.model,body.year,body.load_capacity_kg,body.notes))
        row = cur.fetchone()
    conn.commit()
    return {"ok": True, "vehicle": row}


@app.post("/api/loads", status_code=201)
def create_load(body: Load, user: dict = Depends(actor), conn: psycopg.Connection = Depends(get_db)):
    require_role(user, "client")
    with conn.cursor() as cur:
        cur.execute("INSERT INTO loads(id,client_user_id,title,cargo_description,cargo_type,weight_kg,origin_address,origin_city,origin_country,destination_address,destination_city,destination_country,loading_date,delivery_date,budget_amount,currency,status) VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *", (str(uuid.uuid4()),user["id"],body.title,body.cargo_description,body.cargo_type,body.weight_kg,body.origin_address,body.origin_city,body.origin_country,body.destination_address,body.destination_city,body.destination_country,body.loading_date,body.delivery_date,body.budget_amount,body.currency.upper(),body.status))
        row = cur.fetchone()
    conn.commit()
    return {"ok": True, "load": row}


@app.get("/api/loads")
def list_loads(user: dict = Depends(actor), conn: psycopg.Connection = Depends(get_db)):
    with conn.cursor() as cur:
        if user["account_type"] == "client":
            cur.execute("SELECT * FROM loads WHERE client_user_id=%s ORDER BY created_at DESC LIMIT 100", (user["id"],))
        else:
            cur.execute("SELECT * FROM loads WHERE status='open' ORDER BY created_at DESC LIMIT 100")
        rows = cur.fetchall()
    return {"ok": True, "loads": rows}


@app.post("/api/loads/{load_id}/bookings", status_code=201)
def apply_booking(load_id: str, body: Booking, user: dict = Depends(actor), conn: psycopg.Connection = Depends(get_db)):
    require_role(user, "transporter")
    with conn.transaction(), conn.cursor() as cur:
        cur.execute("SELECT id FROM transporters WHERE user_id=%s", (user["id"],)); transporter = cur.fetchone()
        if not transporter: raise HTTPException(404, "Transporter profile not found")
        cur.execute("SELECT id FROM loads WHERE id=%s AND status='open'", (load_id,))
        if not cur.fetchone(): raise HTTPException(404, "Open load not found")
        cur.execute("INSERT INTO bookings(id,load_id,transporter_id,vehicle_id,agreed_amount,currency,notes) VALUES(%s,%s,%s,%s,%s,%s,%s) RETURNING *", (str(uuid.uuid4()),load_id,transporter["id"],body.vehicle_id,body.agreed_amount,body.currency.upper(),body.notes))
        row = cur.fetchone()
    return {"ok": True, "booking": row}


@app.post("/api/loads/{load_id}/quotations", status_code=201)
def create_quote(load_id: str, body: Quote, user: dict = Depends(actor), conn: psycopg.Connection = Depends(get_db)):
    require_role(user, "transporter")
    with conn.transaction(), conn.cursor() as cur:
        cur.execute("SELECT id FROM transporters WHERE user_id=%s", (user["id"],)); transporter = cur.fetchone()
        cur.execute("SELECT client_user_id FROM loads WHERE id=%s AND status='open'", (load_id,)); load = cur.fetchone()
        if not transporter or not load: raise HTTPException(404, "Load or transporter profile not found")
        row_id = str(uuid.uuid4())
        cur.execute("INSERT INTO quotations(id,load_id,client_user_id,transporter_id,quote_number,amount,currency,description,valid_until,status) VALUES(%s,%s,%s,%s,%s,%s,%s,%s,%s,'sent') RETURNING *", (row_id,load_id,load["client_user_id"],transporter["id"],"ZQ-"+row_id[:8].upper(),body.amount,body.currency.upper(),body.description,body.valid_until))
        row = cur.fetchone()
    return {"ok": True, "quotation": row}


@app.get("/api/dashboard")
def dashboard(user: dict = Depends(actor), conn: psycopg.Connection = Depends(get_db)):
    with conn.cursor() as cur:
        cur.execute("SELECT COUNT(*) n FROM loads WHERE client_user_id=%s", (user["id"],)) if user["account_type"] == "client" else cur.execute("SELECT COUNT(*) n FROM bookings b JOIN transporters t ON t.id=b.transporter_id WHERE t.user_id=%s", (user["id"],))
        activity = cur.fetchone()["n"]
        cur.execute("SELECT COUNT(*) n FROM notifications WHERE user_id=%s AND read_at IS NULL", (user["id"],)); unread = cur.fetchone()["n"]
    return {"ok": True, "account_type": user["account_type"], "activity_count": activity, "unread_notifications": unread}


@app.exception_handler(psycopg.Error)
async def database_error_handler(_: Request, exc: psycopg.Error):
    logger.error("database request failed", extra={"sqlstate": exc.sqlstate})
    return Response(content='{"detail":"Database operation could not be completed"}', status_code=503, media_type="application/json")
