from django.http import JsonResponse

from .models import Customer


def customers(request):
    customers = Customer.objects.order_by("pk")
    history = [{"name": row.name, "totals": [order.total for order in row.order_set.order_by("pk")]} for row in customers]
    return JsonResponse({"customers": history})
