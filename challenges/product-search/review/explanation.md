## Root Cause

The view applies a Python case-sensitive membership check after the database lookup, which can discard real matches.

## Why the Original Code Failed

A lowercase keyword misses a capitalized name.

## Debugging Approach

Use the same fixture and vary only the case of q. Compare the resulting records before and after the Python guard.

## Corrected Implementation

```python
from django.http import JsonResponse

from .models import Product


def products(request):
    term = request.GET.get("q", "").strip()
    products = Product.objects.order_by("pk")
    if term:
        products = products.filter(name__icontains=term)
    return JsonResponse({"products": list(products.values_list("name", flat=True))})
```

## Explanation of the Fix

The icontains lookup states the intended case-insensitive substring operation in the query. Removing the guard avoids introducing a second comparison.

## Why the Tests Catch the Bug

- **Lowercase search matches a capitalized product** The capitalized product is returned for a lowercase term.
- **A capitalized substring still selects the matching product** Only the product containing the substring is returned.
- **An unrelated term returns an empty result** There are no matches for boots.
- **Blank search returns the catalog in ID order** Both products appear in ID order.

## Common Incorrect Solutions

Returning the entire catalog hides missed matches and fails when unrelated items or terms exist.

## Key Takeaways

Case-insensitive ORM lookups matters at the API boundary. Check both response status and data when diagnosing the ticket.

## Reflection Question

Why should the matching rule live in one place?

## Further Reading

[Django documentation](https://docs.djangoproject.com/en/5.2/ref/models/querysets/#icontains)
