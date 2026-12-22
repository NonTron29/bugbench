"""Turn the container's bounded output into an execution result."""

import json
import re

from .container import OUTPUT_LIMIT


PROJECT_FRAME = re.compile(r'^\s*File "/workspace/([^"\n]+)", line (\d+)', re.MULTILINE)
TEST_STATUSES = {"passed", "failed", "skipped"}


def output_text(raw):
    # Invalid encodings and a multibyte character cut off at the limit are possible.
    text = raw.decode("utf-8", errors="replace")
    return text.encode("utf-8")[:OUTPUT_LIMIT].decode("utf-8", errors="ignore")


def result(status, *, tests=(), output="", output_truncated=False, message=None, frames=()):
    passed = sum(test["status"] == "passed" for test in tests)
    return {
        "status": status,
        "summary": {"total": len(tests), "passed": passed, "failed": len(tests) - passed},
        "tests": list(tests),
        "message": message,
        "frames": list(frames),
        "output": output,
        "output_truncated": output_truncated,
    }


def parse_tests(records):
    if not isinstance(records, list):
        raise ValueError("Malformed test records.")
    tests = []
    for record in records:
        if not isinstance(record, dict):
            raise ValueError("Malformed test record.")
        test_id = record.get("id")
        status = record.get("status")
        if not isinstance(test_id, str) or not test_id or status not in TEST_STATUSES:
            raise ValueError("Malformed test identity or status.")
        tests.append({**record, "name": test_id.rsplit(".", 1)[-1]})
    return tests


def parse_result(process, expected_tests):
    output = output_text(process.stderr)
    details = {"output": output, "output_truncated": process.stderr_truncated}
    if process.timed_out:
        details["output_truncated"] |= len(process.stderr) == OUTPUT_LIMIT
        return result("timed_out", message="Execution exceeded 15 seconds.", **details)
    if process.returncode or process.stdout_truncated:
        return result("error", message="Docker or the runtime reporter did not finish.", **details)
    try:
        payload = json.loads(process.stdout)
        if not isinstance(payload, dict) or type(payload.get("exit_code")) is not int:
            raise ValueError("Invalid process status.")
        details["output_truncated"] |= payload.get("output_truncated") is True
        report = payload.get("report")
        if payload.get("report_error"):
            raise ValueError("The runtime could not read the test report.")
        if report is not None and not isinstance(report, dict):
            raise ValueError("Malformed test report.")
        tests = parse_tests(report["tests"]) if report is not None else []
    except (ValueError, TypeError, KeyError, RecursionError):
        return result("error", message="The runtime returned an invalid test report.", **details)

    # Keep observed results even when Django aborts discovery or runs a partial suite.
    identities = [test["id"] for test in tests]
    missing = sorted(set(expected_tests) - set(identities))
    complete = (
        report is not None
        and report.get("complete") is True
        and bool(expected_tests)
        and not missing
        and len(identities) == len(set(identities))
    )
    if payload["exit_code"] == 0 and complete and all(test["status"] == "passed" for test in tests):
        return result("passed", tests=tests, **details)

    issue = report.get("issue") if report is not None else None
    frames = [{"file": file, "line": int(line)} for file, line in PROJECT_FRAME.findall(output)[-8:]]
    if isinstance(issue, dict):
        message = issue.get("message")
        frames = issue.get("frames") or frames
    elif missing:
        message = "Expected tests did not report results: " + ", ".join(missing)
    elif not complete:
        message = "Django did not report a complete test suite."
    elif all(test["status"] == "passed" for test in tests):
        message = f"Django exited with status {payload['exit_code']} after reporting tests."
    else:
        message = "One or more tests did not pass."
    return result("failed", tests=tests, message=message, frames=frames, **details)
