## Root Cause

The view changes an in-memory field and feeds that instance into JsonResponse. No database write occurs.

## Why the Original Code Failed

The update response echoes the new name, but a subsequent request returns the original saved name.

## Debugging Approach

Write a name and request the same URL again, or reload the model from the database in a Django test.

## Corrected Implementation

```python
from django.http import JsonResponse
from django.shortcuts import get_object_or_404

from .models import Profile


def profile(request, pk):
    profile = get_object_or_404(Profile, pk=pk)
    if request.method == "POST":
        profile.name = request.POST["name"]
        profile.save(update_fields=["name"])
    return JsonResponse({"name": profile.name, "email": profile.email})
```

## Explanation of the Fix

Saving the model persists the selected field. A queryset update scoped to the same primary key can also satisfy the contract.

## Why the Tests Catch the Bug

- **A name change survives a second request** A new request observes the saved name.
- **Updating one profile leaves other profiles alone** The second profile retains its own name.
- **A name update preserves the email address** The email column remains unchanged.
- **Reading an unknown profile returns 404** An unknown profile ID returns 404.

## Common Incorrect Solutions

Updating the entire queryset persists the name but changes every account.

## Key Takeaways

Model persistence matters at the API boundary. Check both response status and data when diagnosing the ticket.

## Reflection Question

Why did the response appear correct even though the next request was wrong?

## Further Reading

[Django documentation](https://docs.djangoproject.com/en/5.2/ref/models/instances/#specifying-which-fields-to-save)
