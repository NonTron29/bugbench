## Root Cause

The slice advances by two records for each page even though a page contains three.

## Why the Original Code Failed

Page two starts one item too early.

## Debugging Approach

Write out the zero-based record indices for pages one through three. Compare them with the slice start and end.

## Corrected Implementation

```python
from django.http import JsonResponse

from .models import Product


PAGE_SIZE = 3


def products(request):
    page = int(request.GET.get("page", "1"))
    if page < 1:
        return JsonResponse({"detail": "Invalid page"}, status=400)
    offset = (page - 1) * PAGE_SIZE
    records = Product.objects.order_by("pk")[offset:offset + PAGE_SIZE]
    return JsonResponse({"ids": list(records.values_list("pk", flat=True))})
```

## Explanation of the Fix

The full page size determines the stride. Stable ID ordering ensures repeated requests apply that stride to the same sequence.

## Why the Tests Catch the Bug

- **The first page starts at the beginning** The first three IDs appear.
- **The second page begins after the first three records** The second page contains the next three IDs.
- **The final page includes the last record** The final page contains the single remaining ID.
- **An out-of-range page is empty** There are no records beyond the last page.
- **A page number below one is rejected** The endpoint returns HTTP 400.
- **A distant page is empty** No partial record appears far beyond the dataset.

## Common Incorrect Solutions

Using page times size skips the entire first page.

## Key Takeaways

Pagination offsets and stable ordering matters at the API boundary. Check both response status and data when diagnosing the ticket.

## Reflection Question

Why does page one pass even with the wrong stride?

## Further Reading

[Django documentation](https://docs.djangoproject.com/en/5.2/topics/pagination/)
