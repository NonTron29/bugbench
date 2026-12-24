## Root Cause

The loop adds the Decimal unit price and ignores the quantity.

## Why the Original Code Failed

Each line contributes its unit price once regardless of the quantity.

## Debugging Approach

Compare one unit with three units at the same price. Use a mixed quote to check that the accumulator survives multiple iterations.

## Corrected Implementation

```python
from decimal import Decimal

from django.http import JsonResponse
from django.shortcuts import get_object_or_404

from .models import Product


def quote(request):
    import json

    items = json.loads(request.body)["items"]
    total = Decimal("0.00")
    for item in items:
        product = get_object_or_404(Product, pk=item["id"])
        total += product.price * item["quantity"]
    return JsonResponse({"total": f"{total:.2f}"})
```

## Explanation of the Fix

Multiplying a Decimal price by an integer quantity preserves exact cents. Summing line totals with a Decimal zero is another valid design.

## Why the Tests Catch the Bug

- **A one-unit line retains its exact price** The decimal subtotal is 1.25.
- **Multiple units add the unit price for every unit** The decimal subtotal is 0.30.
- **Different lines are added together** The decimal subtotal is 2.80.
- **An empty quote uses two decimal places** The decimal subtotal is 0.00.
- **Unknown product IDs return HTTP 404** The endpoint returns HTTP 404.
- **Separate lines for the same product both contribute** The decimal subtotal is 0.30.

## Common Incorrect Solutions

Replacing the running subtotal instead of adding it makes only the last line count.

## Key Takeaways

Decimal arithmetic and quantities matters at the API boundary. Check both response status and data when diagnosing the ticket.

## Reflection Question

Why check both a mixed order and a multi-unit single line?

## Further Reading

[Django documentation](https://docs.djangoproject.com/en/5.2/ref/models/fields/#decimalfield)
