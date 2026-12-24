from django.test import TestCase
from posts.assertions import ObservedAssertions
from posts.models import Article

class RegressionTests(ObservedAssertions, TestCase):

    def test_regression(self):
        Article.objects.create(pk=1, headline='First')
        Article.objects.create(pk=8, headline='Second')
        response = self.client.get('/api/articles/8/')
        self.observe('body', self.assertEqual, response.json(), {'id': 8, 'headline': 'Second'})
