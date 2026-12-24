from django.db.models import Sum
from django.http import JsonResponse

from .models import Sale


def sales(request):
    region = request.GET.get("region", "")
    records = Sale.objects.all()
    if region:
        records = records.filter(region=region)
    return JsonResponse({"total": records.aggregate(total=Sum("amount"))["total"]})
