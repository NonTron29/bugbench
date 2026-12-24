import json

from django.db import transaction
from django.http import JsonResponse

from .models import Order, OrderLine, Product


class Unavailable(Exception):
    pass


def create_order(reference, items):
    order = Order.objects.create(reference=reference)
    for item in items:
        quantity = item["quantity"]
        product = Product.objects.filter(pk=item["product"]).first()
        if product is None or quantity < 1 or product.stock < quantity:
            raise Unavailable
        product.stock -= quantity
        product.save(update_fields=["stock"])
        OrderLine.objects.create(order=order, product=product, quantity=quantity)
    return order


def checkout(request):
    data = json.loads(request.body)
    if not data["items"]:
        return JsonResponse({"detail": "No items"}, status=400)
    try:
        order = create_order(data["reference"], data["items"])
    except Unavailable:
        return JsonResponse({"detail": "Insufficient stock"}, status=409)
    return JsonResponse({"id": order.pk}, status=201)
