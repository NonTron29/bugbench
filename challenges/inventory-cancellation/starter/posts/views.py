from django.db import transaction
from django.db.models import F
from django.http import JsonResponse
from django.shortcuts import get_object_or_404

from .models import Order, Product


@transaction.atomic
def cancel(request, pk):
    order = get_object_or_404(Order, pk=pk)
    if order.state == Order.State.SHIPPED:
        return JsonResponse({"detail": "Order already shipped"}, status=409)
    Product.objects.filter(pk=order.product_id).update(stock=F("stock") + order.quantity)
    order.state = Order.State.CANCELLED
    order.save(update_fields=["state"])
    return JsonResponse({"state": order.state})
