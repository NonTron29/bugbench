from django.db import models


class Product(models.Model):
    name = models.CharField(max_length=120)
    stock = models.PositiveIntegerField()


class Order(models.Model):
    reference = models.CharField(max_length=40)


class OrderLine(models.Model):
    order = models.ForeignKey(Order, on_delete=models.CASCADE)
    product = models.ForeignKey(Product, on_delete=models.PROTECT)
    quantity = models.PositiveIntegerField()
