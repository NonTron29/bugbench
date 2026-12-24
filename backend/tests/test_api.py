from dataclasses import replace
from unittest.mock import patch
from uuid import uuid4

from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient, APITestCase

from practice.challenges import ChallengeFile, list_challenges, load_challenge
from practice.drafts import MAX_DRAFT_BYTES
from practice.models import Draft, Progress, Run


class PracticeAPITests(APITestCase):
    slug = "public-feed"
    editable = "posts/views.py"

    def setUp(self):
        self.challenge = load_challenge(self.slug)
        self.key = self.challenge.key
        self.library = reverse("challenge-list")
        self.detail = reverse("challenge-detail", args=[self.slug])
        self.draft = reverse("challenge-draft", args=[self.slug])
        self.runs = reverse("challenge-runs", args=[self.slug])
        self.reset = reverse("challenge-reset", args=[self.slug])

    def save(self, revision, text):
        return self.client.put(
            self.draft, {"base_revision": revision, "files": {self.editable: text}}, format="json"
        )

    def queue(self, revision):
        return self.client.post(self.runs, {"revision": revision}, format="json")

    def reset_draft(self, revision):
        return self.client.post(self.reset, {"base_revision": revision}, format="json")

    def test_library_includes_initial_metadata_and_progress(self):
        response = self.client.get(self.library)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["total"], len(list_challenges()))
        self.assertEqual(response.data["solved"], 0)
        entry = next(item for item in response.data["challenges"] if item["slug"] == self.slug)
        self.assertEqual(entry["slug"], self.slug)
        self.assertEqual(entry["title"], self.challenge.manifest["title"])
        self.assertEqual(entry["action"], "Start")
        self.assertEqual(entry["attempt_count"], 0)
        self.assertNotIn("files", entry)

    def test_detail_exposes_only_manifest_files_and_issue(self):
        response = self.client.get(self.detail)
        self.assertEqual(response.status_code, 200)
        detail = response.data
        self.assertEqual(detail["revision"], 0)
        self.assertIsNone(detail["latest_run_id"])
        self.assertEqual(detail["report"], self.challenge.manifest["report"])
        self.assertEqual(set(entry["path"] for entry in detail["files"]), {
            entry["path"] for entry in self.challenge.manifest["files"]
        })
        self.assertEqual([entry["path"] for entry in detail["files"] if entry["editable"]], [self.editable, "my_tests.py"])
        self.assertEqual(detail["custom_test_path"], "my_tests.py")
        self.assertNotIn("hints", detail)
        self.assertNotIn("expected_tests", detail)
        self.assertNotIn("solution", detail)
        self.assertFalse(Draft.objects.exists())

    def test_personal_tests_are_saved_and_snapshotted_only_for_the_personal_suite(self):
        personal = "my_tests.py"
        response = self.client.put(self.draft, {
            "base_revision": 0, "files": {personal: "# personal test"},
        }, format="json")
        revision = response.data["revision"]
        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.client.post(self.runs, {
            "revision": revision, "suite": "posts.tests",
        }, format="json").status_code, 400)
        official = self.queue(revision)
        custom = self.client.post(self.runs, {"revision": revision, "suite": "custom"}, format="json")
        self.assertEqual(custom.status_code, 202)
        self.assertEqual(custom.data["suite"], "custom")
        self.assertNotIn(personal, Run.objects.get(pk=official.data["id"]).snapshot_json)
        self.assertEqual(Run.objects.get(pk=custom.data["id"]).snapshot_json[personal], "# personal test")

        self.assertEqual(self.reset_draft(revision).status_code, 200)
        snapshot = self.client.get(reverse("run-snapshot", args=[custom.data["id"]])).data
        self.assertIn({"path": personal, "text": "# personal test"}, snapshot["files"])
        detail = self.client.get(self.detail).data
        self.assertEqual(str(detail["latest_run_id"]), custom.data["id"])
        self.assertEqual(detail["attempt_count"], 1)
        self.assertEqual(detail["expected_test_count"], 3)
        files = {entry["path"]: entry for entry in detail["files"]}
        self.assertEqual(files[personal]["text"], self.challenge.custom_test.text)
        self.assertFalse(files["posts/tests.py"]["editable"])

    def test_saves_increment_revision_and_preserve_file_text(self):
        text = "  # café\r\n\n"
        save = self.save(0, text)
        self.assertEqual(save.status_code, 200)
        self.assertEqual(save.data["revision"], 1)
        detail = self.client.get(self.detail).data
        self.assertEqual(detail["revision"], 1)
        self.assertEqual(detail["action"], "Resume")
        files = {file["path"]: file["text"] for file in detail["files"]}
        self.assertEqual(files[self.editable], text)
        self.assertEqual(files["posts/tests.py"], next(
            file.text for file in self.challenge.files if file.path == "posts/tests.py"
        ))
        self.assertEqual(self.save(1, "").data["revision"], 2)
        self.assertEqual(Draft.objects.get().files_json, {self.editable: ""})

    def test_can_run_revision_zero_and_lookup_queued_record(self):
        run = self.queue(0)
        self.assertEqual(run.status_code, 202)
        self.assertEqual(run.data["status"], "queued")
        run_url = reverse("run-detail", args=[run.data["id"]])
        fetched = self.client.get(run_url)
        self.assertEqual(fetched.status_code, 200)
        self.assertEqual(fetched.data, run.data)
        self.assertIsNone(fetched.data["result"])
        self.assertIsNone(fetched.data["started_at"])
        self.assertNotIn("snapshot_json", fetched.data)
        self.assertEqual(Run.objects.get().snapshot_json, self.challenge.editable_files)
        self.assertFalse(Draft.objects.exists())
        self.assertEqual(str(self.client.get(self.detail).data["latest_run_id"]), run.data["id"])

    def test_subsequent_saves_and_reset_preserve_the_snapshot_and_progress(self):
        self.save(0, "# submitted")
        run = self.queue(1)
        self.assertEqual(run.status_code, 202)
        passed_at = timezone.now()
        Progress.objects.create(**self.key, first_passed_at=passed_at, hints_seen=2, solution_seen=True)
        self.save(1, "# newer")
        reset = self.reset_draft(2)
        self.assertEqual(reset.status_code, 200)
        self.assertEqual(reset.data["revision"], 3)
        self.assertEqual(Draft.objects.get().files_json, self.challenge.editable_files)
        snapshot = Run.objects.get()
        self.assertEqual(snapshot.revision, 1)
        self.assertEqual(snapshot.snapshot_json, {self.editable: "# submitted"})
        detail = self.client.get(self.detail).data
        self.assertEqual(detail["attempt_count"], 1)
        self.assertEqual(detail["latest_run_id"], snapshot.id)
        self.assertEqual(detail["action"], "Review")
        self.assertEqual(detail["hints_seen"], 2)
        self.assertTrue(detail["solution_seen"])
        self.assertEqual(Progress.objects.get().first_passed_at, passed_at)
        self.assertEqual(self.client.get(self.library).data["solved"], 1)

    def test_latest_run_and_attempt_count_follow_multiple_submissions(self):
        first = self.queue(0)
        self.save(0, "# revised")
        second = self.queue(1)
        detail = self.client.get(self.detail).data
        self.assertEqual(detail["attempt_count"], 2)
        self.assertEqual(str(detail["latest_run_id"]), second.data["id"])
        self.assertNotEqual(first.data["id"], second.data["id"])
        self.assertEqual(Run.objects.get(pk=first.data["id"]).snapshot_json, self.challenge.editable_files)

    def test_progress_and_latest_run_are_scoped_to_manifest_version(self):
        previous = {**self.key, "challenge_version": 2}
        Draft.objects.create(**previous, revision=9, files_json={self.editable: "# old version"})
        Run.objects.create(**previous, revision=9, snapshot_json={})
        Progress.objects.create(**previous, first_passed_at=timezone.now())
        detail = self.client.get(self.detail).data
        self.assertEqual(detail["revision"], 0)
        self.assertEqual(detail["attempt_count"], 0)
        self.assertIsNone(detail["latest_run_id"])
        self.assertEqual(detail["action"], "Start")

    def test_stale_save_run_and_reset_return_current_revision(self):
        self.save(0, "# first")
        for response in (self.save(0, "# stale"), self.queue(0), self.reset_draft(0)):
            self.assertEqual(response.status_code, 409)
            self.assertEqual(response.data["current_revision"], 1)
        self.assertEqual(Draft.objects.get().files_json, {self.editable: "# first"})
        self.assertFalse(Run.objects.exists())

    def test_unauthorized_paths_reject_the_entire_update(self):
        self.save(0, "# original")
        for path in (
            "posts/tests.py", "unknown.py", "posts/../posts/views.py", "./posts/views.py",
            "posts//views.py", "/posts/views.py", r"posts\views.py", "../review/reference.diff",
        ):
            with self.subTest(path=path):
                response = self.client.put(self.draft, {
                    "base_revision": 1, "files": {self.editable: "# would overwrite", path: "# rejected"},
                }, format="json")
                self.assertEqual(response.status_code, 400)
        draft = Draft.objects.get()
        self.assertEqual(draft.revision, 1)
        self.assertEqual(draft.files_json, {self.editable: "# original"})

    def test_rejects_invalid_revision_values_on_all_writes(self):
        for bad_revision in (True, -1, "0", 0.0, None, 2**63):
            with self.subTest(revision=bad_revision):
                self.assertEqual(self.save(bad_revision, "").status_code, 400)
                self.assertEqual(self.queue(bad_revision).status_code, 400)
                self.assertEqual(self.reset_draft(bad_revision).status_code, 400)
        self.assertFalse(Draft.objects.exists())
        self.assertFalse(Run.objects.exists())

    def test_rejects_missing_malformed_and_unexpected_fields(self):
        for payload in ({}, {"base_revision": 0}, {"base_revision": 0, "files": []},
                        {"base_revision": 0, "files": {}}, {"base_revision": 0, "files": None}):
            with self.subTest(payload=payload):
                self.assertEqual(self.client.put(self.draft, payload, format="json").status_code, 400)
        for invalid_text in (True, 1, [], {}, None):
            self.assertEqual(self.save(0, invalid_text).status_code, 400)
        bad_json = self.client.put(self.draft, '{"base_revision":', content_type="application/json")
        self.assertEqual(bad_json.status_code, 400)
        self.assertEqual(self.client.post(self.reset, {}, format="json").status_code, 400)
        self.assertEqual(self.client.post(self.runs, {}, format="json").status_code, 400)
        command = self.client.post(self.runs, {"revision": 0, "test_target": "other"}, format="json")
        self.assertEqual(command.status_code, 400)
        self.assertFalse(Draft.objects.exists())
        self.assertFalse(Run.objects.exists())

    def test_draft_limit_counts_utf8_bytes_and_preserves_last_good_draft(self):
        at_limit = "é" * (MAX_DRAFT_BYTES // 2)
        self.assertEqual(self.save(0, at_limit).status_code, 200)
        self.assertEqual(self.save(1, at_limit + "a").status_code, 400)
        malformed = '{"base_revision":1,"files":{"posts/views.py":"\\ud800"}}'
        response = self.client.put(self.draft, malformed, content_type="application/json")
        self.assertEqual(response.status_code, 400)
        draft = Draft.objects.get()
        self.assertEqual(draft.revision, 1)
        self.assertEqual(draft.files_json[self.editable], at_limit)

    def test_partial_save_keeps_other_files_and_checks_combined_size(self):
        extra = ChallengeFile("posts/helper.py", True, "")
        challenge = replace(self.challenge, files=(*self.challenge.files, extra))
        first = "x" * MAX_DRAFT_BYTES
        with patch("practice.views.load_challenge", return_value=challenge):
            self.assertEqual(self.save(0, first).status_code, 200)
            response = self.client.put(
                self.draft, {"base_revision": 1, "files": {extra.path: "x"}}, format="json"
            )
            self.assertEqual(response.status_code, 400)
            self.assertEqual(self.save(1, "short").status_code, 200)
            response = self.client.put(
                self.draft, {"base_revision": 2, "files": {extra.path: "# helper"}}, format="json"
            )
            self.assertEqual(response.status_code, 200)
        self.assertEqual(Draft.objects.get().files_json, {self.editable: "short", extra.path: "# helper"})

    def test_unknown_challenge_and_run_return_404(self):
        self.assertEqual(self.client.get(reverse("run-detail", args=[uuid4()])).status_code, 404)
        self.assertEqual(self.client.get("/api/runs/invalid/").status_code, 404)
        self.assertEqual(self.client.get("/api/challenges/unknown/").status_code, 404)
        for name, request in (
            ("challenge-draft", self.client.put),
            ("challenge-runs", self.client.post),
            ("challenge-reset", self.client.post),
        ):
            self.assertEqual(request(reverse(name, args=["unknown"]), {}, format="json").status_code, 404)

    def test_anonymous_mutations_enforce_csrf(self):
        client = APIClient(enforce_csrf_checks=True)
        client.get(self.library)
        token = client.cookies["csrftoken"].value
        payload = {"base_revision": 0, "files": {self.editable: "# text"}}
        self.assertEqual(client.put(self.draft, payload, format="json").status_code, 403)
        self.assertEqual(client.post(self.runs, {"revision": 0}, format="json").status_code, 403)
        self.assertEqual(client.post(self.reset, {"base_revision": 0}, format="json").status_code, 403)
        foreign = client.put(
            self.draft, payload, format="json", HTTP_X_CSRFTOKEN=token, HTTP_ORIGIN="http://example.com"
        )
        self.assertEqual(foreign.status_code, 403)
        self.assertEqual(client.put(self.draft, payload, format="json", HTTP_X_CSRFTOKEN=token).status_code, 200)
