from django.urls import path
from .views import treasury_state_api, public_live_passbook_api

urlpatterns = [
    path("state/", treasury_state_api, name="treasury_state_api"),
    path("public-passbook/", public_live_passbook_api, name="public_live_passbook_api"),
]
