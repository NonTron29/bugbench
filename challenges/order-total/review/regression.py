from django.test import TestCase
from posts.assertions import ObservedAssertions
from posts.models import Product

class RegressionTests(ObservedAssertions, TestCase):

    def test_regression(self):
        Product.objects.create(pk=1, name='Screws', price='0.10')
        Product.objects.create(pk=2, name='Washers', price='1.25')
        response = self.client.post('/api/quote/', {'items': [{'id': 1, 'quantity': 3}]}, content_type='application/json')
        self.observe('status', self.assertEqual, response.status_code, 200)
        self.observe('payload', self.assertEqual, response.json()['total'], '0.30')
