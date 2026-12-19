from django.conf import settings
from django.db import models

class Enquiry(models.Model):
    FORM_TYPES = [("contact", "Contact"), ("sourcing", "Sourcing")]
    STATUSES = [("new", "New"), ("in_progress", "In progress"), ("completed", "Completed"), ("archived", "Archived")]
    id = models.CharField(primary_key=True, max_length=36)
    form_type = models.CharField(max_length=20, choices=FORM_TYPES)
    name = models.CharField(max_length=160)
    email = models.EmailField(max_length=254)
    phone = models.CharField(max_length=60, blank=True)
    company = models.CharField(max_length=180, blank=True)
    service = models.CharField(max_length=180, blank=True)
    details = models.TextField(blank=True)
    payload_json = models.JSONField(default=dict, blank=True)
    source_page = models.CharField(max_length=180, blank=True)
    status = models.CharField(max_length=20, choices=STATUSES, default="new")
    created_at = models.DateTimeField(auto_now_add=True)
    class Meta:
        ordering = ["-created_at"]

class PasswordResetToken(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="zuri_reset_tokens")
    token_hash = models.CharField(max_length=64, unique=True)
    expires_at = models.DateTimeField()
    created_at = models.DateTimeField(auto_now_add=True)
    used_at = models.DateTimeField(null=True, blank=True)
