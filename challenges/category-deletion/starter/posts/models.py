from django.db import models


class Category(models.Model):
    name = models.CharField(max_length=120)


class Product(models.Model):
    name = models.CharField(max_length=120)
    category = models.ForeignKey(Category, null=True, on_delete=models.CASCADE)
