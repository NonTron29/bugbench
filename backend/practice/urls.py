from django.urls import path

from . import views


urlpatterns = [
    path("challenges/", views.ChallengeListView.as_view(), name="challenge-list"),
    path("challenges/<slug:slug>/", views.ChallengeDetailView.as_view(), name="challenge-detail"),
    path("challenges/<slug:slug>/draft/", views.DraftView.as_view(), name="challenge-draft"),
    path("challenges/<slug:slug>/runs/", views.ChallengeRunsView.as_view(), name="challenge-runs"),
    path("challenges/<slug:slug>/reset/", views.ResetView.as_view(), name="challenge-reset"),
    path("runs/<uuid:run_id>/", views.RunDetailView.as_view(), name="run-detail"),
]
