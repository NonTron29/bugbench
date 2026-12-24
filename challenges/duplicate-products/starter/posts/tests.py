from django.test import TestCase

from .assertions import ObservedAssertions
from .models import Tag, Product


class BehaviorTests(ObservedAssertions, TestCase):
    def test_multiple(self):
        sale = Tag.objects.create(name="sale")
        gift = Tag.objects.create(name="gift")
        mug = Product.objects.create(pk=1, name="Mug")
        mug.tags.add(sale, gift)
        Product.objects.create(pk=2, name="Bag").tags.add(gift)
        Product.objects.create(pk=3, name="Plain")
        response = self.client.get('/api/products/?tag=sale&tag=gift')
        self.observe('payload', self.assertEqual, response.json()["products"], ["Mug", "Bag"])

    def test_sale(self):
        sale = Tag.objects.create(name="sale")
        gift = Tag.objects.create(name="gift")
        mug = Product.objects.create(pk=1, name="Mug")
        mug.tags.add(sale, gift)
        Product.objects.create(pk=2, name="Bag").tags.add(gift)
        Product.objects.create(pk=3, name="Plain")
        response = self.client.get('/api/products/?tag=sale')
        self.observe('payload', self.assertEqual, response.json()["products"], ["Mug"])

    def test_gift(self):
        sale = Tag.objects.create(name="sale")
        gift = Tag.objects.create(name="gift")
        mug = Product.objects.create(pk=1, name="Mug")
        mug.tags.add(sale, gift)
        Product.objects.create(pk=2, name="Bag").tags.add(gift)
        Product.objects.create(pk=3, name="Plain")
        response = self.client.get('/api/products/?tag=gift')
        self.observe('payload', self.assertEqual, response.json()["products"], ["Mug", "Bag"])

    def test_unknown(self):
        sale = Tag.objects.create(name="sale")
        gift = Tag.objects.create(name="gift")
        mug = Product.objects.create(pk=1, name="Mug")
        mug.tags.add(sale, gift)
        Product.objects.create(pk=2, name="Bag").tags.add(gift)
        Product.objects.create(pk=3, name="Plain")
        response = self.client.get('/api/products/?tag=retired')
        self.observe('payload', self.assertEqual, response.json()["products"], [])

    def test_none(self):
        sale = Tag.objects.create(name="sale")
        gift = Tag.objects.create(name="gift")
        mug = Product.objects.create(pk=1, name="Mug")
        mug.tags.add(sale, gift)
        Product.objects.create(pk=2, name="Bag").tags.add(gift)
        Product.objects.create(pk=3, name="Plain")
        response = self.client.get('/api/products/')
        self.observe('payload', self.assertEqual, response.json()["products"], ["Mug", "Bag", "Plain"])

    def test_repeat(self):
        sale = Tag.objects.create(name="sale")
        gift = Tag.objects.create(name="gift")
        mug = Product.objects.create(pk=1, name="Mug")
        mug.tags.add(sale, gift)
        Product.objects.create(pk=2, name="Bag").tags.add(gift)
        Product.objects.create(pk=3, name="Plain")
        response = self.client.get('/api/products/?tag=gift&tag=gift')
        self.observe('payload', self.assertEqual, response.json()["products"], ["Mug", "Bag"])

