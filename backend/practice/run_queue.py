"""Short SQLite transactions for the run lifecycle."""

import sqlite3
import time

from django.db import OperationalError, transaction
from django.utils import timezone

from runner.results import result

from .models import Progress, Run


TERMINAL = {Run.Status.PASSED, Run.Status.FAILED, Run.Status.TIMED_OUT, Run.Status.ERROR}
BACKOFF = (0.05, 0.1, 0.2)


def is_sqlite_lock(exc):
    code = getattr(exc.__cause__, "sqlite_errorcode", None)
    return (
        code is not None and (code & 0xff) in (sqlite3.SQLITE_BUSY, sqlite3.SQLITE_LOCKED)
    ) or "database is locked" in str(exc).lower()


def retry_locked(operation, *args):
    for delay in (*BACKOFF, None):
        try:
            return operation(*args)
        except OperationalError as exc:
            if delay is None or not is_sqlite_lock(exc):
                raise
            time.sleep(delay)


@transaction.atomic
def claim_next_run():
    run = Run.objects.filter(status=Run.Status.QUEUED).order_by("created_at", "id").first()
    if run is None:
        return None
    started_at = timezone.now()
    claimed = Run.objects.filter(pk=run.pk, status=Run.Status.QUEUED).update(
        status=Run.Status.RUNNING, started_at=started_at
    )
    if claimed:
        run.status = Run.Status.RUNNING
        run.started_at = started_at
        return run
    return None


@transaction.atomic
def finish_run(run, outcome):
    status = outcome["status"]
    if status not in TERMINAL:
        raise ValueError(f"Nonterminal execution status: {status}")
    finished_at = timezone.now()
    updated = Run.objects.filter(pk=run.pk, status=Run.Status.RUNNING).update(
        status=status, result_json=outcome, finished_at=finished_at
    )
    if updated and status == Run.Status.PASSED and run.suite == Run.Suite.CHALLENGE:
        progress, _ = Progress.objects.get_or_create(
            challenge_slug=run.challenge_slug, challenge_version=run.challenge_version
        )
        Progress.objects.filter(pk=progress.pk, first_passed_at__isnull=True).update(
            first_passed_at=finished_at
        )
    return bool(updated)


@transaction.atomic
def recover_interrupted_runs():
    # The caller must hold the exclusive process lock for this database.
    outcome = result(Run.Status.ERROR, message="The worker stopped before this run completed. Submit a new run to retry.")
    outcome["duration_ms"] = None
    return Run.objects.filter(status=Run.Status.RUNNING).update(
        status=Run.Status.ERROR, result_json=outcome, finished_at=timezone.now()
    )
