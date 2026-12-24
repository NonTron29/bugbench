from django.test import TestCase

from .assertions import ObservedAssertions
from .models import Article


class BehaviorTests(ObservedAssertions, TestCase):
    def test_second(self):
        Article.objects.create(pk=1, headline="First")
        Article.objects.create(pk=8, headline="Second")
        response = self.client.get('/api/articles/8/')
        self.observe('body', self.assertEqual, response.json(), {"id": 8, "headline": "Second"})

    def test_first(self):
        Article.objects.create(pk=1, headline="First")
        Article.objects.create(pk=8, headline="Second")
        response = self.client.get('/api/articles/1/')
        self.observe('body', self.assertEqual, response.json(), {"id": 1, "headline": "First"})

    def test_absent(self):
        Article.objects.create(pk=1, headline="First")
        response = self.client.get('/api/articles/8/')
        self.observe('status', self.assertEqual, response.status_code, 404)

    def test_invalid(self):
        response = self.client.get('/api/articles/latest/')
        self.observe('status', self.assertEqual, response.status_code, 404)

