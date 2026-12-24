from django.db import models


class Product(models.Model):
    name = models.CharField(max_length=120)
    stock = models.PositiveIntegerField()


class Order(models.Model):
    class State(models.TextChoices):
        RESERVED = "reserved"
        SHIPPED = "shipped"
        CANCELLED = "cancelled"

    product = models.ForeignKey(Product, on_delete=models.PROTECT)
    quantity = models.PositiveIntegerField()
    state = models.CharField(max_length=15, choices=State)
