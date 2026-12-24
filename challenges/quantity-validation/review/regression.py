from django.test import TestCase
from posts.assertions import ObservedAssertions
from posts.models import Product

class RegressionTests(ObservedAssertions, TestCase):

    def test_regression(self):
        response = self.client.post('/api/quantities/', {'quantity': 0})
        self.observe('status', self.assertEqual, response.status_code, 400)
