from django.test import TestCase

from .assertions import ObservedAssertions
from .models import Product


class BehaviorTests(ObservedAssertions, TestCase):
    def test_single(self):
        Product.objects.create(pk=1, name="Screws", price="0.10")
        Product.objects.create(pk=2, name="Washers", price="1.25")
        response = self.client.post("/api/quote/", {"items": [{'id': 2, 'quantity': 1}]}, content_type="application/json")
        self.observe('status', self.assertEqual, response.status_code, 200)
        self.observe('payload', self.assertEqual, response.json()["total"], '1.25')

    def test_quantity(self):
        Product.objects.create(pk=1, name="Screws", price="0.10")
        Product.objects.create(pk=2, name="Washers", price="1.25")
        response = self.client.post("/api/quote/", {"items": [{'id': 1, 'quantity': 3}]}, content_type="application/json")
        self.observe('status', self.assertEqual, response.status_code, 200)
        self.observe('payload', self.assertEqual, response.json()["total"], '0.30')

    def test_mixed(self):
        Product.objects.create(pk=1, name="Screws", price="0.10")
        Product.objects.create(pk=2, name="Washers", price="1.25")
        response = self.client.post("/api/quote/", {"items": [{'id': 1, 'quantity': 3}, {'id': 2, 'quantity': 2}]}, content_type="application/json")
        self.observe('status', self.assertEqual, response.status_code, 200)
        self.observe('payload', self.assertEqual, response.json()["total"], '2.80')

    def test_empty(self):
        Product.objects.create(pk=1, name="Screws", price="0.10")
        Product.objects.create(pk=2, name="Washers", price="1.25")
        response = self.client.post("/api/quote/", {"items": []}, content_type="application/json")
        self.observe('status', self.assertEqual, response.status_code, 200)
        self.observe('payload', self.assertEqual, response.json()["total"], '0.00')

    def test_unknown(self):
        Product.objects.create(pk=1, name="Screws", price="0.10")
        Product.objects.create(pk=2, name="Washers", price="1.25")
        response = self.client.post("/api/quote/", {"items": [{'id': 99, 'quantity': 1}]}, content_type="application/json")
        self.observe('status', self.assertEqual, response.status_code, 404)

    def test_repeated(self):
        Product.objects.create(pk=1, name="Screws", price="0.10")
        Product.objects.create(pk=2, name="Washers", price="1.25")
        response = self.client.post("/api/quote/", {"items": [{'id': 1, 'quantity': 1}, {'id': 1, 'quantity': 2}]}, content_type="application/json")
        self.observe('status', self.assertEqual, response.status_code, 200)
        self.observe('payload', self.assertEqual, response.json()["total"], '0.30')

