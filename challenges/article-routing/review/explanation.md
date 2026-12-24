## Root Cause

The integer converter passes article_id to detail. The query never uses that value.

## Why the Original Code Failed

Every numeric article link returns the oldest available record.

## Debugging Approach

Visit links for two known IDs and compare the ID of the returned article. Repeat with a gap between IDs.

## Corrected Implementation

```python
from django.http import JsonResponse
from django.shortcuts import get_object_or_404

from .models import Article


def detail(request, article_id):
    article = Article.objects.filter(pk=article_id).first()
    if article is None:
        return JsonResponse({"detail": "Missing article"}, status=404)
    return JsonResponse({"id": article.pk, "headline": article.headline})
```

## Explanation of the Fix

The view now limits its queryset to the requested primary key and handles the absence of that row. get_object_or_404 is also suitable.

## Why the Tests Catch the Bug

- **The second link selects the second article** The response contains the requested ID and headline.
- **The first link still selects the first article** The first article remains reachable by its own link.
- **A missing ID returns HTTP 404 with other articles present** Other rows do not satisfy a missing ID.
- **A nonnumeric article link returns HTTP 404** The integer converter rejects the segment.

## Common Incorrect Solutions

Returning the latest row just changes which links are wrong. A fixture with two articles detects that shortcut.

## Key Takeaways

URL parameters and object lookup matters at the API boundary. Check both response status and data when diagnosing the ticket.

## Reflection Question

Why does the URL converter accept an ID for a deleted article?

## Further Reading

[Django documentation](https://docs.djangoproject.com/en/5.2/topics/http/urls/)
