## Root Cause

The price branch restarts from Product.objects and discards previously applied conditions.

## Why the Original Code Failed

Adding a maximum price causes the earlier category and availability filters to be lost.

## Debugging Approach

Run the three filters separately, then combine them. Use a fixture where every condition excludes a different product.

## Corrected Implementation

```python
from django.http import JsonResponse

from .models import Product


def products(request):
    selection = Product.objects.order_by("pk")
    if category := request.GET.get("category"):
        selection = selection.filter(category=category)
    if request.GET.get("available") == "true":
        selection = selection.filter(available=True)
    if max_price := request.GET.get("max_price"):
        selection = selection.filter(price__lte=max_price)
    return JsonResponse({"products": list(selection.values_list("name", flat=True))})
```

## Explanation of the Fix

Chaining the price condition onto selection produces an intersection. A single filter call with composed conditions can also work.

## Why the Tests Catch the Bug

- **All three filters apply together** Only the available Office product within budget appears.
- **Category alone selects its own products** The Home product is excluded.
- **Availability alone excludes out-of-stock products** The unavailable Pencil is excluded.
- **The exact price limit is included** Both qualifying prices appear, including the exact limit.
- **An impossible combination returns an empty list** The endpoint retains the list response shape.
- **Without parameters all products appear in order** Every record appears in ID order.

## Common Incorrect Solutions

Switching from lte to lt introduces a different boundary bug, even if the filter branches are combined.

## Key Takeaways

QuerySet composition matters at the API boundary. Check both response status and data when diagnosing the ticket.

## Reflection Question

What fixture distinguishes an intersection from a single effective filter?

## Further Reading

[Django documentation](https://docs.djangoproject.com/en/5.2/topics/db/queries/#chaining-filters)
