from django.test import TestCase
from posts.assertions import ObservedAssertions
from posts.models import Category, Product

class RegressionTests(ObservedAssertions, TestCase):

    def test_regression(self):
        category = Category.objects.create(pk=1, name='Seasonal')
        other = Category.objects.create(pk=2, name='Everyday')
        Product.objects.create(pk=1, name='Coat', category=category)
        Product.objects.create(pk=2, name='Mug', category=other)
        response = self.client.delete('/api/categories/1/')
        self.observe('status', self.assertEqual, response.status_code, 204)
        self.observe('payload', self.assertEqual, Product.objects.filter(pk=1).exists(), True)
