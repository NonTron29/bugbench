import json

from django.http import JsonResponse
from django.shortcuts import get_object_or_404

from .models import Cart


CODES = {"WELCOME": 100, "SPRING": 70}


def redeem(request, pk):
    cart = get_object_or_404(Cart, pk=pk)
    code = json.loads(request.body).get("code", "")
    if code not in CODES:
        return JsonResponse({"detail": "Invalid code"}, status=400)
    cart.total = max(0, cart.total - CODES[code])
    cart.discount = code
    cart.save(update_fields=["total", "discount"])
    return JsonResponse({"total": cart.total, "discount": cart.discount})
