from django.urls import path

from .views import public_feed


urlpatterns = [
    path("posts/", public_feed, name="public-feed"),
]
