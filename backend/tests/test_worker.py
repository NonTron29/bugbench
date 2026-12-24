import sqlite3
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from threading import Barrier, Event
from unittest.mock import Mock, patch

from django.core.management import call_command
from django.core.management.base import CommandError
from django.db import OperationalError, connections
from django.test import TestCase, TransactionTestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient

from practice.challenges import load_challenge
from practice.models import Progress, Run
from practice.run_queue import claim_next_run, finish_run, retry_locked
from practice.worker import consume_queue, execute_job
from runner.container import DockerError, ProcessResult, remove_queue_containers
from runner.results import result


CHALLENGE = "public-feed"
PATH = "posts/views.py"
SCOPE = "local-test-scope"


def outcome(status, *, incomplete=False):
    ids = load_challenge(CHALLENGE).manifest["expected_tests"]
    if incomplete:
        ids = ids[:-1]
    tests = [
        {"id": test_id, "name": test_id.rsplit(".", 1)[-1], "status": "passed"}
        for test_id in ids
    ] if status == Run.Status.PASSED else []
    data = result(status, tests=tests, message=None if tests else "Execution detail")
    data["duration_ms"] = 31
    return data


class WorkerTests(TestCase):
    def setUp(self):
        self.emit = Mock()
        self.stop = Event()
        self.enterContext(patch("practice.worker.reconcile_resources", return_value=True))
        self.engine = self.enterContext(patch("practice.worker.execute_submission"))
        self.engine.return_value = outcome(Run.Status.PASSED)
        self.client = APIClient()

    def enqueue(self, revision=0):
        response = self.client.post(
            reverse("challenge-runs", args=[CHALLENGE]), {"revision": revision}, format="json"
        )
        self.assertEqual(response.status_code, 202)
        self.assertEqual(response.data["status"], "queued")
        self.assertIsNone(response.data["result"])
        return Run.objects.get(pk=response.data["id"])

    def consume(self, *, once=True, stop=None):
        consume_queue(SCOPE, once=once, poll_interval=0.05, stop=stop or self.stop, emit=self.emit)

    def test_fifo_and_once_process_only_oldest_queued_job(self):
        newest = self.enqueue()
        oldest = self.enqueue()
        Run.objects.filter(pk=oldest.pk).update(created_at=timezone.now() - timedelta(minutes=1))
        self.consume()
        oldest.refresh_from_db()
        newest.refresh_from_db()
        self.assertEqual(oldest.status, Run.Status.PASSED)
        self.assertEqual(newest.status, Run.Status.QUEUED)
        self.engine.assert_called_once()

    def test_running_job_can_be_polled_and_uses_original_snapshot_after_save_and_reset(self):
        saved = self.client.put(reverse("challenge-draft", args=[CHALLENGE]), {
            "base_revision": 0, "files": {PATH: "# submitted"},
        }, format="json")
        run = self.enqueue(saved.data["revision"])
        edit = self.client.put(reverse("challenge-draft", args=[CHALLENGE]), {
            "base_revision": 1, "files": {PATH: "# edited"},
        }, format="json")
        reset = self.client.post(reverse("challenge-reset", args=[CHALLENGE]), {
            "base_revision": edit.data["revision"],
        }, format="json")
        self.assertEqual(reset.status_code, 200)

        def execute(slug, version, snapshot, *, queue_scope, suite):
            response = self.client.get(reverse("run-detail", args=[run.pk]))
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.data["status"], "running")
            self.assertEqual(response.data["revision"], 1)
            self.assertIsNotNone(response.data["started_at"])
            self.assertIsNone(response.data["finished_at"])
            self.assertEqual(snapshot, {PATH: "# submitted"})
            self.assertEqual(queue_scope, SCOPE)
            self.assertEqual(suite, Run.Suite.CHALLENGE)
            return outcome(Run.Status.PASSED)

        self.engine.side_effect = execute
        self.consume()
        run.refresh_from_db()
        response = self.client.get(reverse("run-detail", args=[run.pk]))
        self.assertEqual(response.data["result"]["summary"]["passed"], 3)
        self.assertEqual(response.data["duration_ms"], 31)
        self.assertTrue(run.created_at <= run.started_at <= run.finished_at)
        self.assertEqual(run.snapshot_json, {PATH: "# submitted"})
        self.assertEqual(Progress.objects.get().first_passed_at, run.finished_at)

    def test_passing_personal_tests_do_not_award_challenge_progress(self):
        run = Run.objects.create(
            **load_challenge(CHALLENGE).key, revision=0, snapshot_json={}, suite=Run.Suite.CUSTOM
        )
        self.engine.return_value = {
            **result("passed", tests=[{"id": "my_tests.MyTests.test_example",
                                      "name": "test_example", "status": "passed"}]),
            "duration_ms": 10,
        }
        self.consume()
        run.refresh_from_db()
        self.assertEqual(run.status, Run.Status.PASSED)
        self.assertFalse(Progress.objects.exists())
        detail = self.client.get(reverse("challenge-detail", args=[CHALLENGE])).data
        self.assertIsNone(detail["best_passed"])
        self.assertFalse(detail["solution_available"])
        self.assertEqual(detail["attempt_count"], 0)

    def test_terminal_outcomes_survive_repeated_worker_starts_and_first_pass_is_preserved(self):
        statuses = [Run.Status.FAILED, Run.Status.TIMED_OUT, Run.Status.ERROR, Run.Status.PASSED, Run.Status.PASSED]
        first_passed_at = None
        for status in statuses:
            run = self.enqueue()
            self.engine.return_value = outcome(status)
            self.consume()
            run.refresh_from_db()
            self.assertEqual(run.status, status)
            self.assertIsNotNone(run.finished_at)
            if status == Run.Status.PASSED:
                first_passed_at = first_passed_at or run.finished_at
                self.assertEqual(Progress.objects.get().first_passed_at, first_passed_at)
            else:
                self.assertFalse(Progress.objects.exists())
            self.assertFalse(finish_run(run, outcome(Run.Status.FAILED)))
        self.consume()
        self.assertEqual(self.engine.call_count, len(statuses))
        self.assertEqual(Run.objects.count(), len(statuses))

    def test_recovery_marks_interrupted_run_error_without_reexecuting_it(self):
        interrupted = self.enqueue()
        self.assertEqual(claim_next_run().pk, interrupted.pk)
        next_run = self.enqueue()
        self.consume()
        interrupted.refresh_from_db()
        next_run.refresh_from_db()
        self.assertEqual(interrupted.status, Run.Status.ERROR)
        self.assertIn("worker stopped", interrupted.result_json["message"])
        self.assertIsNone(interrupted.result_json["duration_ms"])
        self.assertEqual(next_run.status, Run.Status.PASSED)
        self.engine.assert_called_once()

    def test_worker_recovers_from_unexpected_exception_and_invalid_results(self):
        runs = [self.enqueue() for _ in range(4)]
        self.engine.side_effect = [
            DockerError("Docker unavailable"), {"status": "running"},
            outcome(Run.Status.PASSED, incomplete=True), outcome(Run.Status.PASSED),
        ]
        for _ in range(4):
            self.consume()
        for run in runs:
            run.refresh_from_db()
        self.assertEqual([run.status for run in runs], ["error", "error", "error", "passed"])
        self.assertEqual(Progress.objects.get().first_passed_at, runs[-1].finished_at)

    def test_empty_queue_waits_and_shutdown_finishes_current_attempt(self):
        stop = Mock(wraps=Event())
        stop.is_set.side_effect = [False, True]
        self.consume(once=False, stop=stop)
        stop.wait.assert_called_once_with(0.05)
        self.engine.assert_not_called()
        run = self.enqueue()
        other = self.enqueue()

        def finish_current(*args, **kwargs):
            self.stop.set()
            return outcome(Run.Status.PASSED)

        self.engine.side_effect = finish_current
        self.consume(once=False)
        run.refresh_from_db()
        other.refresh_from_db()
        self.assertEqual((run.status, other.status), ("passed", "queued"))

    def test_worker_command_rejects_bad_interval(self):
        for interval in (0, -1, float("nan"), float("inf")):
            with self.subTest(interval=interval), self.assertRaises(CommandError):
                call_command("run_worker", once=True, poll_interval=interval)

    def test_result_progress_transaction_rolls_back_if_progress_write_fails(self):
        run = self.enqueue()
        claimed = claim_next_run()
        with patch("practice.run_queue.Progress.objects.get_or_create", side_effect=RuntimeError("write failed")):
            with self.assertRaisesRegex(RuntimeError, "write failed"):
                finish_run(claimed, outcome(Run.Status.PASSED))
        run.refresh_from_db()
        self.assertEqual(run.status, Run.Status.RUNNING)
        self.assertIsNone(run.result_json)
        self.assertFalse(Progress.objects.exists())


