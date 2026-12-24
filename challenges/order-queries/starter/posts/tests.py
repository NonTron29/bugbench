from django.test import TestCase

from .assertions import ObservedAssertions
from .models import Customer, Order


class BehaviorTests(ObservedAssertions, TestCase):
    def test_one_query(self):
        customer = Customer.objects.create(name="Casey")
        Order.objects.create(customer=customer, total=9)
        from django.db import connection
        from django.test.utils import CaptureQueriesContext

        with CaptureQueriesContext(connection) as queries:
            response = self.client.get('/api/orders/')
        self.observe('status', self.assertEqual, response.status_code, 200)
        self.observe('queries', self.assertEqual, len(queries), 1)

    def test_many_query(self):
        for pk in range(1, 21):
            customer = Customer.objects.create(name=f"Customer {pk}")
            Order.objects.create(pk=pk, customer=customer, total=pk * 10)
        from django.db import connection
        from django.test.utils import CaptureQueriesContext

        with CaptureQueriesContext(connection) as queries:
            response = self.client.get('/api/orders/')
        self.observe('status', self.assertEqual, response.status_code, 200)
        self.observe('queries', self.assertEqual, len(queries), 1)

    def test_all_rows(self):
        for pk in range(1, 21):
            customer = Customer.objects.create(name=f"Customer {pk}")
            Order.objects.create(pk=pk, customer=customer, total=pk * 10)
        response = self.client.get('/api/orders/')
        self.observe('payload', self.assertEqual, response.json()["orders"], [{"id": pk, "customer": f"Customer {pk}", "total": pk * 10} for pk in range(1, 21)])

    def test_empty(self):
        response = self.client.get('/api/orders/')
        self.observe('payload', self.assertEqual, response.json()["orders"], [])

    def test_shared(self):
        customer = Customer.objects.create(name="Casey")
        Order.objects.create(pk=1, customer=customer, total=9)
        Order.objects.create(pk=2, customer=customer, total=11)
        response = self.client.get('/api/orders/')
        self.observe('payload', self.assertEqual, response.json()["orders"], [{"id": 1, "customer": "Casey", "total": 9}, {"id": 2, "customer": "Casey", "total": 11}])

    def test_no_orders(self):
        Customer.objects.create(name="Unused")
        response = self.client.get('/api/orders/')
        self.observe('payload', self.assertEqual, response.json()["orders"], [])

