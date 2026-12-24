from django.http import HttpResponse
from django.shortcuts import get_object_or_404

from .models import Category


def category(request, pk):
    if request.method != "DELETE":
        return HttpResponse(status=405)
    get_object_or_404(Category, pk=pk).delete()
    return HttpResponse(status=204)
