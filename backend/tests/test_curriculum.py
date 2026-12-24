from django.urls import reverse
from rest_framework.test import APITestCase

from practice.challenges import list_challenges, load_challenge
from practice.models import Progress


class CurriculumTests(APITestCase):
    def test_order_categories_and_progression(self):
        challenges = list_challenges()
        library = self.client.get(reverse("challenge-list")).data
        self.assertEqual(library["total"], len(challenges))
        self.assertEqual([entry["slug"] for entry in library["challenges"]],
                         [item.manifest["slug"] for item in challenges])
        for index, challenge in enumerate(challenges):
            slug = challenge.manifest["slug"]
            detail = self.client.get(reverse("challenge-detail", args=[slug])).data
            self.assertTrue(detail["category"])
            next_slug = challenges[index + 1].manifest["slug"] if index + 1 < len(challenges) else None
            self.assertEqual(detail["next_challenge"]["slug"] if detail["next_challenge"] else None, next_slug)

    def test_identical_filenames_keep_drafts_history_and_hints_isolated(self):
        first = "public-feed"
        second = "missing-book"
        personal = "my_tests.py"
        self.client.put(reverse("challenge-draft", args=[first]), {
            "base_revision": 0, "files": {"posts/views.py": "# learner view", personal: "# learner test"},
        }, format="json")
        queued = self.client.post(reverse("challenge-runs", args=[first]),
                                  {"revision": 1, "suite": "custom"}, format="json")
        self.assertEqual(queued.status_code, 202)
        Progress.objects.create(**load_challenge(first).key, hints_seen=2, solution_seen=True)
        detail = self.client.get(reverse("challenge-detail", args=[second])).data
        actual = {file["path"]: file["text"] for file in detail["files"]}
        self.assertEqual(detail["revision"], 0)
        self.assertNotEqual(actual["posts/views.py"], "# learner view")
        self.assertNotEqual(actual[personal], "# learner test")
        self.assertEqual(detail["hints_seen"], 0)
        self.assertFalse(detail["solution_available"])
        self.assertIsNone(detail["latest_run_id"])
        self.assertEqual(self.client.get(reverse("challenge-runs", args=[second])).data["count"], 0)
        self.assertEqual(self.client.get(reverse("challenge-list")).data["continue_slug"], first)
