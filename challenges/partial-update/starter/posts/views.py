from django.shortcuts import get_object_or_404
from rest_framework import serializers
from rest_framework.decorators import api_view
from rest_framework.response import Response

from .models import Profile


class ProfileSerializer(serializers.ModelSerializer):
    class Meta:
        model = Profile
        fields = ("name", "bio")


@api_view(["GET", "PATCH"])
def profile(request, pk):
    profile = get_object_or_404(Profile, pk=pk)
    if request.method == "PATCH":
        data = {"bio": "", **request.data}
        serializer = ProfileSerializer(profile, data=data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
    return Response(ProfileSerializer(profile).data)
