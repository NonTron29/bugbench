from django.urls import path

from . import views


urlpatterns = [path("carts/<int:pk>/discount/", views.redeem)]
