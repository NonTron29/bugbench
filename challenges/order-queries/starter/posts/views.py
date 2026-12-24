from django.http import JsonResponse

from .models import Order


def orders(request):
    orders = Order.objects.order_by("pk")
    data = [{"id": order.pk, "customer": order.customer.name, "total": order.total} for order in orders]
    return JsonResponse({"orders": data})
