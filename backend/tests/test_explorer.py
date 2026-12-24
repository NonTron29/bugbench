import json
import runpy
import unittest
from copy import deepcopy

from django.conf import settings
from django.core.exceptions import ImproperlyConfigured
from django.test import SimpleTestCase, TestCase
from rest_framework.test import APIClient

from practice.challenges import load_challenge
from practice.models import Run
from practice.test_explorer import describe, load_test_explorer
from runner.container import ProcessResult
from runner.results import parse_result


class TestDefinitionsTests(SimpleTestCase):
    def setUp(self):
        self.challenge = load_challenge("public-feed")
        self.path = settings.CHALLENGES_DIR / "public-feed"
        self.content = json.loads((self.path / "tests.json").read_text())

    def test_api_exposes_only_approved_definitions_and_ast_source_ranges(self):
        response = APIClient().get("/api/challenges/public-feed/tests/?version=1")
        self.assertEqual(response.status_code, 200)
        definitions = response.json()["tests"]
        self.assertEqual([entry["id"] for entry in definitions], self.challenge.manifest["expected_tests"])
        definition = definitions[0]
        location = definition["source"]
        lines = (self.path / "starter" / location["file"]).read_text().splitlines()
        self.assertIn("def test_excludes_drafts(", lines[location["line"] - 1])
        self.assertIn('"count"', lines[location["endLine"] - 1])
        self.assertEqual(definition["assertions"][1]["type"], "assertEqual")
        self.assertIn('self.observe("payload"', lines[definition["assertions"][1]["line"] - 1])
        self.assertEqual(definition["related"][0]["file"], "posts/models.py")
        self.assertEqual(definition["fixtures"][0]["rows"][0][2], False)
        self.assertNotIn("reference.diff", response.content.decode())
        self.assertNotIn("review/", response.content.decode())
        self.assertNotIn("is_published=True).order_by", response.content.decode())
        self.assertEqual(APIClient().get("/api/challenges/public-feed/tests/?version=2").status_code, 404)

    def test_rejects_missing_duplicate_unknown_ids_and_bad_references(self):
        for edit, error in (
            (lambda content: content.pop(), "Missing metadata"),
            (lambda content: content.append(content[0]), "duplicate test"),
            (lambda content: content[0].update(id="posts.tests.PublicFeedTests.test_bad"), "Unknown"),
            (lambda content: content[0]["related"][0].update(file="../review/reference.diff"), "learner-visible"),
            (lambda content: content[0]["related"][0].update(symbol="Missing"), "Missing or ambiguous"),
            (lambda content: content[0]["fixtures"][0]["rows"].append([{"private": 12}]), "fixture row"),
            (lambda content: content[0]["act"].update(headers={"Authorization": "token"}), "public Accept"),
            (lambda content: content[0]["assertions"][0].update(key="unknown"), "assertion key"),
        ):
            with self.subTest(error=error):
                content = deepcopy(self.content)
                edit(content)
                with self.assertRaisesRegex(ValueError, error):
                    describe(self.challenge, content)

    def test_rejects_a_manifest_with_an_unresolved_or_invalid_test_identifier(self):
        for test_id, error in (
            ("posts.tests.PublicFeedTests.test_fake", "Missing or ambiguous"),
            ("posts.tests.PublicFeedTests.test-invalid", "Invalid unittest identifier"),
        ):
            with self.subTest(test_id=test_id):
                self.challenge.manifest["expected_tests"][0] = test_id
                self.content[0]["id"] = test_id
                with self.assertRaisesRegex(ValueError, error):
                    describe(self.challenge, self.content)

    def test_missing_metadata_has_an_authoring_error(self):
        from unittest.mock import patch

        with patch("practice.test_explorer.read_file", side_effect=FileNotFoundError("tests.json")):
            with self.assertRaisesRegex(ImproperlyConfigured, "public-feed: tests.json"):
                load_test_explorer(self.challenge)


class AssertionEvidenceTests(SimpleTestCase):
    def setUp(self):
        fixture = settings.CHALLENGES_DIR / "public-feed/starter/posts/assertions.py"
        mixin = runpy.run_path(str(fixture))["ObservedAssertions"]

        class Instrumented(mixin, unittest.TestCase):
            pass

        self.test = Instrumented()

    def test_records_expected_actual_and_failure_without_reaching_next_assertion(self):
        with self.assertRaises(AssertionError):
            self.test.observe("first", self.test.assertEqual, [{"draft": True}], [])
            self.test.observe("later", self.test.assertEqual, 1, 1)
        [entry] = self.test._bugbench_assertions
        self.assertEqual(entry["key"], "first")
        self.assertEqual(entry["actual"], [{"draft": True}])
        self.assertEqual(entry["expected"], [])
        self.assertEqual(entry["status"], "failed")
        self.assertGreater(entry["line"], 0)

    def test_unsupported_and_unserializable_values_preserve_assertion_behavior(self):
        class NoInspection:
            def __repr__(self):
                raise AssertionError("Telemetry must never call repr")

        value = NoInspection()
        self.test.observe("unsupported", self.test.assertIs, value, value)
        self.assertFalse(hasattr(self.test, "_bugbench_assertions"))
        self.test.observe("bounded", self.test.assertEqual, value, value)
        self.test.observe("too_big", self.test.assertEqual, "x" * 2000, "x" * 2000)
        with self.test.observe_context("raises", self.test.assertRaises, ValueError) as captured:
            raise ValueError("original")
        self.assertEqual(str(captured.exception), "original")
        bounded, too_big, raises = self.test._bugbench_assertions
        for entry in (bounded, too_big):
            self.assertNotIn("actual", entry)
            self.assertNotIn("expected", entry)
            self.assertEqual(entry["status"], "passed")
        self.assertEqual(raises["expected"], "ValueError")
        self.assertEqual(raises["status"], "passed")

    def test_optional_invalid_evidence_is_discarded_without_influencing_grade(self):
        test_id = "posts.tests.Example.test_one"
        assertion = {"key": "one", "type": "assertEqual", "file": "posts/tests.py",
                     "line": 12, "status": "failed", "actual": None, "expected": 1}
        bad = {**assertion, "file": "../review/reference.diff"}
        unicode = {**assertion, "key": "unicode", "actual": "\ud800"}
        envelope = {"exit_code": 0, "report": {"complete": True, "tests": [
            {"id": test_id, "status": "passed", "assertions": [assertion, bad, unicode],
             "duration_ms": 1.25},
        ]}}
        run = parse_result(ProcessResult(0, json.dumps(envelope).encode(), b""), [test_id])
        self.assertEqual(run["status"], "passed")
        [test] = run["tests"]
        self.assertEqual(test["assertions"][0], assertion)
        self.assertEqual(len(test["assertions"]), 2)
        self.assertNotIn("actual", test["assertions"][1])
        self.assertEqual(test["duration_ms"], 1.25)


class HistoricalEvidenceTests(TestCase):
    def test_legacy_run_is_returned_without_inventing_assertions(self):
        old = {"tests": [{"id": "posts.tests.PublicFeedTests.test_only_drafts",
                          "name": "test_only_drafts", "status": "failed", "message": "AssertionError: mismatch"}]}
        run = Run.objects.create(challenge_slug="public-feed", challenge_version=1, revision=0,
                                 snapshot_json={}, status=Run.Status.FAILED, result_json=old)
        response = APIClient().get(f"/api/runs/{run.pk}/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["result"], old)
