import json
import math
import signal
from contextlib import contextmanager
from threading import Event

from django.core.management.base import BaseCommand, CommandError
from django.db import OperationalError
from django.utils import timezone

from practice.worker import WorkerAlreadyRunning, consume_queue, queue_lock


@contextmanager
def stop_on_signal(stop):
    previous = {}

    def request_stop(signum, frame):
        stop.set()

    try:
        for signum in (signal.SIGINT, signal.SIGTERM):
            previous[signum] = signal.signal(signum, request_stop)
        yield
    finally:
        for signum, handler in previous.items():
            signal.signal(signum, handler)


class Command(BaseCommand):
    help = "Run the local Docker submission worker."
    requires_migrations_checks = True

    def add_arguments(self, parser):
        parser.add_argument("--once", action="store_true", help="Process at most one queued run.")
        parser.add_argument("--poll-interval", default=1.0, type=float, help="Seconds between empty queue checks.")

    def handle(self, *args, **options):
        interval = options["poll_interval"]
        if not math.isfinite(interval) or interval <= 0:
            raise CommandError("--poll-interval must be a positive finite number.")
        stop = Event()

        def emit(event, **fields):
            self.stdout.write(json.dumps({"time": timezone.now().isoformat(), "event": event, **fields}))
            self.stdout.flush()

        try:
            with queue_lock() as scope, stop_on_signal(stop):
                consume_queue(scope, once=options["once"], poll_interval=interval, stop=stop, emit=emit)
        except (WorkerAlreadyRunning, OperationalError) as exc:
            raise CommandError(str(exc)) from exc
