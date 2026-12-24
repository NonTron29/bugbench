from django.test import TestCase

from .assertions import ObservedAssertions
from .models import Product


class BehaviorTests(ObservedAssertions, TestCase):
    def test_lowercase(self):
        Product.objects.create(pk=1, name='Summit Mug')
        Product.objects.create(pk=2, name='Trail Flask')
        response = self.client.get('/api/products/?q=summit')
        self.observe('names', self.assertEqual, response.json()["products"], ["Summit Mug"])

    def test_exact(self):
        Product.objects.create(pk=1, name='Summit Mug')
        Product.objects.create(pk=2, name='Trail Flask')
        response = self.client.get('/api/products/?q=Mug')
        self.observe('names', self.assertEqual, response.json()["products"], ["Summit Mug"])

    def test_missing(self):
        Product.objects.create(pk=1, name='Summit Mug')
        response = self.client.get('/api/products/?q=boots')
        self.observe('names', self.assertEqual, response.json()["products"], [])

    def test_blank(self):
        Product.objects.create(pk=2, name='Trail Flask')
        Product.objects.create(pk=1, name='Summit Mug')
        response = self.client.get('/api/products/?q=')
        self.observe('names', self.assertEqual, response.json()["products"], ["Summit Mug", "Trail Flask"])

