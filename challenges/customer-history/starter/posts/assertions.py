"""Opt-in assertion observations for tests. The original assertion decides the outcome."""

import json
import math
import sys
from contextlib import contextmanager


_VALUE_LIMIT = 1024
_RECORD_LIMIT = 12
_UNAVAILABLE = object()
_PAIR_ASSERTIONS = {"assertEqual", "assertNotEqual", "assertLessEqual", "assertIn", "assertNotIn"}
_UNARY_EXPECTED = {
    "assertTrue": "truthy", "assertFalse": "falsy",
    "assertIsNone": None, "assertIsNotNone": "non-None",
}
_SUPPORTED = _PAIR_ASSERTIONS | _UNARY_EXPECTED.keys() | {"assertContains", "assertRaises", "assertNumQueries"}


def plain_value(value, depth=0):
    """Only copy bounded built-in values. Never inspect model instances or evaluate QuerySets."""
    if depth > 4:
        raise ValueError
    if value is None or type(value) is bool:
        return value
    if type(value) is int and -(2**53 - 1) <= value <= 2**53 - 1:
        return value
    if type(value) is float and math.isfinite(value):
        return value
    if type(value) is str and len(value) <= _VALUE_LIMIT:
        return value
    if type(value) in (list, tuple) and len(value) <= 16:
        return [plain_value(item, depth + 1) for item in value]
    if type(value) is dict and len(value) <= 16 and all(type(key) is str and len(key) <= 128 for key in value):
        return {key: plain_value(item, depth + 1) for key, item in value.items()}
    raise ValueError


def captured(value):
    try:
        safe = plain_value(value)
        if len(json.dumps(safe)) <= _VALUE_LIMIT:
            return safe
    except ValueError:
        pass
    return _UNAVAILABLE


def values(kind, args, kwargs):
    if kind in {"assertEqual", "assertNotEqual", "assertLessEqual"} and len(args) >= 2:
        return args[1], args[0]
    if kind in {"assertIn", "assertNotIn"} and len(args) >= 2:
        return args[0], args[1]
    if kind in _UNARY_EXPECTED and args:
        return _UNARY_EXPECTED[kind], args[0]
    if kind == "assertContains" and len(args) >= 2:
        return {"text": args[1], "count": kwargs.get("count", args[2] if len(args) >= 3 else None)}, _UNAVAILABLE
    if kind == "assertNumQueries" and args:
        return args[0], _UNAVAILABLE
    if kind == "assertRaises" and args and type(args[0]) is type:
        return args[0].__name__, _UNAVAILABLE
    return _UNAVAILABLE, _UNAVAILABLE


class ObservedAssertions:
    @contextmanager
    def _observation(self, key, assertion, args, kwargs, frame):
        # Evidence is optional and must never affect unittest's result or mask the real exception.
        record = None
        try:
            kind = assertion.__name__
            if kind in _SUPPORTED:
                if not hasattr(self, "_bugbench_assertions"):
                    self._bugbench_assertions = []
                if len(self._bugbench_assertions) < _RECORD_LIMIT:
                    record = {"key": key, "type": kind, "file": frame.f_code.co_filename, "line": frame.f_lineno}
                    for field, value in zip(("expected", "actual"), values(kind, args, kwargs)):
                        safe = captured(value)
                        if safe is not _UNAVAILABLE:
                            record[field] = safe
        except Exception:
            record = None
        try:
            yield
        except BaseException as exc:
            self._finish_observation(record, "failed" if isinstance(exc, self.failureException) else "error", exc)
            raise
        else:
            self._finish_observation(record, "passed")

    def _finish_observation(self, record, status, exc=None):
        if record is None:
            return
        try:
            record["status"] = status
            if exc is not None and exc.args and type(exc.args[0]) is str:
                record["message"] = exc.args[0][:512]
            self._bugbench_assertions.append(record)
        except Exception:
            pass

    def observe(self, key, assertion, *args, **kwargs):
        """Call the original assertion once with its original arguments."""
        with self._observation(key, assertion, args, kwargs, sys._getframe(1)):
            return assertion(*args, **kwargs)

    def observe_context(self, key, assertion, *args, **kwargs):
        """Preserve the original assertion context manager and its exception handling."""
        return self._observed_context(key, assertion, args, kwargs, sys._getframe(1))

    @contextmanager
    def _observed_context(self, key, assertion, args, kwargs, frame):
        with self._observation(key, assertion, args, kwargs, frame):
            with assertion(*args, **kwargs) as context:
                yield context
