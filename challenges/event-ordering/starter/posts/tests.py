from django.test import TestCase
from django.utils.dateparse import parse_datetime

from .assertions import ObservedAssertions
from .models import Event


class BehaviorTests(ObservedAssertions, TestCase):
    def test_chronological(self):
        Event.objects.create(pk=1, name='Late', starts_at=parse_datetime('2030-03-01T12:00:00Z'))
        Event.objects.create(pk=2, name='Early', starts_at=parse_datetime('2030-03-01T08:00:00Z'))
        response = self.client.get('/api/events/')
        self.observe('order', self.assertEqual, response.json()["events"], ["Early", "Late"])

    def test_ties(self):
        Event.objects.create(pk=8, name='Second', starts_at=parse_datetime('2030-03-01T08:00:00Z'))
        Event.objects.create(pk=2, name='First', starts_at=parse_datetime('2030-03-01T08:00:00Z'))
        response = self.client.get('/api/events/')
        self.observe('order', self.assertEqual, response.json()["events"], ["First", "Second"])

    def test_single(self):
        Event.objects.create(pk=1, name='Early', starts_at=parse_datetime('2030-03-01T08:00:00Z'))
        response = self.client.get('/api/events/')
        self.observe('events', self.assertEqual, response.json()["events"], ["Early"])

    def test_empty(self):
        response = self.client.get('/api/events/')
        self.observe('events', self.assertEqual, response.json()["events"], [])

