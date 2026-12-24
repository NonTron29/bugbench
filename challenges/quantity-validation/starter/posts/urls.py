from django.urls import path

from . import views


urlpatterns = [path("quantities/", views.quantity)]
