"""Test-only settings loaded in the container."""

import os
from importlib import import_module


project_settings = import_module(os.environ["BUGBENCH_PROJECT_SETTINGS"])
globals().update({key: getattr(project_settings, key) for key in dir(project_settings) if key.isupper()})

TEST_RUNNER = "test_runner.ReportingRunner"
if any(db["ENGINE"] != "django.db.backends.sqlite3" for db in DATABASES.values()):
    raise ValueError("Bugbench exercises require SQLite.")
DATABASES = {
    alias: {
        **db,
        "NAME": ":memory:",
        "TEST": {**db.get("TEST", {}), "NAME": ":memory:"},
    }
    for alias, db in DATABASES.items()
}
