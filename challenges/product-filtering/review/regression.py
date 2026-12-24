from django.test import TestCase
from posts.assertions import ObservedAssertions
from posts.models import Product

class RegressionTests(ObservedAssertions, TestCase):

    def test_regression(self):
        Product.objects.create(pk=1, name='Pen', category='office', price=5, available=True)
        Product.objects.create(pk=2, name='Notebook', category='office', price=12, available=True)
        Product.objects.create(pk=3, name='Pencil', category='office', price=3, available=False)
        Product.objects.create(pk=4, name='Mug', category='home', price=6, available=True)
        response = self.client.get('/api/products/?category=office&available=true&max_price=6')
        self.observe('payload', self.assertEqual, response.json()['products'], ['Pen'])
