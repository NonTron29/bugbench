from django.test import TestCase
from posts.assertions import ObservedAssertions
from posts.models import Product, Order, OrderLine

class RegressionTests(ObservedAssertions, TestCase):

    def test_regression(self):
        Product.objects.create(pk=1, name='Coat', stock=5)
        Product.objects.create(pk=2, name='Hat', stock=1)
        response = self.client.post('/api/checkout/', {'reference': 'X9', 'items': [{'product': 1, 'quantity': 2}, {'product': 2, 'quantity': 4}]}, content_type='application/json')
        self.observe('status', self.assertEqual, response.status_code, 409)
        self.observe('payload', self.assertEqual, Order.objects.count(), 0)