class ClaimConcurrencyTests(TransactionTestCase):
    def test_two_connections_can_claim_one_job_only_once(self):
        run = Run.objects.create(challenge_slug=CHALLENGE, challenge_version=1, revision=0, snapshot_json={})
        barrier = Barrier(2)

        def claim():
            try:
                barrier.wait(timeout=5)
                claimed = retry_locked(claim_next_run)
                return claimed.pk if claimed else None
            finally:
                connections.close_all()

        with ThreadPoolExecutor(max_workers=2) as pool:
            claimed = list(pool.map(lambda _: claim(), range(2)))
        self.assertCountEqual(claimed, [run.pk, None])
        run.refresh_from_db()
        self.assertEqual(run.status, Run.Status.RUNNING)

    @patch("practice.run_queue.time.sleep")
    def test_lock_retry_backoff_is_bounded(self, sleep):
        exc = OperationalError("database table is locked")
        sqlite_error = sqlite3.OperationalError("database table is locked")
        sqlite_error.sqlite_errorcode = sqlite3.SQLITE_LOCKED
        exc.__cause__ = sqlite_error
        operation = Mock(side_effect=exc)
        with self.assertRaises(OperationalError):
            retry_locked(operation)
        self.assertEqual(operation.call_count, 4)
        self.assertEqual([entry.args[0] for entry in sleep.call_args_list], [0.05, 0.1, 0.2])

    @patch("runner.container.remove_container")
    @patch("runner.container.capture")
    def test_orphan_cleanup_filters_queue_and_ignores_unrelated_labels(self, capture, remove):
        owned = "a" * 64
        unowned = "b" * 64
        capture.return_value = ProcessResult(0, f"{owned} execution\n{unowned} other\n".encode(), b"")
        remove_queue_containers(SCOPE)
        self.assertIn(f"label=io.bugbench.queue={SCOPE}", capture.call_args.args[0])
        remove.assert_called_once_with(owned)
