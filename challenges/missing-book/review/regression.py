from django.test import TestCase
from posts.assertions import ObservedAssertions
from posts.models import Book

class RegressionTests(ObservedAssertions, TestCase):

    def test_regression(self):
        self.client.raise_request_exception = False
        Book.objects.create(pk=1, title='Still here')
        response = self.client.get('/api/books/99/')
        self.observe('status', self.assertEqual, response.status_code, 404)
