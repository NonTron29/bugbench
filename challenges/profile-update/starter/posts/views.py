from django.http import JsonResponse
from django.shortcuts import get_object_or_404

from .models import Profile


def profile(request, pk):
    profile = get_object_or_404(Profile, pk=pk)
    if request.method == "POST":
        profile.name = request.POST["name"]
    return JsonResponse({"name": profile.name, "email": profile.email})
