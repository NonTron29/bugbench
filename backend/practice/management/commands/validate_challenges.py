import ast
import json

from django.conf import settings
from django.core.exceptions import ImproperlyConfigured
from django.core.management.base import BaseCommand, CommandError

from practice.challenges import list_challenges, load_challenge, read_file
from practice.learning import hint_cards, reflection, solution_content
from practice.test_explorer import load_test_explorer
from runner.engine import execute_submission
from runner.workspace import validate_snapshot


class Command(BaseCommand):
    help = "Validate challenge content and optionally execute the curriculum variants in Docker."

    def add_arguments(self, parser):
        parser.add_argument("slug", nargs="?")
        parser.add_argument("--docker", action="store_true")
        parser.add_argument("--personal", action="store_true", help="Also verify the author’s personal regression examples in Docker.")

    def handle(self, *args, **options):
        if options["personal"] and not options["docker"]:
            raise CommandError("--personal requires --docker.")
        try:
            challenges = list_challenges() if options["slug"] is None else [load_challenge(options["slug"])]
            if not all(challenges):
                raise CommandError("Challenge not found.")
            orders = [challenge.manifest["order"] for challenge in challenges if "order" in challenge.manifest]
            if len(orders) != len(set(orders)):
                raise CommandError("Curriculum order values must be unique.")
            failures = []
            for challenge in challenges:
                slug = challenge.manifest["slug"]
                row = {"slug": slug, "difficulty": challenge.manifest["difficulty"],
                       "required": len(challenge.manifest["expected_tests"])}
                try:
                    load_test_explorer(challenge)
                    hint_cards(challenge)
                    reflection(challenge)
                    if not challenge.custom_test:
                        raise ValueError("A personal test scaffold is required.")
                    review = solution_content(challenge)
                    files = {file.path: file for file in challenge.files}
                    module = challenge.manifest.get("settings_module", "blog.settings")
                    for path in ("manage.py", module.replace(".", "/") + ".py"):
                        if path not in files or files[path].editable:
                            raise ValueError(f"Required infrastructure must be visible and locked: {path}")
                    for file in files.values():
                        if file.path.endswith(".py"):
                            ast.parse(file.text, filename=file.path)
                    incorrect = json.loads(read_file(settings.CHALLENGES_DIR / slug, "review/incorrect.json"))
                    validate_snapshot(challenge, incorrect)
                    if not incorrect:
                        raise ValueError("An incorrect variant must include a change.")
                    if options["docker"]:
                        self.execute_variants(challenge, review, incorrect, row)
                    if options["personal"]:
                        self.execute_personal(challenge, review, row)
                    row["valid"] = True
                except (ImproperlyConfigured, OSError, ValueError, SyntaxError) as exc:
                    row.update(valid=False, error=str(exc))
                    failures.append(slug)
                self.stdout.write(json.dumps(row))
            if failures:
                raise CommandError("Validation failed for " + ", ".join(failures))
        except ImproperlyConfigured as exc:
            raise CommandError(str(exc)) from exc

    def execute_variants(self, challenge, review, incorrect, row):
        slug = row["slug"]
        version = challenge.manifest["version"]
        expected_ids = set(challenge.manifest["expected_tests"])
        variants = {"starter": {}, "reference": {file["path"]: file["text"] for file in review["files"]},
                    "incorrect": incorrect}
        results = {}
        row["variants"] = results
        for name, snapshot in variants.items():
            outcome = execute_submission(slug, version, snapshot)
            results[name] = {"status": outcome["status"], **outcome["summary"], "message": outcome["message"]}
            if {test["id"] for test in outcome["tests"]} != expected_ids:
                results[name]["discovery_error"] = "Reported test IDs differ from the manifest."
        if any(run["status"] != expected or run["total"] != row["required"] or "discovery_error" in run for run, expected in
               zip(results.values(), ("failed", "passed", "failed"), strict=True)):
            raise ValueError("Expected complete starter and incorrect failures and a passing reference.")

    def execute_personal(self, challenge, review, row):
        slug = row["slug"]
        source = read_file(settings.CHALLENGES_DIR / slug, "review/regression.py")
        custom = {challenge.custom_test.path: source}
        reference = {file["path"]: file["text"] for file in review["files"]}
        starter_run = execute_submission(slug, challenge.key["challenge_version"], custom, suite="custom")
        reference_run = execute_submission(slug, challenge.key["challenge_version"], reference | custom, suite="custom")
        row["personal"] = {label: {key: outcome[key] for key in ("status", "summary", "message")}
                           for label, outcome in (("starter", starter_run), ("reference", reference_run))}
        first = starter_run["tests"]
        second = reference_run["tests"]
        if (starter_run["status"] != "failed" or reference_run["status"] != "passed"
                or not first or [test["id"] for test in first] != [test["id"] for test in second]
                or not all(test.get("error_type") == "AssertionError" and test.get("outcome") != "error"
                           for test in first)):
            raise ValueError("The personal regression must assert-fail on the starter and pass on the reference.")
