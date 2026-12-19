import hashlib
import json
import os
import secrets
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

import psycopg
from psycopg.conninfo import conninfo_to_dict
from flask import Flask, g, jsonify, make_response, request, send_from_directory
from werkzeug.middleware.proxy_fix import ProxyFix
from psycopg.rows import dict_row
from werkzeug.security import check_password_hash, generate_password_hash

ROOT = Path(__file__).resolve().parent
app = Flask(__name__)
app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1, x_host=1)
app.config["MAX_CONTENT_LENGTH"] = 2 * 1024 * 1024
app.config["JSON_SORT_KEYS"] = False
COOKIE = "zuri_session"
SESSION_DAYS = 7
PAGE_FILES = {
    "index.html", "about.html", "account.html", "admin-setup.html", "admin.html",
    "ceased.html", "complains.html", "contact.html", "dashboard.html", "fleet.html",
    "mineral-prices.html", "mining.html", "news.html", "price.html", "quote.html",
    "repairs.html", "reset-password.html", "sadc-logistics.html", "service.html",
    "sourcing.html", "team.html", "trans.html", "under.html", "spredsheet.pdf"
}


def database_connection_kwargs():
    """Build safe psycopg connection options from DATABASE_URL or DB_* variables."""
    database_url = os.getenv("DATABASE_URL", "").strip()
    if database_url:
        options = conninfo_to_dict(database_url)
        # Preserve an explicit URL sslmode (for example verify-full); otherwise require TLS.
        options.setdefault("sslmode", os.getenv("DB_SSLMODE", "require"))
        options.setdefault("connect_timeout", "10")
        return options

    required = ("DB_HOST", "DB_USER", "DB_PASSWORD")
    missing = [name for name in required if not os.getenv(name)]
    if missing:
        raise RuntimeError("Missing PostgreSQL configuration: " + ", ".join(missing))

    return {
        "host": os.environ["DB_HOST"],
        "port": int(os.getenv("DB_PORT", "5432")),
        "dbname": os.getenv("DB_NAME", "postgres"),
        "user": os.environ["DB_USER"],
        "password": os.environ["DB_PASSWORD"],
        "sslmode": os.getenv("DB_SSLMODE", "require"),
        "connect_timeout": 10,
    }


def db():
    if "db" not in g:
        g.db = psycopg.connect(**database_connection_kwargs(), row_factory=dict_row)
    return g.db


@app.teardown_appcontext
def close_db(_error=None):
    conn = g.pop("db", None)
    if conn is not None:
        conn.close()


def fail(message, status=400):
    return jsonify(ok=False, error=message), status


def body():
    data = request.get_json(silent=True)
    return data if isinstance(data, dict) else {}


def digest(value):
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def same_origin():
    origin = request.headers.get("Origin")
    if not origin:
        return True
    return origin.rstrip("/") == request.host_url.rstrip("/")


def current_user():
    token = request.cookies.get(COOKIE)
    if not token:
        return None
    row = db().execute(
        """SELECT u.id, u.name, u.email, s.expires_at
           FROM sessions s JOIN users u ON u.id=s.user_id
           WHERE s.token_hash=%s AND s.expires_at > NOW()""",
        (digest(token),),
    ).fetchone()
    return row


def is_admin(user):
    admin_email = os.getenv("ADMIN_EMAIL", "").strip().lower()
    return bool(user and admin_email and user["email"].lower() == admin_email)


@app.after_request
def security_headers(response):
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["X-Frame-Options"] = "SAMEORIGIN"
    if request.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    return response


@app.get("/")
def home():
    return send_from_directory(ROOT, "index.html")


@app.get("/<path:filename>")
def website_files(filename):
    # Only known website pages and local static folders are exposed.
    if filename in PAGE_FILES:
        return send_from_directory(ROOT, filename)
    if filename.startswith(("css/", "img/", "js/", "lib/")) or filename in ("robots.txt", "sitemap.xml", "favicon.ico"):
        return send_from_directory(ROOT, filename)
    return fail("Not found", 404)


