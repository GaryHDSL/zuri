from django.contrib import admin
from django.urls import path
from accounts import views

urlpatterns = [
    path("django-admin/", admin.site.urls),
    path("api/health", views.health),
    path("api/auth/register", views.register),
    path("api/auth/login", views.login_view),
    path("api/auth/me", views.me),
    path("api/auth/logout", views.logout_view),
    path("api/auth/forgot", views.forgot_password),
    path("api/auth/reset", views.reset_password),
    path("api/admin/setup", views.admin_setup),
    path("api/admin/enquiries", views.admin_enquiries),
    path("api/enquiries", views.create_enquiry),
]
