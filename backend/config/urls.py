from django.urls import include, path


urlpatterns = [
    path("api/", include("practice.urls")),
]
