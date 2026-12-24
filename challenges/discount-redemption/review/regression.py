from django.test import TestCase
from posts.assertions import ObservedAssertions
from posts.models import Cart

class RegressionTests(ObservedAssertions, TestCase):

    def test_regression(self):
        Cart.objects.create(pk=1, total=500)
        self.client.post('/api/carts/1/discount/', {'code': 'WELCOME'}, content_type='application/json')
        response = self.client.post('/api/carts/1/discount/', {'code': 'WELCOME'}, content_type='application/json')
        self.observe('status', self.assertEqual, response.status_code, 200)
        self.observe('payload', self.assertEqual, response.json()['total'], 400)
