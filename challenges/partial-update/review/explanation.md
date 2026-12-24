## Root Cause

The view inserts a bio key into every PATCH, turning omission into an explicit update.

## Why the Original Code Failed

A PATCH without bio overwrites the saved biography with an empty string.

## Debugging Approach

Send a name-only PATCH and then a deliberate empty biography. Both currently clear the same field.

## Corrected Implementation

```python
from django.shortcuts import get_object_or_404
from rest_framework import serializers
from rest_framework.decorators import api_view
from rest_framework.response import Response

from .models import Profile


class ProfileSerializer(serializers.ModelSerializer):
    class Meta:
        model = Profile
        fields = ("name", "bio")


@api_view(["GET", "PATCH"])
def profile(request, pk):
    profile = get_object_or_404(Profile, pk=pk)
    if request.method == "PATCH":
        data = request.data
        serializer = ProfileSerializer(profile, data=data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
    return Response(ProfileSerializer(profile).data)
```

## Explanation of the Fix

With partial=True, passing the original request data lets the serializer preserve omitted fields. Custom update logic can do the same by checking key membership.

## Why the Tests Catch the Bug

- **Name-only PATCH preserves the biography** The omitted biography is unchanged.
- **An empty PATCH preserves the biography** An empty patch preserves stored fields.
- **An explicitly empty biography is saved** Explicit empty values are accepted.
- **A biography-only PATCH saves the new biography** The replacement is persisted.
- **An invalid name does not change stored data** An invalid patch preserves stored fields.

## Common Incorrect Solutions

Dropping falsey values makes it impossible to clear an optional field.

## Key Takeaways

Partial serializer updates matters at the API boundary. Check both response status and data when diagnosing the ticket.

## Reflection Question

Why is checking if data.get("bio") insufficient?

## Further Reading

[Django documentation](https://www.django-rest-framework.org/api-guide/serializers/#partial-updates)
