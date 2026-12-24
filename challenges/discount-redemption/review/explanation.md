## Root Cause

The cart stores the applied code, but the view ignores that state when handling new requests.

## Why the Original Code Failed

Repeated or different valid codes are applied to an already-discounted amount.

## Debugging Approach

Send the same request twice and compare both responses with a fresh database read. Then test a second valid code.

## Corrected Implementation

```python
import json

from django.http import JsonResponse
from django.shortcuts import get_object_or_404

from .models import Cart


CODES = {"WELCOME": 100, "SPRING": 70}


def redeem(request, pk):
    cart = get_object_or_404(Cart, pk=pk)
    code = json.loads(request.body).get("code", "")
    if code not in CODES:
        return JsonResponse({"detail": "Invalid code"}, status=400)
    if cart.discount == code:
        return JsonResponse({"total": cart.total, "discount": cart.discount})
    if cart.discount:
        return JsonResponse({"detail": "Discount already applied"}, status=409)
    cart.total = max(0, cart.total - CODES[code])
    cart.discount = code
    cart.save(update_fields=["total", "discount"])
    return JsonResponse({"total": cart.total, "discount": cart.discount})
```

## Explanation of the Fix

A replay returns the stored result. A different code is rejected before changing the amount. A redemption record with a unique cart key is an alternative design.

## Why the Tests Catch the Bug

- **Replaying the same coupon leaves the total unchanged** The second response returns the once-discounted amount.
- **An already-discounted cart rejects another coupon** The original total stays in place.
- **First-time redemption stores the expected result** The response contains the single deduction and coupon.
- **The redeemed code is stored with the total** The redemption marker survives a fresh database read.
- **Invalid coupons return 400** An invalid code leaves the total alone.
- **A coupon cannot create a negative total** The saved amount is floored at zero.
- **A persisted replay returns the same amount** The stored response stays stable after a retry.
- **An unknown cart returns 404** The endpoint returns HTTP 404.

## Common Incorrect Solutions

Treating all subsequent coupons as successful replays masks a different coupon request.

## Key Takeaways

Idempotent business operations matters at the API boundary. Check both response status and data when diagnosing the ticket.

## Reflection Question

Can the client reliably avoid every retry?

## Further Reading

[Django documentation](https://docs.djangoproject.com/en/5.2/ref/models/constraints/)
