from django.http import JsonResponse

from .models import Product


def products(request):
    term = request.GET.get("q", "").strip()
    products = Product.objects.order_by("pk")
    if term:
        products = products.filter(name__contains=term)
        if not any(term in item.name for item in products):
            products = Product.objects.none()
    return JsonResponse({"products": list(products.values_list("name", flat=True))})
