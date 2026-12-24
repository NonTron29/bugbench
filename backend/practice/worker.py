"""Execute jobs independently of HTTP and reconcile abandoned resources."""

import fcntl
import json
import time
from contextlib import contextmanager
from pathlib import Path
from uuid import NAMESPACE_URL, uuid5

from django.db import OperationalError, connections

from runner.container import DockerError, remove_queue_containers
from runner.engine import execute_submission
from runner.results import result
from runner.workspace import remove_queue_workspaces

from .challenges import load_challenge
from .models import Run
from .run_queue import (
    TERMINAL,
    claim_next_run,
    finish_run,
    is_sqlite_lock,
    recover_interrupted_runs,
    retry_locked,
)


class WorkerAlreadyRunning(RuntimeError):
    pass


@contextmanager
def queue_lock():
    database = Path(connections["default"].settings_dict["NAME"]).resolve()
    path = database.with_name(database.name + "-worker.lock")
    with path.open("a", encoding="utf-8") as handle:
        try:
            fcntl.flock(handle.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError as exc:
            raise WorkerAlreadyRunning("A worker already owns this database.") from exc
        # Keep the lock file in place so every worker locks the same inode.
        yield uuid5(NAMESPACE_URL, database.as_uri()).hex


def validate_outcome(run, outcome):
    if not isinstance(outcome, dict) or outcome.get("status") not in TERMINAL:
        raise ValueError("Invalid terminal status.")
    duration = outcome.get("duration_ms")
    if type(duration) is not int or duration < 0:
        raise ValueError("Invalid execution duration.")
    if not isinstance(outcome.get("output"), str) or type(outcome.get("output_truncated")) is not bool:
        raise ValueError("Invalid captured output.")
    if outcome.get("message") is not None and not isinstance(outcome["message"], str):
        raise ValueError("Invalid execution message.")

    def validate_frames(frames):
        if not isinstance(frames, list) or any(
            not isinstance(frame, dict) or not isinstance(frame.get("file"), str)
            or type(frame.get("line")) is not int or frame["line"] < 1
            for frame in frames
        ):
            raise ValueError("Invalid traceback frames.")

    validate_frames(outcome.get("frames"))
    tests = outcome.get("tests")
    if not isinstance(tests, list) or any(
        not isinstance(test, dict) or not isinstance(test.get("id"), str) or not test["id"]
        or not isinstance(test.get("name"), str) or test.get("status") not in ("passed", "failed", "skipped")
        or (test.get("message") is not None and not isinstance(test["message"], str))
        for test in tests
    ):
        raise ValueError("Invalid individual test results.")
    for test in tests:
        validate_frames(test.get("frames", []))
    passed = sum(test["status"] == "passed" for test in tests)
    summary = outcome.get("summary")
    if not isinstance(summary, dict) or any(
        type(summary.get(key)) is not int or summary[key] != count
        for key, count in (("total", len(tests)), ("passed", passed), ("failed", len(tests) - passed))
    ):
        raise ValueError("Invalid test summary.")
    if outcome["status"] == Run.Status.PASSED:
        challenge = load_challenge(run.challenge_slug)
        expected = challenge.manifest.get("expected_tests", []) if challenge else []
        ids = {test["id"] for test in tests}
        has_suite = (
            challenge and challenge.custom_test and ids and all(test_id.startswith("my_tests.") for test_id in ids)
            if run.suite == Run.Suite.CUSTOM else expected and set(expected) <= ids
        )
        if (not challenge or challenge.manifest["version"] != run.challenge_version
                or not has_suite or len(ids) != len(tests) or passed != len(tests)):
            raise ValueError("A passing result did not include the required tests for this suite.")
    # Reject values that SQLite's JSON field cannot round-trip.
    json.dumps(outcome, allow_nan=False)
    return outcome


def execute_job(run, scope, emit):
    started = time.monotonic()
    try:
        outcome = execute_submission(
            run.challenge_slug, run.challenge_version, run.snapshot_json, queue_scope=scope, suite=run.suite
        )
        return validate_outcome(run, outcome)
    except Exception as exc:
        detail = str(exc)[:1000]
        emit("execution_error", run_id=str(run.pk), error_type=type(exc).__name__, message=detail)
        outcome = result(Run.Status.ERROR, message=f"Execution engine error ({type(exc).__name__}): {detail}")
        outcome["duration_ms"] = round((time.monotonic() - started) * 1000)
        return outcome


def reconcile_resources(scope, emit):
    try:
        try:
            remove_queue_containers(scope)
        finally:
            remove_queue_workspaces(scope)
    except (DockerError, OSError) as exc:
        emit("cleanup_deferred", message=str(exc))
        return False
    return True


def consume_queue(scope, *, once, poll_interval, stop, emit):
    interrupted = retry_locked(recover_interrupted_runs)
    emit("worker_started", recovered_runs=interrupted, poll_interval=poll_interval)
    cleanup_pending = not reconcile_resources(scope, emit)
    cleanup_after = time.monotonic() + 5
    while not stop.is_set():
        if cleanup_pending and time.monotonic() >= cleanup_after:
            cleanup_pending = not reconcile_resources(scope, emit)
            cleanup_after = time.monotonic() + 5
        try:
            run = retry_locked(claim_next_run)
        except OperationalError as exc:
            if once or not is_sqlite_lock(exc):
                raise
            emit("queue_busy", message="SQLite is busy. Retrying after the polling interval.")
            stop.wait(poll_interval)
            continue
        if run is None:
            if once:
                break
            stop.wait(poll_interval)
            continue

        run_id = str(run.pk)
        emit("run_started", run_id=run_id, revision=run.revision, challenge=run.challenge_slug, status=run.status)
        outcome = execute_job(run, scope, emit)
        if retry_locked(finish_run, run, outcome):
            emit("run_finished", run_id=run_id, status=outcome["status"],
                 duration_ms=outcome["duration_ms"], message=outcome.get("message"))
        else:
            emit("run_unchanged", run_id=run_id, message="The run has already left running status.")
        if outcome["status"] == Run.Status.ERROR:
            cleanup_pending = True
        if once:
            break
    emit("worker_stopped")
