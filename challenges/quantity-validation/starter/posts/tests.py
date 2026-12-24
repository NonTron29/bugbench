from django.test import TestCase

from .assertions import ObservedAssertions
from .models import Product


class BehaviorTests(ObservedAssertions, TestCase):
    def test_positive(self):
        response = self.client.post("/api/quantities/", {"quantity": 3})
        self.observe('status', self.assertEqual, response.status_code, 201)

    def test_zero(self):
        response = self.client.post("/api/quantities/", {"quantity": 0})
        self.observe('status', self.assertEqual, response.status_code, 400)

    def test_negative(self):
        response = self.client.post("/api/quantities/", {"quantity": -2})
        self.observe('status', self.assertEqual, response.status_code, 400)

    def test_text(self):
        response = self.client.post("/api/quantities/", {"quantity": "many"})
        self.observe('status', self.assertEqual, response.status_code, 400)

    def test_missing(self):
        response = self.client.post("/api/quantities/", {})
        self.observe('status', self.assertEqual, response.status_code, 400)

