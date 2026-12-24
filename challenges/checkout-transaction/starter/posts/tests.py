from django.test import TestCase

from .assertions import ObservedAssertions
from .models import Product, Order, OrderLine


class BehaviorTests(ObservedAssertions, TestCase):
    def test_rollback_order(self):
        Product.objects.create(pk=1, name="Coat", stock=5)
        Product.objects.create(pk=2, name="Hat", stock=1)
        response = self.client.post('/api/checkout/', {'reference': 'X9', 'items': [{'product': 1, 'quantity': 2}, {'product': 2, 'quantity': 4}]}, content_type="application/json")
        self.observe('status', self.assertEqual, response.status_code, 409)
        self.observe('payload', self.assertEqual, Order.objects.count(), 0)

    def test_rollback_stock(self):
        Product.objects.create(pk=1, name="Coat", stock=5)
        Product.objects.create(pk=2, name="Hat", stock=1)
        response = self.client.post('/api/checkout/', {'reference': 'X9', 'items': [{'product': 1, 'quantity': 2}, {'product': 2, 'quantity': 4}]}, content_type="application/json")
        self.observe('status', self.assertEqual, response.status_code, 409)
        self.observe('payload', self.assertEqual, list(Product.objects.order_by("pk").values_list("stock", flat=True)), [5, 1])

    def test_rollback_lines(self):
        Product.objects.create(pk=1, name="Coat", stock=5)
        Product.objects.create(pk=2, name="Hat", stock=1)
        response = self.client.post('/api/checkout/', {'reference': 'X9', 'items': [{'product': 1, 'quantity': 2}, {'product': 2, 'quantity': 4}]}, content_type="application/json")
        self.observe('payload', self.assertEqual, OrderLine.objects.count(), 0)

    def test_success(self):
        Product.objects.create(pk=1, name="Coat", stock=5)
        Product.objects.create(pk=2, name="Hat", stock=1)
        response = self.client.post('/api/checkout/', {'reference': 'X9', 'items': [{'product': 1, 'quantity': 2}, {'product': 2, 'quantity': 1}]}, content_type="application/json")
        self.observe('status', self.assertEqual, response.status_code, 201)
        self.observe('payload', self.assertEqual, list(OrderLine.objects.order_by("pk").values_list("product_id", "quantity")), [(1, 2), (2, 1)])

    def test_decrement(self):
        Product.objects.create(pk=1, name="Coat", stock=5)
        Product.objects.create(pk=2, name="Hat", stock=1)
        response = self.client.post('/api/checkout/', {'reference': 'X9', 'items': [{'product': 1, 'quantity': 2}, {'product': 2, 'quantity': 1}]}, content_type="application/json")
        self.observe('payload', self.assertEqual, list(Product.objects.order_by("pk").values_list("stock", flat=True)), [3, 0])

    def test_missing(self):
        Product.objects.create(pk=1, name="Coat", stock=5)
        Product.objects.create(pk=2, name="Hat", stock=1)
        response = self.client.post('/api/checkout/', {'reference': 'X9', 'items': [{'product': 99, 'quantity': 1}]}, content_type="application/json")
        self.observe('status', self.assertEqual, response.status_code, 409)
        self.observe('payload', self.assertEqual, Order.objects.count(), 0)

    def test_existing(self):
        Product.objects.create(pk=1, name="Coat", stock=5)
        Product.objects.create(pk=2, name="Hat", stock=1)
        Order.objects.create(reference="X9")
        response = self.client.post('/api/checkout/', {'reference': 'X9', 'items': [{'product': 1, 'quantity': 2}, {'product': 2, 'quantity': 4}]}, content_type="application/json")
        self.observe('payload', self.assertEqual, Order.objects.count(), 1)

    def test_empty(self):
        Product.objects.create(pk=1, name="Coat", stock=5)
        Product.objects.create(pk=2, name="Hat", stock=1)
        response = self.client.post('/api/checkout/', {'reference': 'X9', 'items': []}, content_type="application/json")
        self.observe('status', self.assertEqual, response.status_code, 400)
        self.observe('payload', self.assertEqual, Order.objects.count(), 0)

