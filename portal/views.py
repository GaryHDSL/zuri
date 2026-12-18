import hashlib
import hmac
import json
import mimetypes
import os
import secrets
import uuid
from datetime import timedelta
from pathlib import Path

from django.conf import settings
from django.db import connection, transaction, DatabaseError
from django.http import FileResponse, JsonResponse, HttpResponseNotAllowed
from django.utils import timezone
from django.views.decorators.csrf import csrf_exempt

BASE_DIR = Path(settings.BASE_DIR)
ADMIN_EMAIL = os.environ.get("ADMIN_EMAIL", "").strip().lower()
COOKIE = "zuri_session"
COOKIE_AGE = 7 * 24 * 60 * 60
REQUIRED_TABLES = {"users", "sessions", "password_reset_tokens", "enquiries"}


def payload(request):
    try:
        value = json.loads(request.body or b"{}")
        return value if isinstance(value, dict) else None
    except (ValueError, UnicodeDecodeError):
        return None


def response(data, status=200):
    result = JsonResponse(data, status=status)
    result["Cache-Control"] = "no-store"
    return result


def valid_origin(request):
    origin = request.headers.get("Origin")
    return not origin or origin.rstrip("/") == request.build_absolute_uri("/").rstrip("/")


def password_hash(password, salt):
    return hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), 210_000).hex()


def token_digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def set_session(response_obj, token):
    response_obj.set_cookie(
        COOKIE, token, max_age=COOKIE_AGE, httponly=True,
        secure=not settings.DEBUG, samesite="Lax", path="/"
    )
    return response_obj


def current_user(request):
    token = request.COOKIES.get(COOKIE, "")
    if not token:
        return None
    with connection.cursor() as cursor:
        cursor.execute(
            """SELECT u.id, u.name, u.email
               FROM sessions s JOIN users u ON u.id = s.user_id
               WHERE s.token_hash = %s AND s.expires_at > NOW()""",
            [token_digest(token)],
        )
        row = cursor.fetchone()
    if not row:
        return None
    return {"id": row[0], "name": row[1], "email": row[2],
            "is_admin": bool(ADMIN_EMAIL and row[2].lower() == ADMIN_EMAIL)}


def health(request):
    if request.method != "GET":
        return HttpResponseNotAllowed(["GET"])
    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT current_database(), 1")
            database_name, _ = cursor.fetchone()
            cursor.execute(
                "SELECT table_name FROM information_schema.tables "
                "WHERE table_schema = current_schema() AND table_type = 'BASE TABLE'"
            )
            found = {row[0] for row in cursor.fetchall()}
        missing = sorted(REQUIRED_TABLES - found)
        if missing:
            return response({"ok": False, "database": "connected", "engine": "postgresql",
                             "schema": "incomplete", "missing": missing}, 503)
        return response({"ok": True, "database": "connected", "engine": "postgresql",
                         "schema": "ready", "tables": sorted(REQUIRED_TABLES),
                         "administrator_email_configured": bool(ADMIN_EMAIL)})
    except DatabaseError:
        return response({"ok": False, "database": "error", "engine": "postgresql",
                         "error": "PostgreSQL connection or schema check failed."}, 503)


@csrf_exempt
def login(request):
    if request.method != "POST":
        return HttpResponseNotAllowed(["POST"])
    if not valid_origin(request):
        return response({"ok": False, "error": "Invalid request origin."}, 403)
    body = payload(request)
    if body is None:
        return response({"ok": False, "error": "Invalid request."}, 400)
    email = str(body.get("email", "")).strip().lower()[:254]
    password = body.get("password", "")
    if not email or not isinstance(password, str) or not password:
        return response({"ok": False, "error": "Email and password are required."}, 400)
    try:
        with connection.cursor() as cursor:
            cursor.execute(
                "SELECT id,name,email,password_hash,password_salt FROM users WHERE LOWER(email)=%s",
                [email],
            )
            user = cursor.fetchone()
            if not user or not user[3] or not user[4] or not hmac.compare_digest(
                password_hash(password, user[4]), user[3]
            ):
                return response({"ok": False, "error": "Email or password is incorrect."}, 401)
            token = secrets.token_hex(32)
            cursor.execute(
                "INSERT INTO sessions (token_hash,user_id,expires_at) VALUES (%s,%s,%s)",
                [token_digest(token), user[0], timezone.now() + timedelta(days=7)],
            )
        result = response({"ok": True, "user": {"id": user[0], "name": user[1],
                         "email": user[2], "is_admin": bool(ADMIN_EMAIL and user[2].lower() == ADMIN_EMAIL)}})
        return set_session(result, token)
    except DatabaseError:
        return response({"ok": False, "error": "Login service error. Please try again."}, 503)