@app.get("/api/health")
def health():
    try:
        row = db().execute("SELECT current_database() AS database, NOW() AS checked_at").fetchone()
        expected = {"users", "sessions", "password_reset_tokens", "enquiries"}
        rows = db().execute(
            "SELECT table_name FROM information_schema.tables WHERE table_schema='public'"
        ).fetchall()
        found = {r["table_name"] for r in rows}
        missing = sorted(expected - found)
        if missing:
            return jsonify(ok=False, database="connected", schema="incomplete", missing_tables=missing), 503
        required_columns = {
            "users": {"id", "name", "email", "password_hash", "updated_at"},
            "sessions": {"user_id", "token_hash", "expires_at"},
            "password_reset_tokens": {"user_id", "token_hash", "expires_at"},
            "enquiries": {"id", "name", "email", "phone", "subject", "message",
                          "enquiry_type", "status", "created_at", "updated_at"},
        }
        column_rows = db().execute(
            """SELECT table_name, column_name FROM information_schema.columns
               WHERE table_schema='public' AND table_name = ANY(%s)""",
            (list(expected),),
        ).fetchall()
        columns = {}
        for item in column_rows:
            columns.setdefault(item["table_name"], set()).add(item["column_name"])
        missing_columns = {
            table: sorted(required - columns.get(table, set()))
            for table, required in required_columns.items()
            if required - columns.get(table, set())
        }
        if missing_columns:
            return jsonify(ok=False, database="connected", schema="incomplete",
                           missing_columns=missing_columns), 503
        return jsonify(ok=True, database="connected", engine="postgresql", schema="ready",
                       database_name=row["database"], administrator_email_configured=bool(os.getenv("ADMIN_EMAIL")))
    except Exception:
        app.logger.exception("Health check failed")
        return jsonify(ok=False, database="unavailable"), 503


@app.post("/api/auth/register")
def register():
    if not same_origin():
        return fail("Invalid request origin", 403)
    data = body()
    name = str(data.get("name", "")).strip()[:120]
    email = str(data.get("email", "")).strip().lower()[:254]
    password = data.get("password", "")
    if not name or "@" not in email or not isinstance(password, str) or len(password) < 12 or len(password) > 200:
        return fail("Enter your name, a valid email and a password of at least 12 characters.")
    conn = db()
    try:
        with conn.transaction():
            user = conn.execute(
                """INSERT INTO users(name,email,password_hash)
                   VALUES(%s,%s,%s) RETURNING id,name,email""",
                (name, email, generate_password_hash(password)),
            ).fetchone()
            token = secrets.token_urlsafe(48)
            conn.execute(
                "INSERT INTO sessions(user_id,token_hash,expires_at) VALUES(%s,%s,NOW() + INTERVAL '7 days')",
                (user["id"], digest(token)),
            )
    except psycopg.errors.UniqueViolation:
        return fail("An account with this email already exists.", 409)
    response = make_response(jsonify(ok=True, user={"id": user["id"], "name": user["name"], "email": user["email"]}))
    response.set_cookie(COOKIE, token, max_age=SESSION_DAYS*86400, httponly=True, secure=True, samesite="Lax", path="/")
    return response


@app.post("/api/auth/login")
def login():
    if not same_origin():
        return fail("Invalid request origin", 403)
    data = body()
    email = str(data.get("email", "")).strip().lower()
    password = data.get("password", "")
    if not email or not isinstance(password, str):
        return fail("Email and password are required.")
    user = db().execute("SELECT id,name,email,password_hash FROM users WHERE LOWER(email)=%s", (email,)).fetchone()
    if not user or not check_password_hash(user["password_hash"], password):
        return fail("Email or password is incorrect.", 401)
    token = secrets.token_urlsafe(48)
    db().execute(
        "INSERT INTO sessions(user_id,token_hash,expires_at) VALUES(%s,%s,NOW() + INTERVAL '7 days')",
        (user["id"], digest(token)),
    )
    response = make_response(jsonify(ok=True, user={"id": user["id"], "name": user["name"], "email": user["email"]}))
    response.set_cookie(COOKIE, token, max_age=SESSION_DAYS*86400, httponly=True, secure=True, samesite="Lax", path="/")
    return response


