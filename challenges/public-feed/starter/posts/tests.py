from datetime import datetime, timezone

from django.test import TestCase

from .assertions import ObservedAssertions
from .models import Post


class PublicFeedTests(ObservedAssertions, TestCase):
    def test_excludes_drafts(self):
        Post.objects.create(title="Work in progress")
        post = Post.objects.create(title="Hello", is_published=True)

        response = self.client.get("/api/posts/")

        self.observe("status", self.assertEqual, response.status_code, 200)
        posts = response.json()["posts"]
        self.observe("payload", self.assertEqual, posts, [{"id": post.pk, "title": "Hello"}])
        self.observe("count", self.assertEqual, len(posts), 1)

    def test_orders_newest_first(self):
        newer = Post.objects.create(
            title="Newer",
            is_published=True,
            created_at=datetime(2025, 1, 2, tzinfo=timezone.utc),
        )
        older = Post.objects.create(
            title="Older",
            is_published=True,
            created_at=datetime(2025, 1, 1, tzinfo=timezone.utc),
        )

        response = self.client.get("/api/posts/")

        self.observe("status", self.assertEqual, response.status_code, 200)
        data = response.json()
        self.observe(
            "payload", self.assertEqual, data,
            {"posts": [
                {"id": newer.pk, "title": "Newer"},
                {"id": older.pk, "title": "Older"},
            ]},
        )
        self.observe("count", self.assertEqual, len(data["posts"]), 2)

    def test_only_drafts(self):
        Post.objects.create(title="First draft")
        Post.objects.create(title="Second draft")

        response = self.client.get("/api/posts/")

        self.observe("status", self.assertEqual, response.status_code, 200)
        data = response.json()
        self.observe("payload", self.assertEqual, data, {"posts": []})
        self.observe("count", self.assertEqual, len(data["posts"]), 0)
