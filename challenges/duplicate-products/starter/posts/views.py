from django.http import JsonResponse

from .models import Product


def products(request):
    tags = request.GET.getlist("tag")
    products = Product.objects.order_by("pk")
    if tags:
        products = products.filter(tags__name__in=tags)
    return JsonResponse({"products": list(products.values_list("name", flat=True))})
