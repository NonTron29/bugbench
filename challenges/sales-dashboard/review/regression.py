from django.test import TestCase
from posts.assertions import ObservedAssertions
from posts.models import Sale

class RegressionTests(ObservedAssertions, TestCase):

    def test_regression(self):
        Sale.objects.create(region='West', amount=17, paid=True)
        Sale.objects.create(region='West', amount=11, paid=True)
        Sale.objects.create(region='West', amount=50, paid=False)
        Sale.objects.create(region='East', amount=8, paid=True)
        response = self.client.get('/api/sales/?region=West')
        self.observe('payload', self.assertEqual, response.json()['total'], 28)
