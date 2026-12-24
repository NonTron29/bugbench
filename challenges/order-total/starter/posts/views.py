from decimal import Decimal

from django.http import JsonResponse
from django.shortcuts import get_object_or_404

from .models import Product


def quote(request):
    import json

    items = json.loads(request.body)["items"]
    total = Decimal("0.00")
    for item in items:
        product = get_object_or_404(Product, pk=item["id"])
        total += product.price
    return JsonResponse({"total": f"{total:.2f}"})
