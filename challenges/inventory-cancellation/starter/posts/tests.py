from django.test import TestCase

from .assertions import ObservedAssertions
from .models import Product, Order


class BehaviorTests(ObservedAssertions, TestCase):
    def test_replay(self):
        Product.objects.create(pk=1, name="Lamp", stock=5)
        Order.objects.create(pk=1, product_id=1, quantity=3, state="reserved")
        self.client.post("/api/orders/1/cancel/")
        response = self.client.post("/api/orders/1/cancel/")
        self.observe('status', self.assertEqual, response.status_code, 200)
        self.observe('payload', self.assertEqual, Product.objects.get(pk=1).stock, 8)

    def test_first(self):
        Product.objects.create(pk=1, name="Lamp", stock=5)
        Order.objects.create(pk=1, product_id=1, quantity=3, state="reserved")
        response = self.client.post('/api/orders/1/cancel/', {}, content_type="application/json")
        self.observe('status', self.assertEqual, response.status_code, 200)
        self.observe('payload', self.assertEqual, Product.objects.get(pk=1).stock, 8)

    def test_state(self):
        Product.objects.create(pk=1, name="Lamp", stock=5)
        Order.objects.create(pk=1, product_id=1, quantity=3, state="reserved")
        response = self.client.post('/api/orders/1/cancel/', {}, content_type="application/json")
        self.observe('payload', self.assertEqual, Order.objects.get(pk=1).state, "cancelled")

    def test_preexisting(self):
        Product.objects.create(pk=1, name="Lamp", stock=8)
        Order.objects.create(pk=1, product_id=1, quantity=3, state="cancelled")
        response = self.client.post('/api/orders/1/cancel/', {}, content_type="application/json")
        self.observe('status', self.assertEqual, response.status_code, 200)
        self.observe('payload', self.assertEqual, Product.objects.get(pk=1).stock, 8)

    def test_shipped(self):
        Product.objects.create(pk=1, name="Lamp", stock=5)
        Order.objects.create(pk=1, product_id=1, quantity=3, state="shipped")
        response = self.client.post('/api/orders/1/cancel/', {}, content_type="application/json")
        self.observe('status', self.assertEqual, response.status_code, 409)
        self.observe('payload', self.assertEqual, Product.objects.get(pk=1).stock, 5)

    def test_other_product(self):
        Product.objects.create(pk=1, name="Lamp", stock=5)
        Order.objects.create(pk=1, product_id=1, quantity=3, state="reserved")
        Product.objects.create(pk=2, name="Shade", stock=12)
        response = self.client.post('/api/orders/1/cancel/', {}, content_type="application/json")
        self.observe('payload', self.assertEqual, Product.objects.get(pk=2).stock, 12)

    def test_other_order(self):
        Product.objects.create(pk=1, name="Lamp", stock=5)
        Order.objects.create(pk=1, product_id=1, quantity=3, state="reserved")
        Order.objects.create(pk=2, product_id=1, quantity=2, state="reserved")
        response = self.client.post('/api/orders/1/cancel/', {}, content_type="application/json")
        self.observe('payload', self.assertEqual, Order.objects.get(pk=2).state, "reserved")

    def test_missing(self):
        response = self.client.post('/api/orders/1/cancel/', {}, content_type="application/json")
        self.observe('status', self.assertEqual, response.status_code, 404)

