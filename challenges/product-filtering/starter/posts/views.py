from django.http import JsonResponse

from .models import Product


def products(request):
    selection = Product.objects.order_by("pk")
    if category := request.GET.get("category"):
        selection = selection.filter(category=category)
    if request.GET.get("available") == "true":
        selection = selection.filter(available=True)
    if max_price := request.GET.get("max_price"):
        selection = Product.objects.order_by("pk").filter(price__lte=max_price)
    return JsonResponse({"products": list(selection.values_list("name", flat=True))})
