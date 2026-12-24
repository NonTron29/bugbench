## Root Cause

The SQL join emits a row for each matching product-tag pair.

## Why the Original Code Failed

Products with two matching tags produce two response rows.

## Debugging Approach

Give a single product both selected tags. Compare it with another product carrying only one of the tags.

## Corrected Implementation

```python
from django.http import JsonResponse

from .models import Product


def products(request):
    tags = request.GET.getlist("tag")
    products = Product.objects.order_by("pk")
    if tags:
        products = products.filter(tags__name__in=tags).distinct()
    return JsonResponse({"products": list(products.values_list("name", flat=True))})
```

## Explanation of the Fix

distinct removes duplicate product rows. An EXISTS-style query is another way to express the same membership test.

## Why the Tests Catch the Bug

- **Two matching tags return each product once** Both qualifying products appear exactly once.
- **A single tag matches its product** Only the mug is tagged Sale.
- **Two different products may share one tag** Both Gift products are retained.
- **An unknown tag returns an empty list** No product matches the unknown tag.
- **No filters include the untagged product** All products appear in ID order.
- **Repeating a tag parameter does not repeat products** Repeated query values do not duplicate results.

## Common Incorrect Solutions

Filtering only the first selected tag loses valid products. Deduplicating product names would conflate products with the same name.

## Key Takeaways

Many-to-many joins and distinct matters at the API boundary. Check both response status and data when diagnosing the ticket.

## Reflection Question

Why can a single Product instance correspond to several rows after a join?

## Further Reading

[Django documentation](https://docs.djangoproject.com/en/5.2/ref/models/querysets/#distinct)
