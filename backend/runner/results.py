"""Turn the container's bounded output into an execution result."""

import json
import math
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


def parse_assertions(entries, test_id):
    if not isinstance(entries, list):
        return []
    parts = test_id.split(".")
    expected_file = "/".join(parts[:-2]) + ".py"
    clean = []
    for entry in entries[:12]:
        if not isinstance(entry, dict):
            continue
        key, kind, status, line = (entry.get(name) for name in ("key", "type", "status", "line"))
        if (not isinstance(key, str) or not re.fullmatch(r"[a-z][a-z0-9_-]{0,79}", key)
                or not isinstance(kind, str) or not re.fullmatch(r"assert[A-Za-z]{1,40}", kind)
                or status not in ("passed", "failed", "error") or type(line) is not int or line < 1
                or entry.get("file") != expected_file or not all(part.isidentifier() for part in parts)):
            continue
        item = {"key": key, "type": kind, "status": status, "line": line, "file": expected_file}
        if isinstance(entry.get("message"), str):
            item["message"] = entry["message"][:512].encode("utf-8", errors="replace").decode("utf-8")
        for name in ("expected", "actual"):
            try:
                if name in entry:
                    encoded = json.dumps(entry[name], allow_nan=False, ensure_ascii=False).encode("utf-8")
                    if len(encoded) <= 1024:
                        item[name] = entry[name]
            except (ValueError, TypeError, RecursionError):
                continue
        clean.append(item)
    return clean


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
        test = {key: value for key, value in record.items() if key not in ("assertions", "duration_ms")}
        evidence = parse_assertions(record.get("assertions"), test_id)
        if evidence:
            test["assertions"] = evidence
        duration = record.get("duration_ms")
        if type(duration) in (int, float) and 0 <= duration <= 15_000 and math.isfinite(duration):
            test["duration_ms"] = duration
        tests.append({**test, "name": test_id.rsplit(".", 1)[-1]})
    return tests


def parse_result(process, expected_tests, *, suite="challenge"):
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
        if suite == "custom" and payload.get("suite") != "custom":
            return result("error", message="The Docker runtime must be rebuilt to run personal tests. Run make setup.", **details)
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
    custom = suite == "custom"
    missing = [] if custom else sorted(set(expected_tests) - set(identities))
    has_suite = (
        bool(identities) and all(test_id.startswith("my_tests.") for test_id in identities)
        if custom else bool(expected_tests)
    )
    complete = (
        report is not None
        and report.get("complete") is True
        and has_suite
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
    elif custom and not identities and payload["exit_code"] == 0:
        message = "No personal tests were found. Add a test_ method to a TestCase in my_tests.py."
    elif custom and not has_suite:
        message = "The run did not report a complete suite from my_tests.py."
    elif missing:
        message = "Expected tests did not report results: " + ", ".join(missing)
    elif not complete:
        message = "Django did not report a complete test suite."
    elif all(test["status"] == "passed" for test in tests):
        message = f"Django exited with status {payload['exit_code']} after reporting tests."
    else:
        message = "One or more tests did not pass."
    return result("failed", tests=tests, message=message, frames=frames, **details)
