## Root Cause

Each branch constructs a response without choosing a status, so it inherits HTTP 200.

## Why the Original Code Failed

The API responds with 200 even when a product is created, deleted, or rejected.

## Debugging Approach

Check status, payload, and database state separately for create, update, delete, and invalid input.

## Corrected Implementation

```python
from django.http import HttpResponse, JsonResponse, QueryDict
from django.shortcuts import get_object_or_404

from .models import Product


def products(request, pk=None):
    product = get_object_or_404(Product, pk=pk) if pk is not None else None
    if request.method == "DELETE":
        product.delete()
        return HttpResponse(status=204)
    if request.method in {"POST", "PUT"}:
        name = (request.POST if request.method == "POST" else QueryDict(request.body)).get("name", "")
        if not name.strip():
            return JsonResponse({"detail": "Name is required"}, status=400)
        if product is None:
            product = Product.objects.create(name=name)
            return JsonResponse({"id": product.pk, "name": product.name}, status=201)
        product.name = name
        product.save(update_fields=["name"])
    return JsonResponse({"id": product.pk, "name": product.name})
```

## Explanation of the Fix

Use an explicit status on the branches that require a different HTTP outcome. An empty HttpResponse suits a 204 response.

## Why the Tests Catch the Bug

- **Creation returns 201 and persists the record** One new row is stored.
- **An update returns 200 and saves the new name** The existing product is updated.
- **Deletion returns 204 and clears the row** The product row is gone.
- **A blank name returns 400 and creates nothing** No invalid product is created.
- **A missing product returns 404** The endpoint returns HTTP 404.

## Common Incorrect Solutions

Changing every write to 201 falsely describes updates or validation errors as creation.

## Key Takeaways

REST status conventions matters at the API boundary. Check both response status and data when diagnosing the ticket.

## Reflection Question

Why do status assertions matter when the database change is already correct?

## Further Reading

[Django documentation](https://www.django-rest-framework.org/api-guide/status-codes/)
