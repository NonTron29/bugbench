from django.http import JsonResponse

from .models import Event


def events(request):
    events = Event.objects.order_by("-starts_at", "pk")
    return JsonResponse({"events": list(events.values_list("name", flat=True))})