@csrf_exempt
def register(request):
    if request.method != "POST":
        return HttpResponseNotAllowed(["POST"])
    if not valid_origin(request):
        return response({"ok": False, "error": "Invalid request origin."}, 403)
    body = payload(request)
    if body is None:
        return response({"ok": False, "error": "Invalid request."}, 400)
    name = str(body.get("name", "")).strip()[:120]
    email = str(body.get("email", "")).strip().lower()[:254]
    password = body.get("password", "")
    if len(name) < 2 or "@" not in email or not isinstance(password, str) or not 12 <= len(password) <= 200:
        return response({"ok": False, "error": "Enter your name, a valid email and a password of at least 12 characters."}, 400)
    if ADMIN_EMAIL and email == ADMIN_EMAIL:
        return response({"ok": False, "error": "This email is reserved for administrator setup."}, 403)
    user_id, salt, token = str(uuid.uuid4()), secrets.token_hex(16), secrets.token_hex(32)
    try:
        with transaction.atomic():
            with connection.cursor() as cursor:
                cursor.execute(
                    "INSERT INTO users (id,name,email,password_hash,password_salt) VALUES (%s,%s,%s,%s,%s)",
                    [user_id, name, email, password_hash(password, salt), salt],
                )
                cursor.execute(
                    "INSERT INTO sessions (token_hash,user_id,expires_at) VALUES (%s,%s,%s)",
                    [token_digest(token), user_id, timezone.now() + timedelta(days=7)],
                )
        result = response({"ok": True, "user": {"id": user_id, "name": name, "email": email, "is_admin": False}}, 201)
        return set_session(result, token)
    except DatabaseError:
        return response({"ok": False, "error": "An account with this email may already exist, or registration failed."}, 409)


def me(request):
    if request.method != "GET":
        return HttpResponseNotAllowed(["GET"])
    user = current_user(request)
    return response({"ok": bool(user), "user": user}, 200 if user else 401)


@csrf_exempt
def logout(request):
    if request.method != "POST":
        return HttpResponseNotAllowed(["POST"])
    token = request.COOKIES.get(COOKIE, "")
    if token:
        with connection.cursor() as cursor:
            cursor.execute("DELETE FROM sessions WHERE token_hash=%s", [token_digest(token)])
    result = response({"ok": True})
    result.delete_cookie(COOKIE, path="/", samesite="Lax")
    return result


@csrf_exempt
def admin_setup(request):
    if request.method != "POST":
        return HttpResponseNotAllowed(["POST"])
    if not valid_origin(request):
        return response({"ok": False, "error": "Invalid request origin."}, 403)
    setup_secret = os.environ.get("ADMIN_SETUP_TOKEN", "")
    body = payload(request)
    if body is None:
        return response({"ok": False, "error": "Invalid request."}, 400)
    if not setup_secret or not hmac.compare_digest(str(body.get("setup_token", "")), setup_secret):
        return response({"ok": False, "error": "Invalid setup key."}, 403)
    name, password = str(body.get("name", "")).strip()[:120], body.get("password", "")
    if len(name) < 2 or not isinstance(password, str) or not 12 <= len(password) <= 200:
        return response({"ok": False, "error": "Enter your name and a password of at least 12 characters."}, 400)
    if not ADMIN_EMAIL:
        return response({"ok": False, "error": "Administrator email is not configured."}, 503)
    user_id, salt, token = str(uuid.uuid4()), secrets.token_hex(16), secrets.token_hex(32)
    try:
        with transaction.atomic():
            with connection.cursor() as cursor:
                cursor.execute("SELECT id FROM users WHERE LOWER(email)=%s", [ADMIN_EMAIL])
                if cursor.fetchone():
                    return response({"ok": False, "error": "Administrator account already exists. Sign in instead."}, 409)
                cursor.execute(
                    "INSERT INTO users (id,name,email,password_hash,password_salt) VALUES (%s,%s,%s,%s,%s)",
                    [user_id, name, ADMIN_EMAIL, password_hash(password, salt), salt],
                )
                cursor.execute(
                    "INSERT INTO sessions (token_hash,user_id,expires_at) VALUES (%s,%s,%s)",
                    [token_digest(token), user_id, timezone.now() + timedelta(days=7)],
                )
        result = response({"ok": True, "user": {"id": user_id, "name": name, "email": ADMIN_EMAIL, "is_admin": True}}, 201)
        return set_session(result, token)
    except DatabaseError:
        return response({"ok": False, "error": "Administrator account could not be created."}, 500)


