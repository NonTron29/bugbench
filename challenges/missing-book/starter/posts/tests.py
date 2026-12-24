from django.test import TestCase

from .assertions import ObservedAssertions
from .models import Book


class BehaviorTests(ObservedAssertions, TestCase):
    def test_unknown(self):
        Book.objects.create(pk=1, title="Still here")
        response = self.client.get('/api/books/99/')
        self.observe('status', self.assertEqual, response.status_code, 404)

    def test_matching(self):
        Book.objects.create(pk=1, title="First")
        Book.objects.create(pk=2, title="Second")
        response = self.client.get('/api/books/2/')
        self.observe('status', self.assertEqual, response.status_code, 200)
        self.observe('body', self.assertEqual, response.json(), {"id": 2, "title": "Second"})

    def test_malformed(self):
        Book.objects.create(title="Valid")
        response = self.client.get('/api/books/abc/')
        self.observe('status', self.assertEqual, response.status_code, 404)

    def test_empty(self):
        response = self.client.get('/api/books/1/')
        self.observe('status', self.assertEqual, response.status_code, 404)

