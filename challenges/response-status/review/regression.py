from django.test import TestCase
from posts.assertions import ObservedAssertions
from posts.models import Product

class RegressionTests(ObservedAssertions, TestCase):

    def test_regression(self):
        response = self.client.post('/api/products/', {'name': 'Lamp'})
        self.observe('status', self.assertEqual, response.status_code, 201)
        self.observe('payload', self.assertEqual, Product.objects.count(), 1)
