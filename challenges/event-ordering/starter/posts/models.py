from django.db import models


class Event(models.Model):
    name = models.CharField(max_length=120)
    starts_at = models.DateTimeField()
