import json
from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings
from .models import Enquiry

User = get_user_model()

@override_settings(EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend", FRONTEND_ORIGINS=["https://zurilogisticsgroup.co.za"])
class ZuriApiTests(TestCase):
    def post_json(self, path, payload):
        return self.client.post(path, data=json.dumps(payload), content_type="application/json", HTTP_ORIGIN="https://zurilogisticsgroup.co.za")

    def test_customer_registration_creates_session(self):
        result = self.post_json("/api/auth/register", {"name": "Test Customer", "email": "customer@example.com", "password": "Long-Unique-Password-2026!"})
        self.assertEqual(result.status_code, 201)
        self.assertTrue(result.json()["user"]["is_admin"] is False)
        me = self.client.get("/api/auth/me")
        self.assertEqual(me.status_code, 200)
        self.assertEqual(me.json()["user"]["email"], "customer@example.com")

    def test_duplicate_registration_is_rejected(self):
        self.post_json("/api/auth/register", {"name": "Test Customer", "email": "customer@example.com", "password": "Long-Unique-Password-2026!"})
        result = self.post_json("/api/auth/register", {"name": "Another Customer", "email": "CUSTOMER@example.com", "password": "Another-Unique-Password-2026!"})
        self.assertEqual(result.status_code, 409)

    def test_contact_enquiry_is_saved(self):
        result = self.post_json("/api/enquiries", {"form_type": "contact", "name": "Test Customer", "email": "customer@example.com", "details": "Test enquiry"})
        self.assertEqual(result.status_code, 201)
        self.assertEqual(Enquiry.objects.count(), 1)

    def test_admin_dashboard_requires_staff_session(self):
        result = self.client.get("/api/admin/enquiries")
        self.assertEqual(result.status_code, 401)
        admin = User.objects.create_superuser(username="admin@example.com", email="admin@example.com", password="Long-Unique-Password-2026!")
        self.client.force_login(admin)
        result = self.client.get("/api/admin/enquiries")
        self.assertEqual(result.status_code, 200)
