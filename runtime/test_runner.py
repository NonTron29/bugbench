"""Collect unittest outcomes while Django manages discovery and test databases."""

import json
import time
import traceback
import unittest
from pathlib import Path

from django.test.runner import DiscoverRunner


PROJECT = Path("/workspace")
REPORT = Path("/tmp/bugbench-report.json")
MAX_CASES = 128
REPORT_LIMIT = 224 * 1024


def diagnostic(err):
    exc = err[1]
    frames = []
    entries = [(frame.filename, frame.lineno) for frame in traceback.extract_tb(err[2])]
    if isinstance(exc, SyntaxError):
        entries.append((exc.filename, exc.lineno))
    for filename, line in entries:
        if filename and line and Path(filename).is_relative_to(PROJECT):
            frames.append({"file": str(Path(filename).relative_to(PROJECT)), "line": line})
    return {"message": f"{type(exc).__name__}: {exc}"[:1200], "frames": frames[-8:], "error_type": type(exc).__name__}


class RecordingResult(unittest.TextTestResult):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.records = {}
        self.overflow = False
        self.duplicates = False
        self.started_ids = set()
        self.started_at = None
        self.evidence = {}

    def startTest(self, test):
        test_id = test.id()
        if test_id in self.started_ids:
            self.duplicates = True
        if len(self.started_ids) < MAX_CASES:
            self.started_ids.add(test_id)
        self.started_at = time.monotonic()
        super().startTest(test)

    def stopTest(self, test):
        if test.id() in self.records:
            try:
                observations = []
                for entry in getattr(test, "_bugbench_assertions", ())[:12]:
                    file = Path(entry["file"])
                    if file.is_relative_to(PROJECT):
                        observations.append({**entry, "file": file.relative_to(PROJECT).as_posix()})
                self.evidence[test.id()] = {
                    "duration_ms": round((time.monotonic() - self.started_at) * 1000, 2),
                    **({"assertions": observations} if observations else {}),
                }
            except Exception:
                # Losing optional diagnostics must never affect the base report.
                pass
        super().stopTest(test)

    def record(self, test, status, **details):
        test_id = test.id()
        if len(self.records) >= MAX_CASES and test_id not in self.records:
            self.overflow = True
            return
        if self.records.get(test_id, {}).get("status") == "failed":
            return
        self.records[test_id] = {"id": test_id, "status": status, **details}

    def addSuccess(self, test):
        super().addSuccess(test)
        if test.id() not in self.records:
            self.record(test, "passed")

    def addFailure(self, test, err):
        super().addFailure(test, err)
        self.record(test, "failed", **diagnostic(err))

    def addError(self, test, err):
        super().addError(test, err)
        self.record(test, "failed", outcome="error", **diagnostic(err))

    def addSkip(self, test, reason):
        super().addSkip(test, reason)
        self.record(getattr(test, "test_case", test), "skipped", message=str(reason)[:1200])

    def addExpectedFailure(self, test, err):
        super().addExpectedFailure(test, err)
        self.record(test, "skipped", **diagnostic(err))

    def addUnexpectedSuccess(self, test):
        super().addUnexpectedSuccess(test)
        self.record(test, "failed", message="A test marked as expected to fail unexpectedly passed.")

    def addSubTest(self, test, subtest, err):
        super().addSubTest(test, subtest, err)
        if err is not None:
            self.record(test, "failed", **diagnostic(err))


class ReportingRunner(DiscoverRunner):
    def get_resultclass(self):
        return RecordingResult

    def run_suite(self, suite, **kwargs):
        self.results = super().run_suite(suite, **kwargs)
        return self.results

    def run_tests(self, test_labels, **kwargs):
        self.results = None
        complete = False
        issue = None
        try:
            failures = super().run_tests(test_labels, **kwargs)
            complete = True
            return failures
        except Exception as exc:
            issue = diagnostic((type(exc), exc, exc.__traceback__))
            raise
        finally:
            tests = list(self.results.records.values()) if self.results is not None else []
            if self.results is not None:
                complete = complete and not (self.results.overflow or self.results.duplicates)
            base = {"complete": complete, "tests": tests, "issue": issue}
            encoded = json.dumps(base)
            if self.results is not None and self.results.evidence:
                try:
                    enriched = json.dumps({**base, "tests": [
                        {**test, **self.results.evidence.get(test["id"], {})} for test in tests
                    ]}, allow_nan=False)
                    if len(enriched) <= REPORT_LIMIT:
                        encoded = enriched
                except (ValueError, TypeError, RecursionError):
                    pass
            REPORT.write_text(encoded, encoding="utf-8")
