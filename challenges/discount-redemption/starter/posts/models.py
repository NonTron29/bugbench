from django.db import models


class Cart(models.Model):
    total = models.PositiveIntegerField()
    discount = models.CharField(max_length=20, blank=True)
