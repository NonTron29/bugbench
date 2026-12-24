from django.test import TestCase
from posts.assertions import ObservedAssertions
from posts.models import Customer, Order

class RegressionTests(ObservedAssertions, TestCase):

    def test_regression(self):
        for pk in range(1, 9):
            customer = Customer.objects.create(pk=pk, name=f'Customer {pk}')
            Order.objects.create(customer=customer, total=pk * 10)
        from django.db import connection
        from django.test.utils import CaptureQueriesContext
        with CaptureQueriesContext(connection) as queries:
            response = self.client.get('/api/customers/')
        self.observe('status', self.assertEqual, response.status_code, 200)
        self.observe('queries', self.assertLessEqual, len(queries), 2)
