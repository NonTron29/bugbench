## Root Cause

The public feed never limits its query to published posts. Drafts and published posts are rows in the same table, distinguished by the `Post.is_published` field.

## Why the Original Code Failed

`Post.objects.order_by("-created_at", "-pk")` starts from all posts. `order_by()` chooses the sequence in which rows appear. It leaves membership unchanged. `values("id", "title")` changes the fields returned for each row, so the publication flag is omitted from the JSON while the draft itself remains.

## Debugging Approach

1. Reproduce the failure with `GET /api/posts/` and a fixture containing one draft and one published post. Read the expected and actual lists in the failing assertion.
2. Follow the route from `blog/urls.py` to `posts/urls.py`, then to `public_feed` in `posts/views.py`.
3. Read `posts/models.py` to find the publication flag. Check the query in the view and identify the operation that controls which rows are selected.
4. Make the smallest behavior change and rerun all three tests.

## Corrected Implementation

In `posts/views.py`:

```python
from django.http import JsonResponse

from .models import Post


def public_feed(request):
    posts = Post.objects.filter(is_published=True).order_by("-created_at", "-pk")
    return JsonResponse({"posts": list(posts.values("id", "title"))})
```

This is one tested implementation. Other implementations are valid when they satisfy the same observable contract.

## Explanation of the Fix

A QuerySet represents a database query. Django normally builds these queries lazily. Calling `filter()`, `order_by()`, and `values()` builds the selection, ordering, and projection. The view's `list(...)` then evaluates the query. Filtering on `is_published=True` limits the rows in the database before they are sent to the response.

Keep `-created_at` so the newest posts appear first. Keep `-pk` as a deterministic tie-breaker for posts with the same timestamp. Filtering should leave the API shape and ordering contract intact.

## Why the Tests Catch the Bug

- **Mixed records.** `test_excludes_drafts` checks that the published post remains visible and that the draft is excluded.
- **Ordering.** `test_orders_newest_first` uses explicit creation times to check the sequence, without depending on how quickly the records were inserted.
- **Drafts only.** `test_only_drafts` requires a successful response with an empty list when nothing is published.

The mixed-record fixture is a regression test. It reproduces the original bug and will fail if a later change drops the filter.

## Common Incorrect Solutions

- **Always return an empty list.** The drafts-only test passes, but both tests requiring published posts fail.
- **Sort by publication status.** Drafts move to a different position and still appear in the feed.
- **Add the filter and remove ordering.** The feed excludes drafts but can return published posts in the wrong sequence.

## Key Takeaways

Trace the request to the code that selects data. Separate which rows qualify, which fields are returned, and how the rows are ordered. Use fixtures that include both a row you expect to see and one you expect to exclude.

## Reflection Question

Why would a test containing only published posts fail to catch the original bug?

## Further Reading

- [When Django evaluates a QuerySet](https://docs.djangoproject.com/en/5.2/ref/models/querysets/#when-querysets-are-evaluated)
- [Django QuerySet filter()](https://docs.djangoproject.com/en/5.2/ref/models/querysets/#filter)
- [Django QuerySet order_by()](https://docs.djangoproject.com/en/5.2/ref/models/querysets/#order-by)
- [Writing and running Django tests](https://docs.djangoproject.com/en/5.2/topics/testing/overview/)
