from django.db import models


class Profile(models.Model):
    name = models.CharField(max_length=120)
    bio = models.TextField(blank=True)
