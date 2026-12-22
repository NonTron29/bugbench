"""Exercise the API, worker subprocess, SQLite, and Docker together."""

import http.cookiejar
import json
import os
import shutil
import socket
import subprocess
import sys
import time
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.error import URLError
from urllib.request import HTTPCookieProcessor, Request, build_opener
from uuid import NAMESPACE_URL, uuid5


ROOT = Path(__file__).resolve().parents[2]
MANAGE = [sys.executable, str(ROOT / "backend/manage.py")]
CHALLENGE = "/api/challenges/public-feed"
EDITABLE = "posts/views.py"


def eventually(check, timeout=10):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        value = check()
        if value:
            return value
        time.sleep(0.1)
    raise AssertionError(f"Timed out waiting for {check.__name__}")


class Client:
    def __init__(self, origin):
        self.origin = origin
        self.cookies = http.cookiejar.CookieJar()
        self.http = build_opener(HTTPCookieProcessor(self.cookies))

    def request(self, path, *, method="GET", data=None, status=200):
        headers = {}
        if data is not None:
            token = next(cookie.value for cookie in self.cookies if cookie.name == "csrftoken")
            headers = {"Content-Type": "application/json", "X-CSRFToken": token}
            data = json.dumps(data).encode()
        request = Request(self.origin + path, method=method, data=data, headers=headers)
        with self.http.open(request, timeout=3) as response:
            assert response.status == status, response.status
            return json.load(response)

    def ready(self):
        try:
            return self.request("/api/challenges/")
        except URLError:
            return None

    def save(self, text):
        draft = self.request(CHALLENGE + "/")
        saved = self.request(CHALLENGE + "/draft/", method="PUT", data={
            "base_revision": draft["revision"], "files": {EDITABLE: text},
        })
        return saved["revision"]

    def queue(self, revision):
        run = self.request(CHALLENGE + "/runs/", method="POST", data={"revision": revision}, status=202)
        assert run["status"] == "queued" and run["result"] is None, run
        return run["id"]

    def run(self, run_id):
        return self.request(f"/api/runs/{run_id}/")

    def wait(self, run_id, *, running=False):
        def observe():
            run = self.run(run_id)
            if running:
                assert run["status"] in ("queued", "running"), run
                return run if run["status"] == "running" else None
            return run if run["status"] not in ("queued", "running") else None

        return eventually(observe, timeout=35)


def read_reference(directory):
    challenge = ROOT / "challenges/public-feed"
    target = directory / "reference"
    shutil.copytree(challenge / "starter", target)
    subprocess.run(
        ["patch", "-p1", "-i", str(challenge / "review/reference.diff")],
        cwd=target, capture_output=True, check=True, timeout=5,
    )
    return (target / EDITABLE).read_text()


def stop_process(process):
    if process is not None and process.poll() is None:
        process.terminate()
        try:
            process.wait(timeout=40)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait(timeout=5)
            raise


def assert_result(label, run, status, passed):
    assert run["status"] == status, run
    report = run["result"]
    assert report["summary"]["passed"] == passed, report
    assert run["created_at"] <= run["started_at"] <= run["finished_at"], run
    assert run["duration_ms"] == report["duration_ms"], run
    print(json.dumps({
        "case": label, "status": status, "revision": run["revision"],
        "summary": report["summary"], "duration_ms": run["duration_ms"],
    }), flush=True)
    return report


