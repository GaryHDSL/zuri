from django.urls import path, re_path
from portal import views

urlpatterns = [
    path("api/health", views.health),
    path("api/ready", views.readiness),
    path("api/auth/login", views.login),
    path("api/auth/register", views.register),
    path("api/auth/me", views.me),
    path("api/auth/logout", views.logout),
    path("api/auth/forgot", views.forgot),
    path("api/auth/reset", views.reset_password),
    path("api/admin/setup", views.admin_setup),
    path("api/enquiries", views.enquiries),
    path("api/admin/enquiries", views.admin_enquiries),
    re_path(r"^(?P<asset_path>.*)$", views.site_file),
]
