from django.test import TestCase

from .assertions import ObservedAssertions
from .models import Sale


class BehaviorTests(ObservedAssertions, TestCase):
    def test_west(self):
        Sale.objects.create(region="West", amount=17, paid=True)
        Sale.objects.create(region="West", amount=11, paid=True)
        Sale.objects.create(region="West", amount=50, paid=False)
        Sale.objects.create(region="East", amount=8, paid=True)
        response = self.client.get('/api/sales/?region=West')
        self.observe('payload', self.assertEqual, response.json()["total"], 28)

    def test_east(self):
        Sale.objects.create(region="West", amount=17, paid=True)
        Sale.objects.create(region="West", amount=11, paid=True)
        Sale.objects.create(region="West", amount=50, paid=False)
        Sale.objects.create(region="East", amount=8, paid=True)
        response = self.client.get('/api/sales/?region=East')
        self.observe('payload', self.assertEqual, response.json()["total"], 8)

    def test_all(self):
        Sale.objects.create(region="West", amount=17, paid=True)
        Sale.objects.create(region="West", amount=11, paid=True)
        Sale.objects.create(region="West", amount=50, paid=False)
        Sale.objects.create(region="East", amount=8, paid=True)
        response = self.client.get('/api/sales/')
        self.observe('payload', self.assertEqual, response.json()["total"], 36)

    def test_empty(self):
        Sale.objects.create(region="West", amount=17, paid=True)
        Sale.objects.create(region="West", amount=11, paid=True)
        Sale.objects.create(region="West", amount=50, paid=False)
        Sale.objects.create(region="East", amount=8, paid=True)
        response = self.client.get('/api/sales/?region=South')
        self.observe('payload', self.assertEqual, response.json()["total"], 0)

    def test_unpaid(self):
        Sale.objects.create(region="South", amount=50, paid=False)
        response = self.client.get('/api/sales/?region=South')
        self.observe('payload', self.assertEqual, response.json()["total"], 0)

    def test_zero(self):
        Sale.objects.create(region="West", amount=0, paid=True)
        response = self.client.get('/api/sales/?region=West')
        self.observe('payload', self.assertEqual, response.json()["total"], 0)

