from django.db import models


class Sale(models.Model):
    region = models.CharField(max_length=30)
    amount = models.PositiveIntegerField()
    paid = models.BooleanField()
