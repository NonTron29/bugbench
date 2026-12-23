"""Run an isolated Django database for frontend browser tests."""

import os
import signal
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory


root = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(root / "backend"))
os.environ["DJANGO_SETTINGS_MODULE"] = "config.settings"


def stop(signum, frame):
    raise SystemExit(0)


signal.signal(signal.SIGTERM, stop)
with TemporaryDirectory(prefix="bugbench-browser-") as directory:
    os.environ["BUGBENCH_DB_PATH"] = str(Path(directory) / "platform.sqlite3")
    import django

    django.setup()
    from django.core.management import call_command

    call_command("migrate", verbosity=0, interactive=False)
    if os.environ.get("BUGBENCH_BROWSER_RUN") == "1":
        from rest_framework.test import APIClient

        response = APIClient().post("/api/challenges/public-feed/runs/", {"revision": 0}, format="json",
                                    HTTP_HOST="127.0.0.1")
        if response.status_code != 202:
            raise RuntimeError(f"Could not queue browser fixture: {response.status_code}")
        call_command("run_worker", once=True)
    worker = None
    try:
        if os.environ.get("BUGBENCH_BROWSER_LIVE") == "1":
            worker = subprocess.Popen(
                [sys.executable, str(root / "backend/manage.py"), "run_worker", "--poll-interval", "0.15"],
                start_new_session=True,
            )
        call_command("runserver", "127.0.0.1:8093", use_reloader=False)
    finally:
        if worker and worker.poll() is None:
            worker.terminate()
            try:
                worker.wait(timeout=35)
            except subprocess.TimeoutExpired:
                worker.kill()
                worker.wait()
