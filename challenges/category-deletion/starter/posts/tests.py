from django.test import TestCase

from .assertions import ObservedAssertions
from .models import Category, Product


class BehaviorTests(ObservedAssertions, TestCase):
    def test_retains(self):
        category = Category.objects.create(pk=1, name="Seasonal")
        other = Category.objects.create(pk=2, name="Everyday")
        Product.objects.create(pk=1, name="Coat", category=category)
        Product.objects.create(pk=2, name="Mug", category=other)
        response = self.client.delete("/api/categories/1/")
        self.observe('status', self.assertEqual, response.status_code, 204)
        self.observe('payload', self.assertEqual, Product.objects.filter(pk=1).exists(), True)

    def test_clears(self):
        category = Category.objects.create(pk=1, name="Seasonal")
        other = Category.objects.create(pk=2, name="Everyday")
        Product.objects.create(pk=1, name="Coat", category=category)
        Product.objects.create(pk=2, name="Mug", category=other)
        response = self.client.delete("/api/categories/1/")
        self.observe('payload', self.assertEqual, list(Product.objects.filter(pk=1).values_list("category_id", flat=True)), [None])

    def test_removes(self):
        category = Category.objects.create(pk=1, name="Seasonal")
        other = Category.objects.create(pk=2, name="Everyday")
        Product.objects.create(pk=1, name="Coat", category=category)
        Product.objects.create(pk=2, name="Mug", category=other)
        response = self.client.delete("/api/categories/1/")
        self.observe('payload', self.assertEqual, list(Category.objects.values_list("pk", flat=True)), [2])

    def test_other(self):
        category = Category.objects.create(pk=1, name="Seasonal")
        other = Category.objects.create(pk=2, name="Everyday")
        Product.objects.create(pk=1, name="Coat", category=category)
        Product.objects.create(pk=2, name="Mug", category=other)
        response = self.client.delete("/api/categories/1/")
        self.observe('payload', self.assertEqual, Product.objects.get(pk=2).category_id, 2)

    def test_missing(self):
        category = Category.objects.create(pk=1, name="Seasonal")
        other = Category.objects.create(pk=2, name="Everyday")
        Product.objects.create(pk=1, name="Coat", category=category)
        Product.objects.create(pk=2, name="Mug", category=other)
        response = self.client.delete("/api/categories/99/")
        self.observe('status', self.assertEqual, response.status_code, 404)

    def test_get(self):
        category = Category.objects.create(pk=1, name="Seasonal")
        other = Category.objects.create(pk=2, name="Everyday")
        Product.objects.create(pk=1, name="Coat", category=category)
        Product.objects.create(pk=2, name="Mug", category=other)
        response = self.client.get('/api/categories/1/')
        self.observe('status', self.assertEqual, response.status_code, 405)
        self.observe('payload', self.assertEqual, Category.objects.count(), 2)

