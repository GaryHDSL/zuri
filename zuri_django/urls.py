from django.urls import re_path
from portal import views

urlpatterns = [
    re_path(r"^api/(?P<api_path>.*)$", views.d1_proxy),
    re_path(r"^(?P<asset_path>.*)$", views.site_file),
]
