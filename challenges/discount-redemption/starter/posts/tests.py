from django.test import TestCase

from .assertions import ObservedAssertions
from .models import Cart


class BehaviorTests(ObservedAssertions, TestCase):
    def test_retry(self):
        Cart.objects.create(pk=1, total=500)
        self.client.post("/api/carts/1/discount/", {"code": "WELCOME"}, content_type="application/json")
        response = self.client.post("/api/carts/1/discount/", {"code": "WELCOME"}, content_type="application/json")
        self.observe('status', self.assertEqual, response.status_code, 200)
        self.observe('payload', self.assertEqual, response.json()["total"], 400)

    def test_different(self):
        Cart.objects.create(pk=1, total=400, discount="WELCOME")
        response = self.client.post('/api/carts/1/discount/', {'code': 'SPRING'}, content_type="application/json")
        self.observe('status', self.assertEqual, response.status_code, 409)
        self.observe('payload', self.assertEqual, Cart.objects.get(pk=1).total, 400)

    def test_first(self):
        Cart.objects.create(pk=1, total=500)
        response = self.client.post('/api/carts/1/discount/', {'code': 'WELCOME'}, content_type="application/json")
        self.observe('status', self.assertEqual, response.status_code, 200)
        self.observe('payload', self.assertEqual, response.json(), {"total": 400, "discount": "WELCOME"})

    def test_persisted(self):
        Cart.objects.create(pk=1, total=500)
        response = self.client.post('/api/carts/1/discount/', {'code': 'SPRING'}, content_type="application/json")
        self.observe('payload', self.assertEqual, Cart.objects.get(pk=1).discount, "SPRING")

    def test_invalid(self):
        Cart.objects.create(pk=1, total=500)
        response = self.client.post('/api/carts/1/discount/', {'code': 'OLD'}, content_type="application/json")
        self.observe('status', self.assertEqual, response.status_code, 400)
        self.observe('payload', self.assertEqual, Cart.objects.get(pk=1).total, 500)

    def test_zero(self):
        Cart.objects.create(pk=1, total=40)
        response = self.client.post('/api/carts/1/discount/', {'code': 'WELCOME'}, content_type="application/json")
        self.observe('payload', self.assertEqual, Cart.objects.get(pk=1).total, 0)

    def test_reopen(self):
        Cart.objects.create(pk=1, total=400, discount="WELCOME")
        response = self.client.post('/api/carts/1/discount/', {'code': 'WELCOME'}, content_type="application/json")
        self.observe('payload', self.assertEqual, response.json(), {"total": 400, "discount": "WELCOME"})

    def test_missing(self):
        response = self.client.post('/api/carts/1/discount/', {'code': 'WELCOME'}, content_type="application/json")
        self.observe('status', self.assertEqual, response.status_code, 404)