@app.get("/api/auth/me")
def me():
    user = current_user()
    if not user:
        return fail("Not signed in", 401)
    return jsonify(ok=True, user={"id": user["id"], "name": user["name"], "email": user["email"], "is_admin": is_admin(user)})


@app.post("/api/auth/logout")
def logout():
    if not same_origin():
        return fail("Invalid request origin", 403)
    token = request.cookies.get(COOKIE)
    if token:
        db().execute("DELETE FROM sessions WHERE token_hash=%s", (digest(token),))
    response = make_response(jsonify(ok=True))
    response.delete_cookie(COOKIE, path="/", secure=True, httponly=True, samesite="Lax")
    return response


@app.post("/api/enquiries")
def create_enquiry():
    if not same_origin():
        return fail("Invalid request origin", 403)
    data = body()
    name = str(data.get("name", "")).strip()[:160]
    email = str(data.get("email", "")).strip().lower()[:254]
    phone = str(data.get("phone", "")).strip()[:60]
    subject = str(data.get("service", data.get("subject", "General enquiry"))).strip()[:200]
    message = str(data.get("details", data.get("message", ""))).strip()[:12000]
    extras = {k: v for k, v in data.items() if k not in {
        "name", "email", "phone", "company", "service", "subject", "details",
        "message", "form_type", "enquiry_type", "source_page"
    }}
    company = str(data.get("company", "")).strip()[:200]
    if company:
        message = (f"Company: {company}\n" + message).strip()
    if extras:
        message = (message + "\n\nAdditional enquiry information:\n" +
                   json.dumps(extras, ensure_ascii=False, default=str))[:16000]
    kind = str(data.get("form_type", data.get("enquiry_type", "contact"))).lower()
    if not name or "@" not in email or not message:
        return fail("Name, valid email and enquiry details are required.")
    if kind not in ("contact", "sourcing"):
        kind = "contact"
    db().execute(
        """INSERT INTO enquiries(name,email,phone,subject,message,enquiry_type,status)
           VALUES(%s,%s,%s,%s,%s,%s,'new')""",
        (name, email, phone or None, subject or None, message, kind),
    )
    return jsonify(ok=True, message="Your enquiry has been received."), 201


@app.get("/api/admin/enquiries")
def admin_enquiries():
    user = current_user()
    if not is_admin(user):
        return fail("Administrator access required", 403)
    rows = db().execute(
        """SELECT id,name,email,phone,NULL::text AS company,subject AS service,message AS details,
                  enquiry_type AS form_type,status,created_at
           FROM enquiries ORDER BY created_at DESC LIMIT 500"""
    ).fetchall()
    return jsonify(ok=True, enquiries=[dict(r) for r in rows])


@app.patch("/api/admin/enquiries")
def update_enquiry():
    if not same_origin():
        return fail("Invalid request origin", 403)
    user = current_user()
    if not is_admin(user):
        return fail("Administrator access required", 403)
    data = body()
    try:
        enquiry_id = int(data.get("id"))
    except (TypeError, ValueError):
        return fail("A valid enquiry ID is required.")
    status = str(data.get("status", "")).lower()
    if status not in ("new", "in_progress", "completed", "archived"):
        return fail("Invalid enquiry status.")
    cur = db().execute("UPDATE enquiries SET status=%s, updated_at=NOW() WHERE id=%s", (status, enquiry_id))
    if cur.rowcount == 0:
        return fail("Enquiry not found.", 404)
    return jsonify(ok=True)


