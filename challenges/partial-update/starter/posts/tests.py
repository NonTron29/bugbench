from django.test import TestCase

from .assertions import ObservedAssertions
from .models import Profile


class BehaviorTests(ObservedAssertions, TestCase):
    def test_name(self):
        Profile.objects.create(pk=1, name="Lin", bio="Engineer")
        response = self.client.patch("/api/profiles/1/", {"name":"Lee"}, content_type="application/json")
        self.observe('status', self.assertEqual, response.status_code, 200)
        self.observe('payload', self.assertEqual, Profile.objects.get(pk=1).bio, "Engineer")

    def test_empty(self):
        Profile.objects.create(pk=1, name="Lin", bio="Engineer")
        response = self.client.patch("/api/profiles/1/", {}, content_type="application/json")
        self.observe('status', self.assertEqual, response.status_code, 200)
        self.observe('payload', self.assertEqual, Profile.objects.get(pk=1).bio, "Engineer")

    def test_clear(self):
        Profile.objects.create(pk=1, name="Lin", bio="Engineer")
        response = self.client.patch("/api/profiles/1/", {"bio":""}, content_type="application/json")
        self.observe('status', self.assertEqual, response.status_code, 200)
        self.observe('payload', self.assertEqual, Profile.objects.get(pk=1).bio, "")

    def test_edit(self):
        Profile.objects.create(pk=1, name="Lin", bio="Engineer")
        response = self.client.patch("/api/profiles/1/", {"bio":"Writer"}, content_type="application/json")
        self.observe('status', self.assertEqual, response.status_code, 200)
        self.observe('payload', self.assertEqual, Profile.objects.get(pk=1).bio, "Writer")

    def test_invalid(self):
        Profile.objects.create(pk=1, name="Lin", bio="Engineer")
        response = self.client.patch("/api/profiles/1/", {"name":""}, content_type="application/json")
        self.observe('status', self.assertEqual, response.status_code, 400)
        self.observe('payload', self.assertEqual, Profile.objects.get(pk=1).bio, "Engineer")

