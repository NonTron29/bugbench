import json
import sys
from pathlib import Path
from unittest.mock import patch

from django.core.management import call_command
from django.test import SimpleTestCase

from practice.challenges import load_challenge
from runner.container import DockerError, ProcessResult, capture, create_command, execute_container
from runner.engine import execute_submission
from runner.results import parse_result
from runner.workspace import prepare_workspace


class WorkspaceTests(SimpleTestCase):
    def test_workspace_is_disposable_and_contains_only_the_project(self):
        challenge = load_challenge("public-feed")
        changes = {"posts/views.py": "# temporary\n"}
        with self.assertRaisesRegex(RuntimeError, "test interruption"):
            with prepare_workspace(challenge, changes) as project:
                self.assertEqual((project / "posts/views.py").read_text(), changes["posts/views.py"])
                self.assertTrue((project / "posts/__init__.py").exists())
                self.assertFalse((project / "review").exists())
                raise RuntimeError("test interruption")
        self.assertFalse(project.parent.exists())
        self.assertNotEqual(load_challenge("public-feed").editable_files, changes)

    @patch("runner.engine.execute_container")
    def test_preflight_rejects_invalid_snapshots_without_docker(self, docker):
        for files in (
            {"posts/tests.py": ""}, {"./posts/views.py": ""}, {"../posts/views.py": ""},
            {"posts/views.py": True}, {"posts/views.py": "é" * 65537},
            {"posts/views.py": "\ud800"}, {"command": "echo local"}, [],
        ):
            with self.subTest(paths=list(files)):
                self.assertEqual(execute_submission("public-feed", 1, files)["status"], "failed")
        self.assertEqual(execute_submission("public-feed", 2, {})["status"], "error")
        docker.assert_not_called()


class DockerTransportTests(SimpleTestCase):
    def test_container_command_sets_resource_and_isolation_limits(self):
        command = create_command("test-container", Path("/tmp/test-project"), "blog.settings")
        for flag, value in {
            "--user": "65534:65534", "--network": "none", "--cpus": "1",
            "--memory": "512m", "--memory-swap": "512m", "--pids-limit": "64",
            "--pull": "never", "--log-driver": "none",
        }.items():
            self.assertEqual(command[command.index(flag) + 1], value)
        self.assertIn("--read-only", command)
        self.assertEqual(
            command[command.index("--mount") + 1],
            "type=bind,source=/tmp/test-project,target=/workspace,readonly",
        )
        self.assertEqual(command.count("--mount"), 1)
        self.assertEqual(command[-2:], ["python", "/opt/bugbench/execute_tests.py"])

    def test_capture_bounds_both_streams(self):
        command = [sys.executable, "-c", "import os; os.write(1, b'x'*100000); os.write(2, b'y'*100000)"]
        process = capture(command, 3, 1024, 2048)
        self.assertEqual(process.returncode, 0)
        self.assertEqual(len(process.stdout), 1024)
        self.assertEqual(len(process.stderr), 2048)
        self.assertTrue(process.stdout_truncated)
        self.assertTrue(process.stderr_truncated)

    def test_cleanup_attempted_on_create_failure_and_interrupt(self):
        scenarios = [
            (ProcessResult(1, b"", b"create failed"), DockerError),
            (ProcessResult(0, b"id", b""), KeyboardInterrupt),
        ]
        for created, error in scenarios:
            steps = [created]
            if error is KeyboardInterrupt:
                steps.append(KeyboardInterrupt())
            steps.append(ProcessResult(0, b"", b""))
            with self.subTest(error=error), patch("runner.container.capture", side_effect=steps) as run:
                with self.assertRaises(error):
                    execute_container(Path("/tmp/test-project"), "blog.settings")
                name = run.call_args_list[0].args[0][3]
                self.assertEqual(run.call_args.args[0], ["docker", "rm", "--force", name])


class ResultTests(SimpleTestCase):
    def outcome(self, tests, *, complete=True, child_exit=0):
        report = {"tests": tests, "complete": complete, "issue": None} if tests is not None else None
        envelope = {"report": report, "exit_code": child_exit, "output_truncated": False}
        return parse_result(ProcessResult(0, json.dumps(envelope).encode(), b""), ["sample.test_one"])

    def test_empty_missing_skipped_incomplete_and_duplicate_suites_cannot_pass(self):
        passed = {"id": "sample.test_one", "status": "passed"}
        skipped = {**passed, "status": "skipped"}
        cases = [
            self.outcome(None), self.outcome([]), self.outcome([skipped]),
            self.outcome([passed], complete=False), self.outcome([passed], child_exit=1),
            self.outcome([passed, passed]), self.outcome([{**passed, "id": "other"}]),
        ]
        self.assertTrue(all(case["status"] == "failed" for case in cases))
        self.assertEqual(self.outcome([passed])["status"], "passed")

    def test_malformed_envelope_and_docker_errors_are_infrastructure_errors(self):
        for process in (ProcessResult(0, b"{", b""), ProcessResult(125, b"", b"Docker unavailable")):
            self.assertEqual(parse_result(process, ["sample.test_one"])["status"], "error")

    def test_command_outputs_json_without_using_database(self):
        from io import StringIO

        output = StringIO()
        with patch("practice.management.commands.execute_snapshot.execute_submission") as execute:
            execute.return_value = {"status": "queued-for-test"}
            call_command("execute_snapshot", "public-feed", challenge_version=1, stdout=output)
        self.assertEqual(json.loads(output.getvalue()), {"status": "queued-for-test"})
        execute.assert_called_once_with("public-feed", 1, {})
