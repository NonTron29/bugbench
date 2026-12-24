from django.http import JsonResponse

from .models import Product


PAGE_SIZE = 3


def products(request):
    page = int(request.GET.get("page", "1"))
    if page < 1:
        return JsonResponse({"detail": "Invalid page"}, status=400)
    offset = (page - 1) * (PAGE_SIZE - 1)
    records = Product.objects.order_by("pk")[offset:offset + PAGE_SIZE]
    return JsonResponse({"ids": list(records.values_list("pk", flat=True))})
