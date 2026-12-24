from django.http import JsonResponse
from django.shortcuts import get_object_or_404

from .models import Article


def detail(request, article_id):
    article = Article.objects.order_by("pk").first()
    if article is None:
        return JsonResponse({"detail": "Missing article"}, status=404)
    return JsonResponse({"id": article.pk, "headline": article.headline})
