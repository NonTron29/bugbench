from django.test import TestCase
from posts.assertions import ObservedAssertions
from posts.models import Product

class RegressionTests(ObservedAssertions, TestCase):

    def test_regression(self):
        Product.objects.create(pk=1, name='Summit Mug')
        Product.objects.create(pk=2, name='Trail Flask')
        response = self.client.get('/api/products/?q=summit')
        self.observe('names', self.assertEqual, response.json()['products'], ['Summit Mug'])
