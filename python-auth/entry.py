import hashlib
import json
import secrets
import urllib.parse

from workers import Response, WorkerEntrypoint


COOKIE_NAME = "zuri_session"
SESSION_SECONDS = 604800
PBKDF2_ITERATIONS = 210000


def json_response(data, status=200, headers=None):
    response_headers = {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store, no-cache, must-revalidate",
        "pragma": "no-cache",
        "x-content-type-options": "nosniff",
    }
    if headers:
        response_headers.update(headers)
    return Response.json(data, status=status, headers=response_headers)


def sha256_hex(value):
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def password_hash(password, salt):
    return hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        salt.encode("utf-8"),
        PBKDF2_ITERATIONS,
        dklen=32,
    ).hex()


def cookie_token(request):
    cookie_header = request.headers.get("Cookie") or ""
    for part in cookie_header.split(";"):
        name, separator, value = part.strip().partition("=")
        if separator and name == COOKIE_NAME:
            return value
    return ""


def is_same_origin(request):
    origin = request.headers.get("Origin")
    if not origin:
        return True
    request_url = urllib.parse.urlsplit(request.url)
    origin_url = urllib.parse.urlsplit(origin)
    return (
        origin_url.scheme == request_url.scheme
        and origin_url.netloc.lower() == request_url.netloc.lower()
    )


def session_cookie(token):
    return (
        f"{COOKIE_NAME}={token}; HttpOnly; Secure; SameSite=Lax; "
        f"Path=/; Max-Age={SESSION_SECONDS}"
    )


class Default(WorkerEntrypoint):
    async def fetch(self, request):
        request_id = secrets.token_hex(12)
        path = urllib.parse.urlsplit(request.url).path.rstrip("/") or "/"
        method = request.method.upper()

        if path == "/health" and method == "GET":
            try:
                db = self.env.zuri
                result = await db.prepare("SELECT 1 AS ok").first()
                return json_response({
                    "ok": bool(result and result["ok"] == 1),
                    "service": "zuri-python-auth",
                    "database": "connected" if result else "unavailable",
                })
            except Exception as exc:
                print("Zuri Python auth health check failed", request_id, type(exc).__name__)
                return json_response({"ok": False, "error": "Database unavailable"}, 503)

        if path not in ("/api/auth/login", "/api/auth/me", "/api/auth/logout"):
            return json_response({"ok": False, "error": "Not found"}, 404)

        if not is_same_origin(request):
            return json_response({"ok": False, "error": "Invalid request origin"}, 403)

        if path == "/api/auth/login":
            if method != "POST":
                return json_response({"ok": False, "error": "Method not allowed"}, 405)
            return await self.login(request, request_id)

        if path == "/api/auth/me":
            if method != "GET":
                return json_response({"ok": False, "error": "Method not allowed"}, 405)
            return await self.me(request, request_id)

        if path == "/api/auth/logout":
            if method != "POST":
                return json_response({"ok": False, "error": "Method not allowed"}, 405)
            return await self.logout(request, request_id)

        return json_response({"ok": False, "error": "Not found"}, 404)

    async def login(self, request, request_id):
        try:
            body = await request.json()
        except Exception:
            return json_response({"ok": False, "error": "Invalid request"}, 400)

        if not isinstance(body, dict):
            return json_response({"ok": False, "error": "Invalid request"}, 400)

        email = body.get("email", "")
        password = body.get("password", "")
        if not isinstance(email, str) or not isinstance(password, str):
            return json_response({"ok": False, "error": "Email and password are required"}, 400)

        email = email.strip().lower()[:254]
        if not email or not password or len(password) > 1024:
            return json_response({"ok": False, "error": "Email and password are required"}, 400)

        try:
            user = await self.env.zuri.prepare(
                "SELECT id, name, email, password_hash, password_salt "
                "FROM users WHERE email = ? COLLATE NOCASE"
            ).bind(email).first()

            if not user:
                return json_response({"ok": False, "error": "Email or password is incorrect"}, 401)

            stored_hash = user["password_hash"] or ""
            salt = user["password_salt"] or ""
            calculated = password_hash(password, salt)
            if not salt or not stored_hash or not secrets.compare_digest(calculated, stored_hash):
                return json_response({"ok": False, "error": "Email or password is incorrect"}, 401)

            token = secrets.token_hex(32)
            token_hash = sha256_hex(token)
            await self.env.zuri.prepare(
                "INSERT INTO sessions (token_hash, user_id, expires_at) "
                "VALUES (?, ?, datetime('now', '+7 days'))"
            ).bind(token_hash, user["id"]).run()

            admin_email = (getattr(self.env, "ADMIN_EMAIL", "") or "").strip().lower()
            user_email = user["email"]
            return json_response({
                "ok": True,
                "user": {
                    "id": user["id"],
                    "name": user["name"],
                    "email": user_email,
                    "is_admin": bool(admin_email and user_email.lower() == admin_email),
                },
            }, headers={"set-cookie": session_cookie(token)})
        except Exception as exc:
            print("Zuri Python login failed", request_id, type(exc).__name__, str(exc)[:300])
            return json_response({
                "ok": False,
                "error": "Login service error. Please try again.",
                "reference": request_id,
            }, 500)

    async def me(self, request, request_id):
        token = cookie_token(request)
        if not token:
            return json_response({"ok": False, "user": None}, 401)

        try:
            token_hash = sha256_hex(token)
            user = await self.env.zuri.prepare(
                "SELECT u.id, u.name, u.email FROM sessions s "
                "JOIN users u ON u.id = s.user_id "
                "WHERE s.token_hash = ? AND s.expires_at > datetime('now')"
            ).bind(token_hash).first()

            if not user:
                return json_response({"ok": False, "user": None}, 401)

            admin_email = (getattr(self.env, "ADMIN_EMAIL", "") or "").strip().lower()
            user_email = user["email"]
            return json_response({
                "ok": True,
                "user": {
                    "id": user["id"],
                    "name": user["name"],
                    "email": user_email,
                    "is_admin": bool(admin_email and user_email.lower() == admin_email),
                },
            })
        except Exception as exc:
            print("Zuri Python session check failed", request_id, type(exc).__name__, str(exc)[:300])
            return json_response({"ok": False, "error": "Session check failed", "reference": request_id}, 500)

    async def logout(self, request, request_id):
        token = cookie_token(request)
        try:
            if token:
                await self.env.zuri.prepare(
                    "DELETE FROM sessions WHERE token_hash = ?"
                ).bind(sha256_hex(token)).run()
            return json_response(
                {"ok": True},
                headers={"set-cookie": f"{COOKIE_NAME}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0"},
            )
        except Exception as exc:
            print("Zuri Python logout failed", request_id, type(exc).__name__, str(exc)[:300])
            return json_response({"ok": False, "error": "Logout failed", "reference": request_id}, 500)
