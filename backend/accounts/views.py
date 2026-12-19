import hashlib
import json
import secrets
import uuid
from datetime import timedelta
from django.conf import settings
from django.contrib.auth import authenticate, get_user_model, login, logout, update_session_auth_hash
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.core.mail import send_mail
from django.db import connection, IntegrityError
from django.http import JsonResponse
from django.utils import timezone
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_GET, require_POST, require_http_methods
from .models import Enquiry, PasswordResetToken

User = get_user_model()

def response(data, status=200):
    result = JsonResponse(data, status=status)
    result["Cache-Control"] = "no-store"
    result["X-Content-Type-Options"] = "nosniff"
    return result

def read_json(request):
    if int(request.META.get("CONTENT_LENGTH") or 0) > 12000:
        raise ValueError("Request is too large.")
    try:
        data = json.loads(request.body or b"{}")
    except (json.JSONDecodeError, UnicodeDecodeError):
        raise ValueError("Invalid JSON request.")
    if not isinstance(data, dict):
        raise ValueError("Invalid JSON request.")
    return data

def origin_ok(request):
    origin = request.headers.get("Origin")
    if not origin:
        return True
    return origin.rstrip("/") in settings.FRONTEND_ORIGINS

def user_json(user):
    return {"id": str(user.pk), "name": user.get_full_name() or user.email, "email": user.email, "is_admin": bool(user.is_staff or user.is_superuser)}

@require_GET
def health(request):
    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1")
            cursor.fetchone()
        return response({"ok": True, "service": "zuri-django", "database": "connected", "engine": connection.vendor})
    except Exception:
        return response({"ok": False, "service": "zuri-django", "database": "error"}, 503)

@csrf_exempt
@require_POST
def register(request):
    if not origin_ok(request): return response({"ok": False, "error": "Invalid request origin."}, 403)
    try: data = read_json(request)
    except ValueError as exc: return response({"ok": False, "error": str(exc)}, 400)
    name = str(data.get("name", "")).strip()[:120]
    email = str(data.get("email", "")).strip().lower()[:254]
    password = data.get("password", "")
    if len(name) < 2 or "@" not in email or not isinstance(password, str) or len(password) < 12 or len(password) > 200:
        return response({"ok": False, "error": "Enter your name, a valid email and a password of at least 12 characters."}, 400)
    if settings.ADMIN_EMAIL and email == settings.ADMIN_EMAIL:
        return response({"ok": False, "error": "This email is reserved for administrator setup."}, 403)
    try:
        validate_password(password)
        user = User.objects.create_user(username=email, email=email, password=password, first_name=name)
    except ValidationError as exc:
        return response({"ok": False, "error": " ".join(exc.messages)}, 400)
    except IntegrityError:
        return response({"ok": False, "error": "An account with this email already exists. Please sign in."}, 409)
    login(request, user)
    return response({"ok": True, "user": user_json(user)}, 201)

@csrf_exempt
@require_POST
def login_view(request):
    if not origin_ok(request): return response({"ok": False, "error": "Invalid request origin."}, 403)
    try: data = read_json(request)
    except ValueError as exc: return response({"ok": False, "error": str(exc)}, 400)
    email = str(data.get("email", "")).strip().lower()[:254]
    password = data.get("password", "")
    if not email or not isinstance(password, str):
        return response({"ok": False, "error": "Email and password are required."}, 400)
    user = authenticate(request, username=email, password=password)
    if not user:
        return response({"ok": False, "error": "Email or password is incorrect."}, 401)
    login(request, user)
    return response({"ok": True, "user": user_json(user)})

@require_GET
def me(request):
    if not request.user.is_authenticated:
        return response({"ok": False, "user": None}, 401)
    return response({"ok": True, "user": user_json(request.user)})

@csrf_exempt
@require_POST
def logout_view(request):
    if not origin_ok(request): return response({"ok": False, "error": "Invalid request origin."}, 403)
    logout(request)
    return response({"ok": True})

@csrf_exempt
@require_POST
def forgot_password(request):
    if not origin_ok(request): return response({"ok": False, "error": "Invalid request origin."}, 403)
    try: data = read_json(request)
    except ValueError as exc: return response({"ok": False, "error": str(exc)}, 400)
    email = str(data.get("email", "")).strip().lower()[:254]
    generic = {"ok": True, "message": "If an account exists for that email, a password reset link will be sent shortly."}
    if "@" not in email: return response(generic)
    user = User.objects.filter(email__iexact=email, is_active=True).first()
    if not user: return response(generic)
    recent = PasswordResetToken.objects.filter(user=user, created_at__gte=timezone.now()-timedelta(minutes=1)).exists()
    if recent: return response(generic)
    raw_token = secrets.token_urlsafe(48)
    token_hash = hashlib.sha256(raw_token.encode()).hexdigest()
    PasswordResetToken.objects.filter(user=user, used_at__isnull=True).update(used_at=timezone.now())
    PasswordResetToken.objects.create(user=user, token_hash=token_hash, expires_at=timezone.now()+timedelta(minutes=30))
    frontend = settings.FRONTEND_ORIGINS[0] if settings.FRONTEND_ORIGINS else "https://zurilogisticsgroup.co.za"
    reset_url = frontend + "/reset-password.html?token=" + raw_token
    try:
        send_mail("Reset your Zuri account password", f"Hello {user.first_name or 'there'},\n\nReset your Zuri password using this one-time link within 30 minutes:\n{reset_url}\n\nIf you did not request this, ignore this email.\n\nZuri Logistics Group", settings.DEFAULT_FROM_EMAIL, [user.email], fail_silently=False)
    except Exception:
        PasswordResetToken.objects.filter(token_hash=token_hash).update(used_at=timezone.now())
        return response({"ok": False, "error": "We could not send the reset email. Please try again later."}, 502)
    return response(generic)

