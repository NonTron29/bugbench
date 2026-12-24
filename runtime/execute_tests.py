"""Run Django and keep its output separate from the machine-readable report."""

import json
import os
import subprocess
import sys
from pathlib import Path


OUTPUT_LIMIT = 64 * 1024
REPORT_LIMIT = 224 * 1024
REPORT = Path("/tmp/bugbench-report.json")


def main():
    env = {
        **os.environ,
        "DJANGO_SETTINGS_MODULE": "bugbench_settings",
        "HOME": "/tmp",
    }
    suite = os.environ.get("BUGBENCH_TEST_SUITE", "challenge")
    command = [sys.executable, "manage.py", "test", "--noinput"]
    if suite == "custom":
        command.append("my_tests")
    elif suite != "challenge":
        raise ValueError("Unknown test suite.")
    with subprocess.Popen(
        command,
        env=env, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
    ) as process:
        remaining = OUTPUT_LIMIT
        truncated = False
        while chunk := process.stdout.read1(8192):
            if remaining:
                sys.stderr.buffer.write(chunk[:remaining])
                sys.stderr.buffer.flush()
            truncated |= len(chunk) > remaining
            remaining = max(0, remaining - len(chunk))
        exit_code = process.wait()

    report = None
    report_error = None
    try:
        with REPORT.open("rb") as stream:
            raw = stream.read(REPORT_LIMIT + 1)
        if len(raw) > REPORT_LIMIT:
            raise ValueError("Test report exceeds its size limit.")
        report = json.loads(raw)
    except FileNotFoundError:
        pass
    except ValueError as exc:
        report_error = str(exc)[:256]
    print(json.dumps({
        "exit_code": exit_code,
        "suite": suite,
        "output_truncated": truncated,
        "report": report,
        "report_error": report_error,
    }, ensure_ascii=False, separators=(",", ":")))


if __name__ == "__main__":
    main()
