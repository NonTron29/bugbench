from django.test import TestCase

from .assertions import ObservedAssertions
from .models import Customer, Order


class BehaviorTests(ObservedAssertions, TestCase):
    def test_one(self):
        customer = Customer.objects.create(name="Kai")
        Order.objects.create(customer=customer, total=10)
        from django.db import connection
        from django.test.utils import CaptureQueriesContext

        with CaptureQueriesContext(connection) as queries:
            response = self.client.get('/api/customers/')
        self.observe('status', self.assertEqual, response.status_code, 200)
        self.observe('queries', self.assertLessEqual, len(queries), 2)

    def test_many(self):
        for pk in range(1, 9):
            customer = Customer.objects.create(pk=pk, name=f"Customer {pk}")
            Order.objects.create(customer=customer, total=pk * 10)
        from django.db import connection
        from django.test.utils import CaptureQueriesContext

        with CaptureQueriesContext(connection) as queries:
            response = self.client.get('/api/customers/')
        self.observe('status', self.assertEqual, response.status_code, 200)
        self.observe('queries', self.assertLessEqual, len(queries), 2)

    def test_payload(self):
        for pk in range(1, 9):
            customer = Customer.objects.create(pk=pk, name=f"Customer {pk}")
            Order.objects.create(customer=customer, total=pk * 10)
        response = self.client.get('/api/customers/')
        self.observe('payload', self.assertEqual, response.json()["customers"], [{"name": f"Customer {pk}", "totals": [pk * 10]} for pk in range(1, 9)])

    def test_empty(self):
        response = self.client.get('/api/customers/')
        self.observe('payload', self.assertEqual, response.json()["customers"], [])

    def test_no_orders(self):
        Customer.objects.create(name="Kai")
        response = self.client.get('/api/customers/')
        self.observe('payload', self.assertEqual, response.json()["customers"], [{"name": "Kai", "totals": []}])

    def test_order(self):
        customer = Customer.objects.create(name="Kai")
        Order.objects.create(pk=2, customer=customer, total=90)
        Order.objects.create(pk=1, customer=customer, total=10)
        response = self.client.get('/api/customers/')
        self.observe('payload', self.assertEqual, response.json()["customers"], [{"name": "Kai", "totals": [10, 90]}])

