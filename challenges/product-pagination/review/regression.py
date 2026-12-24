from django.test import TestCase
from posts.assertions import ObservedAssertions
from posts.models import Product

class RegressionTests(ObservedAssertions, TestCase):

    def test_regression(self):
        for pk in range(7, 0, -1):
            Product.objects.create(pk=pk, name=f'Item {pk}')
        response = self.client.get('/api/products/?page=2')
        self.observe('status', self.assertEqual, response.status_code, 200)
        self.observe('payload', self.assertEqual, response.json()['ids'], [4, 5, 6])
