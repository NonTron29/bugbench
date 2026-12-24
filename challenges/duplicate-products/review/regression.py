from django.test import TestCase
from posts.assertions import ObservedAssertions
from posts.models import Tag, Product

class RegressionTests(ObservedAssertions, TestCase):

    def test_regression(self):
        sale = Tag.objects.create(name='sale')
        gift = Tag.objects.create(name='gift')
        mug = Product.objects.create(pk=1, name='Mug')
        mug.tags.add(sale, gift)
        Product.objects.create(pk=2, name='Bag').tags.add(gift)
        Product.objects.create(pk=3, name='Plain')
        response = self.client.get('/api/products/?tag=sale&tag=gift')
        self.observe('payload', self.assertEqual, response.json()['products'], ['Mug', 'Bag'])
