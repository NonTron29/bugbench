from django.test import TestCase

from .assertions import ObservedAssertions
from .models import Product


class BehaviorTests(ObservedAssertions, TestCase):
    def test_first(self):
        for pk in range(7, 0, -1):
            Product.objects.create(pk=pk, name=f"Item {pk}")
        response = self.client.get('/api/products/?page=1')
        self.observe('status', self.assertEqual, response.status_code, 200)
        self.observe('payload', self.assertEqual, response.json()["ids"], [1, 2, 3])

    def test_second(self):
        for pk in range(7, 0, -1):
            Product.objects.create(pk=pk, name=f"Item {pk}")
        response = self.client.get('/api/products/?page=2')
        self.observe('status', self.assertEqual, response.status_code, 200)
        self.observe('payload', self.assertEqual, response.json()["ids"], [4, 5, 6])

    def test_tail(self):
        for pk in range(7, 0, -1):
            Product.objects.create(pk=pk, name=f"Item {pk}")
        response = self.client.get('/api/products/?page=3')
        self.observe('status', self.assertEqual, response.status_code, 200)
        self.observe('payload', self.assertEqual, response.json()["ids"], [7])

    def test_beyond(self):
        for pk in range(7, 0, -1):
            Product.objects.create(pk=pk, name=f"Item {pk}")
        response = self.client.get('/api/products/?page=4')
        self.observe('status', self.assertEqual, response.status_code, 200)
        self.observe('payload', self.assertEqual, response.json()["ids"], [])

    def test_invalid(self):
        for pk in range(7, 0, -1):
            Product.objects.create(pk=pk, name=f"Item {pk}")
        response = self.client.get('/api/products/?page=0')
        self.observe('status', self.assertEqual, response.status_code, 400)

    def test_far(self):
        for pk in range(7, 0, -1):
            Product.objects.create(pk=pk, name=f"Item {pk}")
        response = self.client.get('/api/products/?page=30')
        self.observe('status', self.assertEqual, response.status_code, 200)
        self.observe('payload', self.assertEqual, response.json()["ids"], [])

