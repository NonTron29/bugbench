## Root Cause

The order header and each line are written before the entire checkout is known to succeed. The view catches an exception after earlier autocommit writes.

## Why the Original Code Failed

The order header, first line, and stock decrement survive a rejected checkout.

## Debugging Approach

Reproduce with a valid first item and an unavailable second item. Inspect the order header, line rows, and inventory afterward.

## Corrected Implementation

```python
import json

from django.db import transaction
from django.http import JsonResponse

from .models import Order, OrderLine, Product


class Unavailable(Exception):
    pass


@transaction.atomic
def create_order(reference, items):
    order = Order.objects.create(reference=reference)
    for item in items:
        quantity = item["quantity"]
        product = Product.objects.filter(pk=item["product"]).first()
        if product is None or quantity < 1 or product.stock < quantity:
            raise Unavailable
        product.stock -= quantity
        product.save(update_fields=["stock"])
        OrderLine.objects.create(order=order, product=product, quantity=quantity)
    return order


def checkout(request):
    data = json.loads(request.body)
    if not data["items"]:
        return JsonResponse({"detail": "No items"}, status=400)
    try:
        order = create_order(data["reference"], data["items"])
    except Unavailable:
        return JsonResponse({"detail": "Insufficient stock"}, status=409)
    return JsonResponse({"id": order.pk}, status=201)
```

## Explanation of the Fix

An atomic boundary around create_order commits on success and rolls back on exception. Catch the exception outside that boundary. A with transaction.atomic block around the call is also valid.

## Why the Tests Catch the Bug

- **A rejected checkout leaves no new order** No partial order is committed.
- **A rejected checkout restores stock already decremented** Both products keep their original stock.
- **A rejected checkout leaves no partial lines** No partial line is committed.
- **A successful checkout commits the header and both lines** Both expected lines are stored.
- **Successful checkout decrements each stock count** Only the purchased quantities are removed.
- **A missing product rejects the order without leaving records** The missing item leaves no order.
- **Rollback preserves unrelated orders with the same reference** The earlier order survives and the new order is rolled back.
- **An empty checkout is rejected without creating rows** There is no order for an empty cart.

## Common Incorrect Solutions

Deleting a header by reference does not restore stock and can delete a prior order. Catching the exception inside the atomic block can cause partial writes to commit.

## Key Takeaways

Atomic transactions and rollback matters at the API boundary. Check both response status and data when diagnosing the ticket.

## Reflection Question

Why must the exception cross the atomic boundary?

## Further Reading

[Django documentation](https://docs.djangoproject.com/en/5.2/topics/db/transactions/)
