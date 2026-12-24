from django.test import TestCase
from posts.assertions import ObservedAssertions
from posts.models import Product, Order

class RegressionTests(ObservedAssertions, TestCase):

    def test_regression(self):
        Product.objects.create(pk=1, name='Lamp', stock=5)
        Order.objects.create(pk=1, product_id=1, quantity=3, state='reserved')
        self.client.post('/api/orders/1/cancel/')
        response = self.client.post('/api/orders/1/cancel/')
        self.observe('status', self.assertEqual, response.status_code, 200)
        self.observe('payload', self.assertEqual, Product.objects.get(pk=1).stock, 8)
