from django.http import HttpResponse, JsonResponse, QueryDict
from django.shortcuts import get_object_or_404

from .models import Product


def products(request, pk=None):
    product = get_object_or_404(Product, pk=pk) if pk is not None else None
    if request.method == "DELETE":
        product.delete()
        return HttpResponse()
    if request.method in {"POST", "PUT"}:
        name = (request.POST if request.method == "POST" else QueryDict(request.body)).get("name", "")
        if not name.strip():
            return JsonResponse({"detail": "Name is required"})
        if product is None:
            product = Product.objects.create(name=name)
            return JsonResponse({"id": product.pk, "name": product.name})
        product.name = name
        product.save(update_fields=["name"])
    return JsonResponse({"id": product.pk, "name": product.name})
