from django.contrib import admin
from .models import Enquiry, PasswordResetToken
admin.site.register(Enquiry)
admin.site.register(PasswordResetToken)
