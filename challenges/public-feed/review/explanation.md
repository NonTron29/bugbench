# Draft posts appear in the public feed

Follow /api/posts/ from blog/urls.py to posts/urls.py and then to public_feed in posts/views.py. The view starts with the Post model's default manager. Its order_by() call sorts every row by creation time and, for equal timestamps, by primary key. Draft rows still belong to that queryset.

Filter on is_published=True before ordering. The response still includes only the id and title fields, and the database still returns the newest published posts first.

The mixed-data test catches a draft leak and checks that the published post survives the filter. The drafts-only test checks for an empty list when nothing is published. The ordering test checks that published posts appear in the correct order and prevents a view that always returns an empty list from passing.

## Reflection

Why would a test containing only published posts fail to catch this bug?