@csrf_exempt
def enquiries(request):
    if request.method != "POST":
        return HttpResponseNotAllowed(["POST"])
    if not valid_origin(request):
        return response({"ok": False, "error": "Invalid request origin."}, 403)
    body = payload(request)
    if body is None:
        return response({"ok": False, "error": "Invalid request body."}, 400)
    if str(body.get("website", "")).strip():
        return response({"ok": True, "message": "Enquiry received."}, 201)
    form_type = str(body.get("form_type", "")).strip()
    name = str(body.get("name", "")).strip()[:160]
    email = str(body.get("email", "")).strip().lower()[:254]
    if form_type not in ("contact", "sourcing"):
        return response({"ok": False, "error": "Unsupported enquiry type."}, 400)
    if not name or "@" not in email:
        return response({"ok": False, "error": "Please provide your name and a valid email address."}, 400)
    fields = {k: str(body.get(k, "")).strip()[:500] for k in
              ("role", "mineral", "quantity", "origin", "destination", "grade", "subject", "location")}
    service = str(body.get("service") or body.get("mineral") or "").strip()[:180]
    details = str(body.get("details") or body.get("message") or "").strip()[:5000]
    try:
        with connection.cursor() as cursor:
            cursor.execute(
                """INSERT INTO enquiries
                (id,form_type,name,email,phone,company,service,details,payload_json,source_page)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
                [str(uuid.uuid4()), form_type, name, email,
                 str(body.get("phone", ""))[:60], str(body.get("company", ""))[:180],
                 service, details, json.dumps({k:v for k,v in fields.items() if v}),
                 str(body.get("source_page", ""))[:180]],
            )
        return response({"ok": True, "message": "Your enquiry has been saved securely."}, 201)
    except DatabaseError:
        return response({"ok": False, "error": "We could not save your enquiry. Please try again."}, 503)


@csrf_exempt
def admin_enquiries(request):
    user = current_user(request)
    if not user or not user["is_admin"]:
        return response({"ok": False, "error": "Administrator sign-in required."}, 401)
    if request.method == "GET":
        with connection.cursor() as cursor:
            cursor.execute(
                """SELECT id,form_type,name,email,phone,company,service,details,source_page,status,created_at
                   FROM enquiries ORDER BY created_at DESC LIMIT 250"""
            )
            columns = [c[0] for c in cursor.description]
            rows = [dict(zip(columns, row)) for row in cursor.fetchall()]
        for row in rows:
            if row.get("created_at"):
                row["created_at"] = row["created_at"].isoformat()
        return response({"ok": True, "enquiries": rows})
    if request.method == "PATCH":
        if not valid_origin(request):
            return response({"ok": False, "error": "Invalid request origin."}, 403)
        body = payload(request)
        if body is None:
            return response({"ok": False, "error": "Invalid request."}, 400)
        enquiry_id, status = str(body.get("id", ""))[:80], str(body.get("status", ""))
        if not enquiry_id or status not in ("new", "in_progress", "completed", "archived"):
            return response({"ok": False, "error": "Invalid enquiry update."}, 400)
        with connection.cursor() as cursor:
            cursor.execute("UPDATE enquiries SET status=%s WHERE id=%s", [status, enquiry_id])
            changed = cursor.rowcount
        return response({"ok": True} if changed else {"ok": False, "error": "Enquiry not found."}, 200 if changed else 404)
    return HttpResponseNotAllowed(["GET", "PATCH"])


def site_file(request, asset_path=""):
    if request.method not in ("GET", "HEAD"):
        return HttpResponseNotAllowed(["GET", "HEAD"])
    relative = asset_path or "index.html"
    candidate = (BASE_DIR / relative).resolve()
    try:
        candidate.relative_to(BASE_DIR.resolve())
    except ValueError:
        return response({"ok": False, "error": "Not found."}, 404)
    if not candidate.is_file() or candidate.name.startswith(".") or candidate.suffix.lower() in {
        ".py", ".sql", ".toml", ".yaml", ".yml", ".env", ".md", ".lock"
    }:
        return response({"ok": False, "error": "Not found."}, 404)
    content_type, _ = mimetypes.guess_type(str(candidate))
    result = FileResponse(open(candidate, "rb"), content_type=content_type or "application/octet-stream")
    result["X-Content-Type-Options"] = "nosniff"
    return result
