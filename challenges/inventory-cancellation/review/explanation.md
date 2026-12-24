## Root Cause

The cancellation handler blocks shipped orders but still executes the stock restoration for already-cancelled orders.

## Why the Original Code Failed

Every cancellation of an already-cancelled order increments the product balance again.

## Debugging Approach

Check stock and order state after the first cancellation, then replay the request and check them again.

## Corrected Implementation

```python
from django.db import transaction
from django.db.models import F
from django.http import JsonResponse
from django.shortcuts import get_object_or_404

from .models import Order, Product


@transaction.atomic
def cancel(request, pk):
    order = get_object_or_404(Order, pk=pk)
    if order.state == Order.State.SHIPPED:
        return JsonResponse({"detail": "Order already shipped"}, status=409)
    if order.state == Order.State.CANCELLED:
        return JsonResponse({"state": order.state})
    Product.objects.filter(pk=order.product_id).update(stock=F("stock") + order.quantity)
    order.state = Order.State.CANCELLED
    order.save(update_fields=["state"])
    return JsonResponse({"state": order.state})
```

## Explanation of the Fix

Restoring stock only as the order moves from reserved to cancelled makes sequential retries idempotent. A conditional state update is useful when handling concurrent retries.

## Why the Tests Catch the Bug

- **Cancelling the same order twice restores stock once** Three units are restored exactly once.
- **A reserved order restores the full quantity on cancellation** The reservation quantity is put back into stock.
- **The cancelled state is stored** The new state persists.
- **A stored cancelled order leaves stock alone** A replay does not change previously restored stock.
- **Shipped orders cannot be cancelled** Already shipped items are not restored.
- **Cancelling one order leaves other products alone** Other product inventory is unaffected.
- **Associating two orders with one product preserves the other order** Only the targeted order changes state.
- **An unknown order returns 404** The endpoint returns HTTP 404.

## Common Incorrect Solutions

Restoring one unit per order ignores the reservation quantity. Status-only tests miss inventory corruption.

## Key Takeaways

State transitions and data consistency matters at the API boundary. Check both response status and data when diagnosing the ticket.

## Reflection Question

Why keep the inventory update and state update in one transaction?

## Further Reading

[Django documentation](https://docs.djangoproject.com/en/5.2/ref/models/expressions/#f-expressions)
