from django.test import TestCase

from .assertions import ObservedAssertions
from .models import Profile


class BehaviorTests(ObservedAssertions, TestCase):
    def test_saved(self):
        Profile.objects.create(pk=1, name="Ada", email="ada@example.com")
        response = self.client.post("/api/profiles/1/", {"name": "Ada L."})
        refreshed = self.client.get("/api/profiles/1/")
        self.observe('name', self.assertEqual, refreshed.json()["name"], "Ada L.")

    def test_other(self):
        Profile.objects.create(pk=1, name="Ada", email="ada@example.com")
        Profile.objects.create(pk=2, name="Grace", email="grace@example.com")
        self.client.post("/api/profiles/1/", {"name": "Ada L."})
        self.observe('other', self.assertEqual, Profile.objects.get(pk=2).name, "Grace")

    def test_email(self):
        Profile.objects.create(pk=1, name="Ada", email="ada@example.com")
        response = self.client.post("/api/profiles/1/", {"name": "Ada L."})
        self.observe('email', self.assertEqual, Profile.objects.get(pk=1).email, "ada@example.com")

    def test_missing(self):
        response = self.client.get('/api/profiles/99/')
        self.observe('status', self.assertEqual, response.status_code, 404)

