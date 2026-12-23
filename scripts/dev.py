"""Start Bugbench's three development services and supervise their shutdown."""

from contextlib import suppress
import os
from pathlib import Path
import signal
import subprocess
import sys
from threading import Event


ROOT = Path(__file__).resolve().parents[1]
MANAGE = [sys.executable, str(ROOT / "backend/manage.py")]


def main():
    stopping = Event()
    services = []
    exit_code = 0
    api_port = os.environ.get("BUGBENCH_API_PORT", "8000")
    web_port = os.environ.get("BUGBENCH_FRONTEND_PORT", "5173")
    env = {**os.environ, "BUGBENCH_API_TARGET": f"http://127.0.0.1:{api_port}"}

    def request_stop(signum, frame):
        stopping.set()

    for signum in (signal.SIGINT, signal.SIGTERM):
        signal.signal(signum, request_stop)
    subprocess.run([*MANAGE, "migrate", "--noinput"], cwd=ROOT, check=True)
    try:
        for name, command, cwd in [
            ("Django", [*MANAGE, "runserver", f"127.0.0.1:{api_port}", "--noreload"], ROOT),
            ("worker", [*MANAGE, "run_worker"], ROOT),
            ("Vite", [str(ROOT / "frontend/node_modules/.bin/vite"), "--port", web_port, "--strictPort"], ROOT / "frontend"),
        ]:
            if stopping.is_set():
                break
            process = subprocess.Popen(command, cwd=cwd, start_new_session=True, env=env)
            services.append((name, process))
        while not stopping.wait(0.2):
            for name, process in services:
                code = process.poll()
                if code is not None:
                    print(f"{name} exited with status {code}. Stopping Bugbench.", file=sys.stderr)
                    exit_code = code if code > 0 else 1
                    stopping.set()
                    break
    finally:
        for _, process in reversed(services):
            with suppress(ProcessLookupError):
                if process.poll() is None:
                    os.killpg(process.pid, signal.SIGTERM)
        for _, process in services:
            try:
                process.wait(timeout=45)
            except subprocess.TimeoutExpired:
                with suppress(ProcessLookupError):
                    os.killpg(process.pid, signal.SIGKILL)
                process.wait()
                exit_code = 1
    return exit_code


if __name__ == "__main__":
    raise SystemExit(main())