def verify(directory, api_log, worker_log):
    database = directory / "platform.sqlite3"
    env = {**os.environ, "BUGBENCH_DB_PATH": str(database)}
    subprocess.run([*MANAGE, "migrate", "--noinput"], env=env, check=True, capture_output=True, timeout=15)
    with socket.socket() as available:
        available.bind(("127.0.0.1", 0))
        port = available.getsockname()[1]
    address = f"127.0.0.1:{port}"
    client = Client(f"http://{address}")
    reference = read_reference(directory)
    worker = None

    def start_worker():
        return subprocess.Popen(
            [*MANAGE, "run_worker", "--poll-interval", "0.1"],
            env=env, stdout=worker_log, stderr=subprocess.STDOUT, start_new_session=True,
        )

    api = subprocess.Popen(
        [*MANAGE, "runserver", address, "--noreload"],
        env=env, stdout=api_log, stderr=subprocess.STDOUT, start_new_session=True,
    )
    try:
        eventually(client.ready)
        worker = start_worker()

        starter = client.queue(0)
        assert_result("A: starter", client.wait(starter), "failed", 1)

        passing = client.queue(client.save(reference))
        assert_result("B: reference", client.wait(passing), "passed", 3)
        passed_at = client.request(CHALLENGE + "/")["first_passed_at"]
        assert passed_at

        syntax = client.queue(client.save("def broken(\n"))
        issue = assert_result("C: invalid Python", client.wait(syntax), "failed", 0)
        assert "SyntaxError" in issue["output"], issue
        assert any(frame["file"] == EDITABLE for frame in issue["frames"]), issue

        loop = client.queue(client.save('print("waiting", flush=True)\nwhile True:\n    pass\n'))
        active = client.wait(loop, running=True)
        assert active["started_at"] and active["finished_at"] is None
        assert client.request("/api/challenges/")["solved"] == 1
        duplicate = subprocess.run(
            [*MANAGE, "run_worker", "--once"], env=env, capture_output=True, text=True, timeout=5
        )
        assert duplicate.returncode and "already owns this database" in duplicate.stderr, duplicate.stderr
        assert client.run(loop)["status"] == "running"
        assert_result("D: infinite loop", client.wait(loop), "timed_out", 0)

        after = client.queue(client.save(reference))
        assert_result("E: valid solution after timeout", client.wait(after), "passed", 3)

        # Pause intake to make the edit-before-execution order deterministic.
        stop_process(worker)
        assert worker.returncode == 0
        submitted_revision = client.save(reference)
        original = client.queue(submitted_revision)
        newer_revision = client.save("def newest_revision_is_invalid(\n")
        assert newer_revision > submitted_revision
        assert client.run(original)["status"] == "queued"
        worker = start_worker()
        submitted = client.wait(original)
        assert_result("F: original revision after a later edit", submitted, "passed", 3)
        assert submitted["revision"] == submitted_revision
        assert client.request(CHALLENGE + "/")["revision"] == newer_revision
        assert client.request(CHALLENGE + "/")["first_passed_at"] == passed_at

        # Exercise real restart recovery with a container alive during a hard stop.
        interrupted = client.queue(client.save("while True:\n    pass\n"))
        client.wait(interrupted, running=True)
        scope = uuid5(NAMESPACE_URL, database.resolve().as_uri()).hex

        def containers(*, include_stopped=True):
            return subprocess.check_output(
                ["docker", "ps", "-aq" if include_stopped else "-q",
                 "--filter", f"label=io.bugbench.queue={scope}"],
                text=True, timeout=5,
            ).splitlines()

        abandoned = eventually(lambda: containers(include_stopped=False))
        worker.kill()
        worker.wait(timeout=5)
        worker = start_worker()
        report = assert_result("Recovery: interrupted worker", client.wait(interrupted), "error", 0)
        assert "worker stopped" in report["message"], report
        eventually(lambda: not containers())
        assert not list(Path("/tmp").glob(f"bugbench-queue-{scope}-*"))
        print(f"Recovery cleared {len(abandoned)} labeled container(s) and the temporary workspace.", flush=True)
        after_recovery = client.queue(client.save(reference))
        assert_result("Recovery: next submission", client.wait(after_recovery), "passed", 3)
    finally:
        stop_process(worker)
        stop_process(api)


def main():
    with TemporaryDirectory(prefix="bugbench-e2e-") as temporary:
        directory = Path(temporary)
        with (directory / "api.log").open("w+") as api_log, (directory / "worker.log").open("w+") as worker_log:
            try:
                verify(directory, api_log, worker_log)
            except Exception:
                for log in (api_log, worker_log):
                    log.seek(0)
                    print(log.read()[-5000:], file=sys.stderr)
                raise


if __name__ == "__main__":
    main()
