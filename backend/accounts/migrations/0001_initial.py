import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models

class Migration(migrations.Migration):
    initial = True
    dependencies = [migrations.swappable_dependency(settings.AUTH_USER_MODEL)]
    operations = [
        migrations.CreateModel(name="Enquiry", fields=[
            ("id", models.CharField(max_length=36, primary_key=True, serialize=False)),
            ("form_type", models.CharField(choices=[("contact", "Contact"), ("sourcing", "Sourcing")], max_length=20)),
            ("name", models.CharField(max_length=160)), ("email", models.EmailField(max_length=254)),
            ("phone", models.CharField(blank=True, max_length=60)), ("company", models.CharField(blank=True, max_length=180)),
            ("service", models.CharField(blank=True, max_length=180)), ("details", models.TextField(blank=True)),
            ("payload_json", models.JSONField(blank=True, default=dict)), ("source_page", models.CharField(blank=True, max_length=180)),
            ("status", models.CharField(choices=[("new", "New"), ("in_progress", "In progress"), ("completed", "Completed"), ("archived", "Archived")], default="new", max_length=20)),
            ("created_at", models.DateTimeField(auto_now_add=True)),
        ], options={"ordering": ["-created_at"]}),
        migrations.CreateModel(name="PasswordResetToken", fields=[
            ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
            ("token_hash", models.CharField(max_length=64, unique=True)),
            ("expires_at", models.DateTimeField()), ("created_at", models.DateTimeField(auto_now_add=True)),
            ("used_at", models.DateTimeField(blank=True, null=True)),
            ("user", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="zuri_reset_tokens", to=settings.AUTH_USER_MODEL)),
        ]),
    ]
