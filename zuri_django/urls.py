from django.urls import re_path
from portal import views

urlpatterns = [
    # Render's liveness probe must be served locally, without depending on Cloudflare.
    re_path(r"^api/health/?$", views.health),
    re_path(r"^api/(?P<api_path>.*)$", views.d1_proxy),
    re_path(r"^(?P<asset_path>.*)$", views.site_file),
]
