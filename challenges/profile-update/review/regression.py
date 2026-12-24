from django.test import TestCase
from posts.assertions import ObservedAssertions
from posts.models import Profile

class RegressionTests(ObservedAssertions, TestCase):

    def test_regression(self):
        Profile.objects.create(pk=1, name='Ada', email='ada@example.com')
        response = self.client.post('/api/profiles/1/', {'name': 'Ada L.'})
        refreshed = self.client.get('/api/profiles/1/')
        self.observe('name', self.assertEqual, refreshed.json()['name'], 'Ada L.')
