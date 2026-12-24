from django.test import TestCase

from .assertions import ObservedAssertions
from .models import Product


class BehaviorTests(ObservedAssertions, TestCase):
    def test_combined(self):
        Product.objects.create(pk=1, name='Pen', category='office', price=5, available=True)
        Product.objects.create(pk=2, name='Notebook', category='office', price=12, available=True)
        Product.objects.create(pk=3, name='Pencil', category='office', price=3, available=False)
        Product.objects.create(pk=4, name='Mug', category='home', price=6, available=True)
        response = self.client.get('/api/products/?category=office&available=true&max_price=6')
        self.observe('payload', self.assertEqual, response.json()["products"], ["Pen"])

    def test_category(self):
        Product.objects.create(pk=1, name='Pen', category='office', price=5, available=True)
        Product.objects.create(pk=2, name='Notebook', category='office', price=12, available=True)
        Product.objects.create(pk=3, name='Pencil', category='office', price=3, available=False)
        Product.objects.create(pk=4, name='Mug', category='home', price=6, available=True)
        response = self.client.get('/api/products/?category=office')
        self.observe('payload', self.assertEqual, response.json()["products"], ["Pen", "Notebook", "Pencil"])

    def test_available(self):
        Product.objects.create(pk=1, name='Pen', category='office', price=5, available=True)
        Product.objects.create(pk=2, name='Notebook', category='office', price=12, available=True)
        Product.objects.create(pk=3, name='Pencil', category='office', price=3, available=False)
        Product.objects.create(pk=4, name='Mug', category='home', price=6, available=True)
        response = self.client.get('/api/products/?available=true')
        self.observe('payload', self.assertEqual, response.json()["products"], ["Pen", "Notebook", "Mug"])

    def test_limit(self):
        Product.objects.create(pk=1, name='Pen', category='office', price=5, available=True)
        Product.objects.create(pk=2, name='Notebook', category='office', price=12, available=True)
        Product.objects.create(pk=3, name='Pencil', category='office', price=3, available=False)
        Product.objects.create(pk=4, name='Mug', category='home', price=6, available=True)
        response = self.client.get('/api/products/?max_price=5')
        self.observe('payload', self.assertEqual, response.json()["products"], ["Pen", "Pencil"])

    def test_empty(self):
        Product.objects.create(pk=1, name='Pen', category='office', price=5, available=True)
        Product.objects.create(pk=2, name='Notebook', category='office', price=12, available=True)
        Product.objects.create(pk=3, name='Pencil', category='office', price=3, available=False)
        Product.objects.create(pk=4, name='Mug', category='home', price=6, available=True)
        response = self.client.get('/api/products/?category=office&available=true&max_price=2')
        self.observe('payload', self.assertEqual, response.json()["products"], [])

    def test_unfiltered(self):
        Product.objects.create(pk=1, name='Pen', category='office', price=5, available=True)
        Product.objects.create(pk=2, name='Notebook', category='office', price=12, available=True)
        Product.objects.create(pk=3, name='Pencil', category='office', price=3, available=False)
        Product.objects.create(pk=4, name='Mug', category='home', price=6, available=True)
        response = self.client.get('/api/products/')
        self.observe('payload', self.assertEqual, response.json()["products"], ["Pen", "Notebook", "Pencil", "Mug"])

