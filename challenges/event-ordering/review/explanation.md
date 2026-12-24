## Root Cause

The leading minus on starts_at requests descending timestamps. The tie-breaker itself is already correct.

## Why the Original Code Failed

The event list puts the latest start time first.

## Debugging Approach

Create two events with conflicting ID and chronological order, then inspect the response rather than the creation sequence.

## Corrected Implementation

```python
from django.http import JsonResponse

from .models import Event


def events(request):
    events = Event.objects.order_by("starts_at", "pk")
    return JsonResponse({"events": list(events.values_list("name", flat=True))})
```

## Explanation of the Fix

Ascending starts_at puts earlier events first. Keeping pk makes equal timestamps deterministic.

## Why the Tests Catch the Bug

- **Events with distinct times sort earliest first** Ordering uses the start time independently of record ID.
- **Equal start times have deterministic ID order** The lower ID comes first when timestamps tie.
- **One event is still returned** The only event is present.
- **An empty calendar returns an empty list** The JSON shape is stable for an empty calendar.

## Common Incorrect Solutions

Ordering only by ID may look right in data entered chronologically. The fixture deliberately separates creation and event time.

## Key Takeaways

Deterministic timestamp ordering matters at the API boundary. Check both response status and data when diagnosing the ticket.

## Reflection Question

What can happen if two events have identical start times and no secondary order?

## Further Reading

[Django documentation](https://docs.djangoproject.com/en/5.2/ref/models/querysets/#order-by)
