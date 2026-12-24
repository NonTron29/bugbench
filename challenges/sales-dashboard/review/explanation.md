## Root Cause

The aggregate receives unpaid rows and Sum returns None on empty selections.

## Why the Original Code Failed

Unpaid orders inflate the totals. Empty reports return null.

## Debugging Approach

Start with paid and unpaid records in one region, then view a region without a paid row.

## Corrected Implementation

```python
from django.db.models import Sum
from django.http import JsonResponse

from .models import Sale


def sales(request):
    region = request.GET.get("region", "")
    records = Sale.objects.all()
    if region:
        records = records.filter(region=region)
    return JsonResponse({"total": records.filter(paid=True).aggregate(total=Sum("amount", default=0))["total"]})
```

## Explanation of the Fix

Filtering to paid records keeps the aggregate aligned with the report. A default of zero normalizes the empty case. Coalesce can express the same rule. To return all regional totals in one report, group with values("region") and attach a Sum using annotate(), which adds a calculated total to each group.

## Why the Tests Catch the Bug

- **A region counts only its paid sales** The paid West amounts add to 28.
- **A separate region keeps its own total** The East total excludes West.
- **The dashboard can total every region** All paid sales add to 36.
- **A region with no orders returns zero** An empty region displays zero.
- **A region with only unpaid orders returns zero** No amount contributes until paid.
- **A paid zero-value order returns zero** Zero is a valid numeric total.

## Common Incorrect Solutions

Filtering paid rows alone leaves the null case unresolved.

## Key Takeaways

Aggregation and empty groups matters at the API boundary. Check both response status and data when diagnosing the ticket.

## Reflection Question

Why test an empty group separately from a group that sums to zero?

## Further Reading

[Django documentation](https://docs.djangoproject.com/en/5.2/topics/db/aggregation/)