@app.post("/api/auth/forgot")
def forgot_password():
    if not same_origin():
        return fail("Invalid request origin", 403)
    email = str(body().get("email", "")).strip().lower()
    user = db().execute("SELECT id,email FROM users WHERE LOWER(email)=%s", (email,)).fetchone() if email else None
    # Always return the same public response to avoid disclosing registered addresses.
    if user:
        token = secrets.token_hex(32)
        db().execute(
            "INSERT INTO password_reset_tokens(user_id,token_hash,expires_at) VALUES(%s,%s,NOW() + INTERVAL '30 minutes')",
            (user["id"], digest(token)),
        )
        api_key = os.getenv("RESEND_API_KEY")
        app_url = os.getenv("APP_URL", "https://zurilogisticsgroup.co.za").rstrip("/")
        if api_key:
            payload = json.dumps({
                "from": os.getenv("RESET_FROM_EMAIL", "Zuri Logistics <onboarding@resend.dev>"),
                "to": [user["email"]],
                "subject": "Reset your Zuri account password",
                "html": f'<p>Use this link within 30 minutes to reset your password:</p><p><a href="{app_url}/reset-password.html?token={token}">Reset password</a></p>'
            }).encode()
            req = urllib.request.Request("https://api.resend.com/emails", data=payload,
                headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"})
            try:
                urllib.request.urlopen(req, timeout=10).read()
            except Exception:
                app.logger.exception("Password reset email delivery failed")
    return jsonify(ok=True, message="If that email is registered, a password reset link will be sent.")


@app.post("/api/auth/reset")
def reset_password():
    if not same_origin():
        return fail("Invalid request origin", 403)
    data = body()
    token = str(data.get("token", ""))
    password = data.get("password", "")
    if not token or not isinstance(password, str) or len(password) < 12 or len(password) > 200:
        return fail("A valid reset token and a password of at least 12 characters are required.")
    conn = db()
    with conn.transaction():
        row = conn.execute(
            """SELECT id,user_id FROM password_reset_tokens
               WHERE token_hash=%s AND expires_at>NOW() ORDER BY created_at DESC LIMIT 1""",
            (digest(token),),
        ).fetchone()
        if not row:
            return fail("This reset link is invalid or expired.", 400)
        conn.execute("UPDATE users SET password_hash=%s, updated_at=NOW() WHERE id=%s",
                     (generate_password_hash(password), row["user_id"]))
        conn.execute("DELETE FROM sessions WHERE user_id=%s", (row["user_id"],))
        conn.execute("DELETE FROM password_reset_tokens WHERE user_id=%s", (row["user_id"],))
    return jsonify(ok=True, message="Password updated. Please sign in again.")


@app.post("/api/admin/setup")
def admin_setup():
    if not same_origin():
        return fail("Invalid request origin", 403)
    data = body()
    supplied = str(data.get("setup_token", ""))
    expected = os.getenv("ADMIN_SETUP_TOKEN", "")
    admin_email = os.getenv("ADMIN_EMAIL", "").strip().lower()
    name = str(data.get("name", "")).strip()[:120]
    password = data.get("password", "")
    if not expected or not secrets.compare_digest(supplied, expected):
        return fail("The administrator setup key is invalid.", 403)
    if not admin_email or not name or not isinstance(password, str) or len(password) < 12 or len(password) > 200:
        return fail("Administrator setup is not configured correctly.", 400)
    conn = db()
    if conn.execute("SELECT 1 FROM users WHERE LOWER(email)=%s", (admin_email,)).fetchone():
        return fail("An account already exists for the configured administrator email.", 409)
    with conn.transaction():
        user = conn.execute(
            "INSERT INTO users(name,email,password_hash) VALUES(%s,%s,%s) RETURNING id,name,email",
            (name, admin_email, generate_password_hash(password)),
        ).fetchone()
        token = secrets.token_urlsafe(48)
        conn.execute(
            "INSERT INTO sessions(user_id,token_hash,expires_at) VALUES(%s,%s,NOW() + INTERVAL '7 days')",
            (user["id"], digest(token)),
        )
    response = make_response(jsonify(ok=True, user={"id": user["id"], "name": user["name"], "email": user["email"], "is_admin": True}))
    response.set_cookie(COOKIE, token, max_age=SESSION_DAYS*86400, httponly=True, secure=True, samesite="Lax", path="/")
    return response


@app.get("/api/admin/setup-status")
def admin_setup_status():
    return jsonify(ok=True, administrator_email_configured=bool(os.getenv("ADMIN_EMAIL")),
                   setup_token_configured=bool(os.getenv("ADMIN_SETUP_TOKEN")))


@app.errorhandler(500)
def server_error(_error):
    app.logger.exception("Unhandled application error")
    return jsonify(ok=False, error="A server error occurred."), 500


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.getenv("PORT", "8000")))
