## Root Cause

The order queryset loads only order rows. Reading order.customer on each instance lazily looks up the related customer.

## Why the Original Code Failed

The listing performs one additional customer lookup per serialized order.

## Debugging Approach

Measure queries around the request after seeding fixtures. Compare counts with one and twenty distinct customers.

## Corrected Implementation

```python
from django.http import JsonResponse

from .models import Order


def orders(request):
    orders = Order.objects.select_related("customer").order_by("pk")
    data = [{"id": order.pk, "customer": order.customer.name, "total": order.total} for order in orders]
    return JsonResponse({"orders": data})
```

## Explanation of the Fix

select_related joins the customer row into the first SELECT. Explicit projections using related-field values can also use a join.

## Why the Tests Catch the Bug

- **One order takes one database query** The request issues exactly 1 queries.
- **Twenty orders still take one database query** The request issues exactly 1 queries.
- **The response preserves all twenty records** Every row contains the matching customer and total in ID order.
- **The empty order list is valid** The result is an empty list.
- **Two orders from one customer both appear** The response retains both orders.
- **Customers with no orders are omitted** The endpoint lists orders only.

## Common Incorrect Solutions

Cutting the list to one order changes the API and still leaves a related lookup. Output and query tests reject that shortcut.

## Key Takeaways

Foreign-key query counts matters at the API boundary. Check both response status and data when diagnosing the ticket.

## Reflection Question

Why create fixtures outside the measured context?

## Further Reading

[Django documentation](https://docs.djangoproject.com/en/5.2/ref/models/querysets/#select-related)
