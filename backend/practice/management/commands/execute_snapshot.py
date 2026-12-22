import json
from pathlib import Path

from django.core.management.base import BaseCommand, CommandError

from runner.engine import execute_submission


class Command(BaseCommand):
    help = "Execute a curated challenge and optional JSON file overlay in Docker."
    requires_system_checks = []

    def add_arguments(self, parser):
        parser.add_argument("slug")
        parser.add_argument("--challenge-version", type=int, required=True)
        parser.add_argument("--snapshot", type=Path, help="JSON object mapping editable paths to text")

    def handle(self, *args, **options):
        snapshot = {}
        if options["snapshot"] is not None:
            try:
                snapshot = json.loads(options["snapshot"].read_bytes())
            except (OSError, ValueError) as exc:
                raise CommandError(f"Could not read snapshot JSON: {exc}") from exc
        outcome = execute_submission(options["slug"], options["challenge_version"], snapshot)
        self.stdout.write(json.dumps(outcome, indent=2))
