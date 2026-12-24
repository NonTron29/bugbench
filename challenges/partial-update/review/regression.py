from django.test import TestCase
from posts.assertions import ObservedAssertions
from posts.models import Profile

class RegressionTests(ObservedAssertions, TestCase):

    def test_regression(self):
        Profile.objects.create(pk=1, name='Lin', bio='Engineer')
        response = self.client.patch('/api/profiles/1/', {'name': 'Lee'}, content_type='application/json')
        self.observe('status', self.assertEqual, response.status_code, 200)
        self.observe('payload', self.assertEqual, Profile.objects.get(pk=1).bio, 'Engineer')
