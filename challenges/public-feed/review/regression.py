from datetime import datetime, timezone
from django.test import TestCase
from posts.assertions import ObservedAssertions
from posts.models import Post

class RegressionTests(ObservedAssertions, TestCase):

    def test_regression(self):
        Post.objects.create(title='Work in progress')
        post = Post.objects.create(title='Hello', is_published=True)
        response = self.client.get('/api/posts/')
        self.observe('status', self.assertEqual, response.status_code, 200)
        posts = response.json()['posts']
        self.observe('payload', self.assertEqual, posts, [{'id': post.pk, 'title': 'Hello'}])
        self.observe('count', self.assertEqual, len(posts), 1)
