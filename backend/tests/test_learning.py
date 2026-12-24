from datetime import timedelta
from pathlib import Path
import json
import shutil
from tempfile import TemporaryDirectory

from django.conf import settings
from django.core.exceptions import ImproperlyConfigured
from django.test import SimpleTestCase
from django.utils import timezone
from rest_framework.test import APITestCase

from practice.challenges import load_challenge
from practice.learning import hint_cards, solution_content
from practice.models import Draft, Progress, Run
from practice.run_queue import finish_run


BASE = "/api/challenges/public-feed/"
EDIT = "posts/views.py"
KEY = {"challenge_slug": "public-feed", "challenge_version": 1}


def result(passed, duration=250):
    return {"summary": {"passed": passed, "total": 3, "failed": 3 - passed}, "duration_ms": duration}


class LearningTests(APITestCase):
    def test_hints_are_incremental_persisted_and_duplicate_safe(self):
        endpoint = BASE + "hint/"
        self.assertEqual(self.client.get(endpoint).data, {"total": 3, "hints": []})
        self.assertEqual(self.client.post(endpoint, {"level": 0}, format="json").status_code, 400)
        self.assertEqual(self.client.post(endpoint, {"level": 2}, format="json").status_code, 409)
        self.assertFalse(Progress.objects.exists())
        first = self.client.post(endpoint, {"level": 1}, format="json").data
        self.assertEqual([hint["level"] for hint in first["hints"]], [1])
        self.assertEqual(self.client.post(endpoint, {"level": 1}, format="json").data, first)
        self.assertEqual(self.client.get(endpoint).data, first)
        for level in (2, 3):
            response = self.client.post(endpoint, {"level": level}, format="json")
            self.assertEqual(response.status_code, 200)
            self.assertEqual(len(response.data["hints"]), level)
        self.assertEqual(Progress.objects.get(**KEY).hints_seen, 3)
        self.assertEqual(self.client.post(BASE + "solution/", {}, format="json").status_code, 403)

    def test_explicit_solution_preserves_draft_attempts_and_completion(self):
        Draft.objects.create(**KEY, files_json={EDIT: "local"}, revision=2)
        run = Run.objects.create(**KEY, snapshot_json={EDIT: "submitted"}, revision=1)
        self.assertEqual(self.client.get(BASE + "reflection/").status_code, 403)
        self.assertEqual(self.client.post(BASE + "solution/", {}, format="json").status_code, 403)
        unlocked = self.client.post(BASE + "solution/", {"confirmed": True}, format="json")
        self.assertEqual(unlocked.status_code, 200)
        self.assertIn("## Root Cause", unlocked.data["markdown"])
        self.assertIn("filter(is_published=True)", unlocked.data["files"][0]["text"])
        self.assertNotIn("answer", unlocked.data)
        self.assertEqual(self.client.post(BASE + "solution/", {}, format="json").data, unlocked.data)
        self.assertIn("Every row", self.client.get(BASE + "reflection/").data["answer"])
        progress = Progress.objects.get(**KEY)
        self.assertTrue(progress.solution_seen)
        self.assertIsNone(progress.first_passed_at)
        self.assertEqual(self.client.get(BASE).data["status"], "in_progress")
        self.assertEqual(Draft.objects.get(**KEY).files_json, {EDIT: "local"})
        self.assertEqual(list(Run.objects.filter(**KEY).values_list("pk", flat=True)), [run.pk])

    def test_protected_content_is_excluded_from_normal_and_starter_responses(self):
        detail = self.client.get(BASE).data
        self.assertNotIn("hints", detail)
        self.assertNotIn("markdown", detail)
        self.assertFalse(detail["solution_available"])
        self.assertFalse(any(file["path"].startswith("review/") for file in detail["files"]))
        starter = self.client.get(BASE + "starter/").data
        self.assertEqual([file["path"] for file in starter["files"]], [EDIT])
        self.assertNotIn("filter(is_published=True)", starter["files"][0]["text"])

    def test_history_uses_newest_first_pages_and_lightweight_summaries(self):
        for index in range(12):
            run = Run.objects.create(**KEY, revision=index, snapshot_json={EDIT: "source"},
                                     result_json=result(1), status=Run.Status.FAILED)
            Run.objects.filter(pk=run.pk).update(created_at=timezone.now() + timedelta(seconds=index))
        Run.objects.create(**{**KEY, "challenge_version": 2}, revision=0, snapshot_json={})
        first = self.client.get(BASE + "runs/").data
        self.assertEqual(first["count"], 12)
        self.assertEqual(first["next"], 2)
        self.assertEqual([row["attempt"] for row in first["results"]], list(range(12, 2, -1)))
        self.assertEqual(first["results"][0]["revision"], 11)
        self.assertEqual(first["results"][0]["passed"], 1)
        self.assertNotIn("snapshot_json", first["results"][0])
        self.assertNotIn("result", first["results"][0])
        second = self.client.get(BASE + "runs/?page=2").data
        self.assertEqual([row["attempt"] for row in second["results"]], [2, 1])
        self.assertIsNone(second["next"])
        self.assertEqual(second["previous"], 1)
        self.assertEqual(self.client.get(BASE + "runs/?page=3").status_code, 404)

    def test_historical_snapshot_only_serves_visible_editable_files(self):
        Draft.objects.create(**KEY, files_json={EDIT: "new"}, revision=2)
        run = Run.objects.create(**KEY, revision=1, snapshot_json={
            EDIT: "previous", "review/explanation.md": "protected", "blog/settings.py": "internal",
        })
        run_url = f"/api/runs/{run.pk}/"
        self.assertNotIn("files", self.client.get(run_url).data)
        entries = self.client.get(run_url + "snapshot/").data["files"]
        self.assertEqual(entries, [{"path": EDIT, "text": "previous"}])
        self.assertEqual(Draft.objects.get(**KEY).files_json[EDIT], "new")
        Run.objects.filter(pk=run.pk).update(challenge_version=2)
        self.assertEqual(self.client.get(run_url + "snapshot/").status_code, 404)

    def test_progress_derives_best_and_retains_pass_after_reset_and_later_failure(self):
        winning = Run.objects.create(**KEY, snapshot_json={}, revision=0, status=Run.Status.RUNNING)
        finish_run(winning, {**result(3), "status": Run.Status.PASSED})
        first = Progress.objects.get(**KEY).first_passed_at
        failed = Run.objects.create(**KEY, snapshot_json={}, revision=0, status=Run.Status.RUNNING)
        finish_run(failed, {**result(1, duration=None), "status": Run.Status.FAILED})
        self.assertEqual(self.client.post(BASE + "reset/", {"base_revision": 0}, format="json").status_code, 200)
        Run.objects.create(**{**KEY, "challenge_version": 2}, snapshot_json={}, revision=0)
        detail = self.client.get(BASE).data
        self.assertEqual(detail["status"], "solved")
        self.assertEqual(detail["attempt_count"], 2)
        self.assertEqual(detail["successful_attempt_count"], 1)
        self.assertEqual(detail["best_passed"], 3)
        self.assertEqual(detail["latest_attempt"]["id"], failed.pk)
        self.assertEqual(detail["first_passed_at"], first)
        self.assertFalse(detail["solution_seen"])
        self.assertTrue(detail["solution_available"])
        self.assertIsNone(self.client.get(BASE + "runs/").data["results"][0]["duration_ms"])
        self.assertEqual(self.client.post(BASE + "solution/", {}, format="json").status_code, 200)
        self.assertTrue(Progress.objects.get(**KEY).solution_seen)
        self.assertEqual(Progress.objects.get(**KEY).first_passed_at, first)

    def test_learning_progress_is_scoped_to_the_current_manifest_version(self):
        Progress.objects.create(**{**KEY, "challenge_version": 2}, solution_seen=True, hints_seen=3,
                                first_passed_at=timezone.now())
        self.assertEqual(self.client.get(BASE + "hint/").data["hints"], [])
        self.assertEqual(self.client.post(BASE + "solution/", {}, format="json").status_code, 403)


