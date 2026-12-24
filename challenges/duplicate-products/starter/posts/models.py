from django.db import models


class Tag(models.Model):
    name = models.CharField(max_length=30)


class Product(models.Model):
    name = models.CharField(max_length=120)
    tags = models.ManyToManyField(Tag)
