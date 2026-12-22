from django.http import JsonResponse

from .models import Post


def public_feed(request):
    posts = Post.objects.order_by("-created_at", "-pk")
    return JsonResponse({"posts": list(posts.values("id", "title"))})
