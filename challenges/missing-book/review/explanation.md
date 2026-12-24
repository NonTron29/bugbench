## Root Cause

The integer converter accepts a numeric segment before the view retrieves a row. Book.objects.get raises Book.DoesNotExist for a missing row.

## Why the Original Code Failed

A well-formed ID for a deleted book raises a server error.

## Debugging Approach

Request a numeric missing ID and a nonnumeric segment separately. Follow the traceback to the object lookup only for the numeric request.

## Corrected Implementation

```python
from django.http import JsonResponse
from django.shortcuts import get_object_or_404

from .models import Book


def book_detail(request, pk):
    book = get_object_or_404(Book, pk=pk)
    return JsonResponse({"id": book.pk, "title": book.title})
```

## Explanation of the Fix

get_object_or_404 converts a missing record into Http404. An explicit Book.DoesNotExist handler can implement the same contract.

## Why the Tests Catch the Bug

- **A removed book returns HTTP 404** A numeric ID with no matching row returns 404.
- **An existing ID returns the matching record** The payload identifies the second book.
- **A nonnumeric identifier returns HTTP 404** The URL rejects a nonnumeric ID.
- **An empty catalog returns HTTP 404** An empty database still handles the request as a missing book.

## Common Incorrect Solutions

Choosing the first available book returns unrelated data. Catching every exception hides errors that should be diagnosed.

## Key Takeaways

Object retrieval and HTTP 404 matters at the API boundary. Check both response status and data when diagnosing the ticket.

## Reflection Question

Why can a numeric missing ID reach the view while a nonnumeric ID does not?

## Further Reading

[Django documentation](https://docs.djangoproject.com/en/5.2/topics/http/shortcuts/#get-object-or-404)
