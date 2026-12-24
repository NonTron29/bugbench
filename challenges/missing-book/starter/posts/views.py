from django.http import JsonResponse
from django.shortcuts import get_object_or_404

from .models import Book


def book_detail(request, pk):
    book = Book.objects.get(pk=pk)
    return JsonResponse({"id": book.pk, "title": book.title})
