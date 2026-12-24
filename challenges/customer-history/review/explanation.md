## Root Cause

The loop calls an ordered query on each reverse manager and sends one query per customer.

## Why the Original Code Failed

Each customer triggers an additional lookup for their orders.

## Debugging Approach

Compare one and eight customers. Also test a customer without orders to catch a join that accidentally excludes them.

## Corrected Implementation

```python
from django.http import JsonResponse

from .models import Customer


def customers(request):
    from django.db.models import Prefetch
    from .models import Order

    customers = Customer.objects.order_by("pk").prefetch_related(Prefetch("order_set", queryset=Order.objects.order_by("pk")))
    history = [{"name": row.name, "totals": [order.total for order in row.order_set.all()]} for row in customers]
    return JsonResponse({"customers": history})
```

## Explanation of the Fix

Prefetch with an ordered queryset does one query for customers and one for orders. Django groups those orders per customer in Python.

## Why the Tests Catch the Bug

- **One customer uses at most two queries** The request issues at most two queries.
- **Eight customer histories still use at most two queries** The request issues at most two queries.
- **Every customer has the correct purchase total** The response preserves each distinct relationship.
- **An empty customer table yields an empty result** No customer records appear.
- **A customer without orders is still listed** The customer has an empty purchase history.
- **Multiple purchases retain ID order** Purchases follow their IDs.

## Common Incorrect Solutions

Adding a plain prefetch while continuing to call order_by on the related manager still creates new queries.

## Key Takeaways

Reverse relationship prefetching matters at the API boundary. Check both response status and data when diagnosing the ticket.

## Reflection Question

Why use prefetch rather than a simple forward join here?

## Further Reading

[Django documentation](https://docs.djangoproject.com/en/5.2/ref/models/querysets/#prefetch-related)