@csrf_exempt
@require_POST
def reset_password(request):
    if not origin_ok(request): return response({"ok": False, "error": "Invalid request origin."}, 403)
    try: data = read_json(request)
    except ValueError as exc: return response({"ok": False, "error": str(exc)}, 400)
    token = str(data.get("token", "")).strip()
    password = data.get("password", "")
    if not isinstance(password, str) or len(password) < 12 or len(password) > 200:
        return response({"ok": False, "error": "Choose a password between 12 and 200 characters."}, 400)
    token_hash = hashlib.sha256(token.encode()).hexdigest()
    record = PasswordResetToken.objects.filter(token_hash=token_hash, used_at__isnull=True, expires_at__gt=timezone.now()).select_related("user").first()
    if not record: return response({"ok": False, "error": "This reset link is invalid or has expired. Request a new one."}, 400)
    try: validate_password(password, record.user)
    except ValidationError as exc: return response({"ok": False, "error": " ".join(exc.messages)}, 400)
    record.used_at = timezone.now()
    record.save(update_fields=["used_at"])
    record.user.set_password(password)
    record.user.save(update_fields=["password"])
    return response({"ok": True, "message": "Your password has been reset. Please sign in again."})

@csrf_exempt
@require_POST
def admin_setup(request):
    if not origin_ok(request): return response({"ok": False, "error": "Invalid request origin."}, 403)
    if not settings.ADMIN_EMAIL or not settings.ADMIN_SETUP_TOKEN:
        return response({"ok": False, "error": "Administrator setup is not configured."}, 503)
    try: data = read_json(request)
    except ValueError as exc: return response({"ok": False, "error": str(exc)}, 400)
    supplied = str(data.get("setup_token", ""))
    if not secrets.compare_digest(supplied, settings.ADMIN_SETUP_TOKEN):
        return response({"ok": False, "error": "Invalid setup key."}, 403)
    if User.objects.filter(email__iexact=settings.ADMIN_EMAIL).exists():
        return response({"ok": False, "error": "Administrator account already exists. Sign in instead."}, 409)
    name = str(data.get("name", "")).strip()[:120]
    password = data.get("password", "")
    if len(name) < 2 or not isinstance(password, str) or len(password) < 12 or len(password) > 200:
        return response({"ok": False, "error": "Enter your name and a password of at least 12 characters."}, 400)
    try: validate_password(password)
    except ValidationError as exc: return response({"ok": False, "error": " ".join(exc.messages)}, 400)
    user = User.objects.create_superuser(username=settings.ADMIN_EMAIL, email=settings.ADMIN_EMAIL, password=password, first_name=name)
    login(request, user)
    return response({"ok": True, "user": user_json(user)}, 201)

@csrf_exempt
@require_POST
def create_enquiry(request):
    if not origin_ok(request): return response({"ok": False, "error": "Invalid request origin."}, 403)
    try: data = read_json(request)
    except ValueError as exc: return response({"ok": False, "error": str(exc)}, 400)
    if str(data.get("website", "")).strip(): return response({"ok": True, "message": "Enquiry received."}, 201)
    form_type = str(data.get("form_type", "")).strip()
    name = str(data.get("name", "")).strip()[:160]
    email = str(data.get("email", "")).strip().lower()[:254]
    if form_type not in ("contact", "sourcing") or not name or "@" not in email:
        return response({"ok": False, "error": "Please provide your enquiry type, name and a valid email address."}, 400)
    payload = {}
    for key in ("role", "mineral", "quantity", "origin", "destination", "grade", "subject", "location"):
        value = str(data.get(key, "")).strip()[:500]
        if value: payload[key] = value
    enquiry = Enquiry.objects.create(
        id=str(uuid.uuid4()), form_type=form_type, name=name, email=email,
        phone=str(data.get("phone", "")).strip()[:60],
        company=str(data.get("company", "")).strip()[:180],
        service=str(data.get("service", data.get("mineral", ""))).strip()[:180],
        details=str(data.get("details", data.get("message", ""))).strip()[:5000],
        payload_json=payload, source_page=str(data.get("source_page", "")).strip()[:180],
    )
    return response({"ok": True, "message": "Your enquiry has been saved securely.", "id": enquiry.id}, 201)

@csrf_exempt
@require_http_methods(["GET", "PATCH"])
def admin_enquiries(request):
    if not request.user.is_authenticated or not (request.user.is_staff or request.user.is_superuser):
        return response({"ok": False, "error": "Administrator sign-in required."}, 401)
    if request.method == "GET":
        items = Enquiry.objects.all()[:250]
        return response({"ok": True, "enquiries": [{
            "id": x.id, "form_type": x.form_type, "name": x.name, "email": x.email,
            "phone": x.phone, "company": x.company, "service": x.service, "details": x.details,
            "source_page": x.source_page, "status": x.status,
            "created_at": x.created_at.isoformat() if x.created_at else "",
        } for x in items]})
    if not origin_ok(request): return response({"ok": False, "error": "Invalid request origin."}, 403)
    try: data = read_json(request)
    except ValueError as exc: return response({"ok": False, "error": str(exc)}, 400)
    status = str(data.get("status", ""))
    if status not in ("new", "in_progress", "completed", "archived"):
        return response({"ok": False, "error": "Invalid enquiry update."}, 400)
    try: item = Enquiry.objects.get(pk=str(data.get("id", ""))[:80])
    except Enquiry.DoesNotExist: return response({"ok": False, "error": "Enquiry not found."}, 404)
    item.status = status
    item.save(update_fields=["status"])
    return response({"ok": True})
