from django.test import TestCase

from .assertions import ObservedAssertions
from .models import Product


class BehaviorTests(ObservedAssertions, TestCase):
    def test_create(self):
        response = self.client.post("/api/products/", {"name": "Lamp"})
        self.observe('status', self.assertEqual, response.status_code, 201)
        self.observe('payload', self.assertEqual, Product.objects.count(), 1)

    def test_update(self):
        Product.objects.create(pk=1, name="Lamp")
        response = self.client.put("/api/products/1/", "name=Desk", content_type="application/x-www-form-urlencoded")
        self.observe('status', self.assertEqual, response.status_code, 200)
        self.observe('payload', self.assertEqual, Product.objects.get(pk=1).name, "Desk")

    def test_delete(self):
        Product.objects.create(pk=1, name="Lamp")
        response = self.client.delete("/api/products/1/")
        self.observe('status', self.assertEqual, response.status_code, 204)
        self.observe('body', self.assertEqual, response.content, b"")
        self.observe('rows', self.assertEqual, Product.objects.count(), 0)

    def test_validation(self):
        response = self.client.post("/api/products/", {"name": " "})
        self.observe('status', self.assertEqual, response.status_code, 400)
        self.observe('payload', self.assertEqual, Product.objects.count(), 0)

    def test_missing(self):
        response = self.client.get('/api/products/99/')
        self.observe('status', self.assertEqual, response.status_code, 404)

