"""Execute one versioned challenge without accessing the platform queue."""

import re
import time

from django.core.exceptions import ImproperlyConfigured

from practice.challenges import load_challenge

from .container import DockerError, execute_container
from .results import parse_result, result
from .workspace import InvalidSnapshot, prepare_workspace


def execute_submission(slug, version, snapshot, *, queue_scope=None, suite="challenge"):
    started = time.monotonic()
    try:
        challenge = load_challenge(slug)
        if challenge is None or challenge.manifest["version"] != version:
            raise ValueError(f"Challenge version is unavailable: {slug}@{version}")
        if suite not in ("challenge", "custom"):
            raise ValueError("Unknown test suite.")
        if suite == "custom" and not challenge.custom_test:
            raise ValueError("This challenge does not have a personal test file.")
        expected = challenge.manifest.get("expected_tests")
        if (
            not isinstance(expected, list) or not expected
            or not all(isinstance(test, str) and test for test in expected)
            or len(expected) != len(set(expected))
        ):
            raise ValueError("The manifest must declare unique expected test IDs.")
        settings_module = challenge.manifest.get("settings_module", "blog.settings")
        if not isinstance(settings_module, str) or not re.fullmatch(
            r"[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)+", settings_module,
        ):
            raise ValueError("Invalid exercise settings module.")
        with prepare_workspace(challenge, snapshot, queue_scope=queue_scope, suite=suite) as project:
            process = execute_container(project, settings_module, queue_scope=queue_scope, suite=suite)
            outcome = parse_result(process, expected, suite=suite)
    except InvalidSnapshot as exc:
        outcome = result("failed", message=str(exc))
    except (DockerError, ImproperlyConfigured, OSError, ValueError) as exc:
        outcome = result("error", message=str(exc))
    outcome["duration_ms"] = round((time.monotonic() - started) * 1000)
    return outcome
