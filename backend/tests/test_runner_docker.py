import json
import os
import shutil
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import skipUnless

from django.conf import settings
from django.test import SimpleTestCase

from runner.container import LABEL, OUTPUT_LIMIT
from runner.engine import execute_submission


@skipUnless(os.environ.get("BUGBENCH_DOCKER_TESTS") == "1", "Enable with BUGBENCH_DOCKER_TESTS=1")
class DockerExecutionTests(SimpleTestCase):
    def setUp(self):
        self.original_containers = self.containers()
        self.addCleanup(self.assert_container_cleanup)
        challenge = settings.CHALLENGES_DIR / "public-feed"
        with TemporaryDirectory() as folder:
            project = Path(folder) / "fixture"
            shutil.copytree(challenge / "starter", project)
            subprocess.run(
                ["patch", "-p1", "-i", str(challenge / "review" / "reference.diff")],
                cwd=project, check=True, capture_output=True, timeout=5,
            )
            self.reference = (project / "posts" / "views.py").read_text()

    def containers(self):
        return set(subprocess.run(
            ["docker", "ps", "-aq", "--filter", f"label={LABEL}"],
            check=True, capture_output=True, text=True, timeout=10,
        ).stdout.splitlines())

    def assert_container_cleanup(self):
        self.assertEqual(self.containers(), self.original_containers)

    def run_view(self, text):
        return execute_submission("public-feed", 1, {"posts/views.py": text})

    def assert_summary(self, outcome, status, passed):
        self.assertEqual(outcome["status"], status, outcome)
        self.assertEqual(outcome["summary"], {"total": 3, "passed": passed, "failed": 3 - passed})
        self.assertGreater(outcome["duration_ms"], 0)

    def test_starter(self):
        outcome = execute_submission("public-feed", 1, {})
        self.assert_summary(outcome, "failed", 1)
        by_name = {test["name"]: test for test in outcome["tests"]}
        self.assertEqual(by_name["test_orders_newest_first"]["status"], "passed")
        failure = by_name["test_excludes_drafts"]
        self.assertIn("AssertionError", failure["message"])
        self.assertIn("posts/tests.py", [frame["file"] for frame in failure["frames"]])
        self.assertGreaterEqual(failure["duration_ms"], 0)
        status, payload = failure["assertions"]
        self.assertEqual((status["key"], status["status"], status["actual"]), ("status", "passed", 200))
        self.assertEqual((payload["key"], payload["status"]), ("payload", "failed"))
        self.assertEqual([item["title"] for item in payload["expected"]], ["Hello"])
        self.assertEqual({item["title"] for item in payload["actual"]}, {"Hello", "Work in progress"})
        self.assertEqual([entry["key"] for entry in by_name["test_orders_newest_first"]["assertions"]],
                         ["status", "payload", "count"])

    def test_personal_suite_runs_in_docker_independently_of_the_challenge_suite(self):
        text = (
            "from django.test import TestCase\n"
            "class MyTests(TestCase):\n"
            "    def test_feed_is_reachable(self):\n"
            "        self.assertEqual(self.client.get('/api/posts/').status_code, 200)\n"
        )
        own = execute_submission("public-feed", 1, {"my_tests.py": text}, suite="custom")
        self.assertEqual(own["status"], "passed", own)
        self.assertEqual(own["summary"], {"total": 1, "passed": 1, "failed": 0})
        self.assertEqual([test["id"] for test in own["tests"]], ["my_tests.MyTests.test_feed_is_reachable"])
        failing = execute_submission("public-feed", 1, {"my_tests.py": text.replace(", 200)", ", 404)")},
                                     suite="custom")
        self.assertEqual(failing["status"], "failed", failing)
        self.assertIn({"file": "my_tests.py", "line": 4}, failing["tests"][0]["frames"])
        invalid = execute_submission("public-feed", 1, {"my_tests.py": "def broken(\n"}, suite="custom")
        self.assertEqual(invalid["status"], "failed", invalid)
        self.assertIn("SyntaxError", invalid["output"])
        self.assert_summary(execute_submission("public-feed", 1, {}), "failed", 1)

    def test_personal_suite_explains_when_no_tests_were_discovered(self):
        outcome = execute_submission("public-feed", 1, {}, suite="custom")
        self.assertEqual(outcome["status"], "failed", outcome)
        self.assertIn("No personal tests were found", outcome["message"])
        self.assertEqual(outcome["summary"]["total"], 0)

    def test_reference(self):
        self.assert_summary(self.run_view(self.reference), "passed", 3)

    def test_missing_expected_test_fails_even_when_django_exits_successfully(self):
        with TemporaryDirectory() as folder:
            catalog = Path(folder)
            shutil.copytree(settings.CHALLENGES_DIR / "public-feed", catalog / "public-feed")
            path = catalog / "public-feed" / "challenge.json"
            manifest = json.loads(path.read_text())
            manifest["expected_tests"].append("posts.tests.PublicFeedTests.test_missing")
            path.write_text(json.dumps(manifest))
            with self.settings(CHALLENGES_DIR=catalog):
                outcome = self.run_view(self.reference)
        self.assert_summary(outcome, "failed", 3)
        self.assertIn("test_missing", outcome["message"])

    def test_always_empty(self):
        outcome = self.run_view('from django.http import JsonResponse\n\ndef public_feed(request):\n'
                                '    return JsonResponse({"posts": []})\n')
        self.assert_summary(outcome, "failed", 1)
        self.assertEqual([test["name"] for test in outcome["tests"] if test["status"] == "passed"],
                         ["test_only_drafts"])

    def test_syntax_error_preserves_project_frame(self):
        outcome = self.run_view("def broken(\n")
        self.assertEqual(outcome["status"], "failed", outcome)
        self.assertIn("SyntaxError", outcome["output"])
        self.assertFalse(any(case.get("assertions") for case in outcome["tests"]))
        frames = outcome["frames"] + [frame for case in outcome["tests"] for frame in case.get("frames", [])]
        self.assertIn({"file": "posts/views.py", "line": 1}, frames)

    def test_runtime_exception(self):
        outcome = self.run_view('def public_feed(request):\n    raise RuntimeError("fixture exception")\n')
        self.assert_summary(outcome, "failed", 0)
        for case in outcome["tests"]:
            self.assertIn("RuntimeError: fixture exception", case["message"])
            self.assertEqual(case["outcome"], "error")
            self.assertFalse(case.get("assertions"))
            self.assertIn({"file": "posts/views.py", "line": 2}, case["frames"])

    def test_timeout_cleans_up_and_next_attempt_passes(self):
        outcome = self.run_view('print("waiting", flush=True)\nwhile True:\n    pass\n')
        self.assertEqual(outcome["status"], "timed_out", outcome)
        self.assertGreaterEqual(outcome["duration_ms"], 15000)
        self.assertIn("waiting", outcome["output"])
        self.assert_container_cleanup()
        self.assert_summary(self.run_view(self.reference), "passed", 3)

    def test_excessive_output_preserves_test_report(self):
        outcome = self.run_view('print("x" * 200000)\n' + self.reference)
        self.assert_summary(outcome, "passed", 3)
        self.assertTrue(outcome["output_truncated"])
        self.assertTrue(all(case.get("assertions") for case in outcome["tests"]))
        self.assertEqual(len(outcome["output"].encode("utf-8")), OUTPUT_LIMIT)
