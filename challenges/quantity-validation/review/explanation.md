## Root Cause

The serializer converts inputs to integers without applying a positive lower bound.

## Why the Original Code Failed

Zero and negative quantities are accepted.

## Debugging Approach

Compare otherwise identical requests for 1, 0, and -1. Read the field definition after checking the status.

## Corrected Implementation

```python
from rest_framework import serializers
from rest_framework.decorators import api_view
from rest_framework.response import Response


class QuantitySerializer(serializers.Serializer):
    quantity = serializers.IntegerField(min_value=1)


@api_view(["POST"])
def quantity(request):
    data = QuantitySerializer(data=request.data)
    data.is_valid(raise_exception=True)
    return Response(data.validated_data, status=201)
```

## Explanation of the Fix

min_value=1 enforces the domain after converting the input. A field validator that raises ValidationError for values below one also works.

## Why the Tests Catch the Bug

- **Positive quantities are accepted** The endpoint returns HTTP 201.
- **Zero units are rejected** The endpoint returns HTTP 400.
- **Negative units are rejected** The endpoint returns HTTP 400.
- **Nonnumeric quantities are rejected** The endpoint returns HTTP 400.
- **Quantity must be present** The endpoint returns HTTP 400.

## Common Incorrect Solutions

A minimum of zero still allows the reported input.

## Key Takeaways

Serializer field validation matters at the API boundary. Check both response status and data when diagnosing the ticket.

## Reflection Question

Why does a correctly parsed integer still need validation?

## Further Reading

[Django documentation](https://www.django-rest-framework.org/api-guide/fields/#integerfield)
