from django.test import TestCase
from django.utils.dateparse import parse_datetime
from posts.assertions import ObservedAssertions
from posts.models import Event

class RegressionTests(ObservedAssertions, TestCase):

    def test_regression(self):
        Event.objects.create(pk=1, name='Late', starts_at=parse_datetime('2030-03-01T12:00:00Z'))
        Event.objects.create(pk=2, name='Early', starts_at=parse_datetime('2030-03-01T08:00:00Z'))
        response = self.client.get('/api/events/')
        self.observe('order', self.assertEqual, response.json()['events'], ['Early', 'Late'])
