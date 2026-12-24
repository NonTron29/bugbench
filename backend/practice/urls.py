from django.urls import path

from . import views


urlpatterns = [
    path("challenges/", views.ChallengeListView.as_view(), name="challenge-list"),
    path("challenges/<slug:slug>/", views.ChallengeDetailView.as_view(), name="challenge-detail"),
    path("challenges/<slug:slug>/tests/", views.TestExplorerView.as_view(), name="challenge-tests"),
    path("challenges/<slug:slug>/draft/", views.DraftView.as_view(), name="challenge-draft"),
    path("challenges/<slug:slug>/runs/", views.ChallengeRunsView.as_view(), name="challenge-runs"),
    path("challenges/<slug:slug>/reset/", views.ResetView.as_view(), name="challenge-reset"),
    path("challenges/<slug:slug>/hint/", views.HintView.as_view(), name="challenge-hint"),
    path("challenges/<slug:slug>/solution/", views.SolutionView.as_view(), name="challenge-solution"),
    path("challenges/<slug:slug>/reflection/", views.ReflectionView.as_view(), name="challenge-reflection"),
    path("challenges/<slug:slug>/starter/", views.StarterView.as_view(), name="challenge-starter"),
    path("runs/<uuid:run_id>/", views.RunDetailView.as_view(), name="run-detail"),
    path("runs/<uuid:run_id>/snapshot/", views.RunSnapshotView.as_view(), name="run-snapshot"),
]