class AuthoringTests(SimpleTestCase):
    def setUp(self):
        path = Path(self.enterContext(TemporaryDirectory()))
        shutil.copytree(settings.CHALLENGES_DIR / "public-feed", path / "public-feed")
        self.root = path / "public-feed"
        self.enterContext(self.settings(CHALLENGES_DIR=path))

    def test_rejects_missing_content(self):
        (self.root / "review/reflection.json").unlink()
        with self.assertRaises(ImproperlyConfigured):
            solution_content(load_challenge("public-feed"))

    def test_rejects_misordered_hints(self):
        file = self.root / "review/hints.json"
        values = json.loads(file.read_text())
        file.write_text(json.dumps(values[::-1]))
        with self.assertRaises(ImproperlyConfigured):
            hint_cards(load_challenge("public-feed"))

    def test_rejects_unauthorized_reference_paths(self):
        file = self.root / "review/reference.diff"
        file.write_text(file.read_text().replace("posts/views.py", "posts/tests.py"))
        with self.assertRaises(ImproperlyConfigured):
            solution_content(load_challenge("public-feed"))

    def test_rejects_invalid_manifest_metadata(self):
        file = self.root / "challenge.json"
        data = json.loads(file.read_text())
        data["estimated_minutes"] = False
        file.write_text(json.dumps(data))
        with self.assertRaises(ImproperlyConfigured):
            load_challenge("public-feed")
