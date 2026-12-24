"""Load learner-visible test descriptions without importing challenge modules."""

import ast
import json
import math
import re
from pathlib import PurePosixPath

from django.conf import settings
from django.core.exceptions import ImproperlyConfigured

from .challenges import read_file, strings


def nonempty(value):
    if not isinstance(value, str) or not value.strip():
        raise ValueError("Expected non-empty teaching text")
    return value


def object_fields(value, required, optional=()):
    if not isinstance(value, dict) or set(required) - value.keys() or value.keys() - set((*required, *optional)):
        raise ValueError(f"Expected content fields: {', '.join(required)}")
    return value


def source_node(tree, symbols):
    for symbol in symbols:
        nodes = [node for node in tree.body
                 if isinstance(node, (ast.ClassDef, ast.FunctionDef, ast.AsyncFunctionDef)) and node.name == symbol]
        if len(nodes) != 1:
            raise ValueError(f"Missing or ambiguous Python definition: {symbol}")
        tree = nodes[0]
    return tree


def test_method(tree, symbols):
    test_class = source_node(tree, symbols[:1])
    if not isinstance(test_class, ast.ClassDef):
        raise ValueError("Test identifiers must name a class and a method")
    method = source_node(test_class, symbols[1:])
    if not isinstance(method, (ast.FunctionDef, ast.AsyncFunctionDef)):
        raise ValueError(f"Not a test method: {symbols[-1]}")
    return method


def source_range(file, node):
    start = min([node.lineno, *(item.lineno for item in node.decorator_list)])
    return {"file": file, "line": start, "endLine": node.end_lineno}


def validate_fixtures(fixtures):
    if not isinstance(fixtures, list):
        raise ValueError("Fixtures must be a list of tables")
    for table in fixtures:
        object_fields(table, ("title", "columns", "rows"))
        nonempty(table["title"])
        columns = table["columns"]
        if not strings(columns) or len(columns) != len(set(columns)) or not isinstance(table["rows"], list):
            raise ValueError("Fixture column labels must be unique and rows must be a list")
        for row in table["rows"]:
            if not isinstance(row, list) or len(row) != len(columns) or any(
                type(value) not in (str, int, float, bool, type(None))
                or (type(value) is float and not math.isfinite(value))
                for value in row
            ):
                raise ValueError("A fixture row must contain one JSON scalar per column")


def validate_act(act):
    if not isinstance(act, dict):
        raise ValueError("An act must describe an operation")
    if act.get("kind") == "http":
        object_fields(act, ("kind", "description", "method", "path"), ("params", "body", "headers"))
        if act["method"] not in ("GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"):
            raise ValueError("Unknown HTTP method")
        if not nonempty(act["path"]).startswith("/") or act["path"].startswith("//"):
            raise ValueError("Expected a local request path")
        if "params" in act and not isinstance(act["params"], dict):
            raise ValueError("Query parameters must be an object")
        if "headers" in act:
            if not isinstance(act["headers"], dict) or any(
                name.lower() not in {"accept", "content-type"} or not isinstance(value, str)
                for name, value in act["headers"].items()
            ):
                raise ValueError("Only public Accept and Content-Type headers can be previewed")
    elif act.get("kind") == "function":
        object_fields(act, ("kind", "description", "function", "args", "output_type"))
        nonempty(act["function"])
        nonempty(act["output_type"])
    else:
        raise ValueError("Unknown operation kind")
    nonempty(act["description"])


def observations(node):
    by_key = {}
    sequential = {id(statement.value) for statement in node.body if isinstance(statement, ast.Expr)}
    for call in ast.walk(node):
        if not isinstance(call, ast.Call) or not isinstance(call.func, ast.Attribute):
            continue
        if call.func.attr not in ("observe", "observe_context"):
            continue
        if len(call.args) < 2 or not isinstance(call.args[0], ast.Constant) or not isinstance(call.args[1], ast.Attribute):
            raise ValueError("Observed assertions require a literal key and an assertion method")
        key = nonempty(call.args[0].value)
        if not re.fullmatch(r"[a-z][a-z0-9_-]{0,79}", key):
            raise ValueError(f"Invalid assertion key: {key}")
        if key in by_key:
            raise ValueError(f"Duplicate assertion key: {key}")
        by_key[key] = {"type": call.args[1].attr, "line": call.lineno, "sequential": id(call) in sequential}
    return by_key


def describe(challenge, content):
    if not isinstance(content, list):
        raise ValueError("tests.json must contain a list of tests")
    sources = {item.path: item for item in challenge.files}
    trees = {}
    visible = {}
    for test_id in challenge.manifest["expected_tests"]:
        parts = test_id.split(".")
        if len(parts) < 3 or not all(part.isidentifier() for part in parts) or not parts[-1].startswith("test"):
            raise ValueError(f"Invalid unittest identifier: {test_id}")
        path = PurePosixPath(*parts[:-2]).with_suffix(".py").as_posix()
        if path not in sources:
            # Check a private ID during authoring without including it in learner-visible metadata.
            starter = settings.CHALLENGES_DIR / challenge.manifest["slug"] / "starter"
            tree = ast.parse(read_file(starter, path), filename=path)
            test_method(tree, parts[-2:])
            continue
        if sources[path].editable:
            raise ValueError(f"Test file is editable: {path}")
        visible[test_id] = (path, parts[-2:])

    def node_at(path, symbols):
        if path not in trees:
            trees[path] = ast.parse(sources[path].text, filename=path)
        return source_node(trees[path], symbols)

    described = {}
    for entry in content:
        object_fields(entry, ("id", "title", "purpose", "arrange", "act", "assertions", "catches", "concepts"),
                      ("fixtures", "category", "related"))
        test_id = nonempty(entry["id"])
        if test_id not in visible or test_id in described:
            raise ValueError(f"Unknown, non-visible, or duplicate test: {test_id}")
        path, symbols = visible[test_id]
        method = test_method(node_at(path, ()), symbols)
        for name in ("title", "purpose", "arrange", "catches"):
            nonempty(entry[name])
        if "category" in entry:
            nonempty(entry["category"])
        if not strings(entry["concepts"]):
            raise ValueError("Provide at least one testing concept")
        validate_fixtures(entry.get("fixtures", []))
        validate_act(entry["act"])
        observed = observations(method)
        if not isinstance(entry["assertions"], list) or not entry["assertions"]:
            raise ValueError("Provide at least one assertion description")
        assertions = []
        keys = set()
        for assertion in entry["assertions"]:
            object_fields(assertion, ("description",), ("key",))
            nonempty(assertion["description"])
            key = assertion.get("key")
            if "key" in assertion:
                if nonempty(key) not in observed or key in keys:
                    raise ValueError(f"Unknown or duplicate assertion key: {key}")
                keys.add(key)
            assertions.append({**assertion, **observed.get(key, {})})
        if keys != observed.keys():
            raise ValueError(f"Missing observed assertion descriptions: {test_id}")
        related = []
        for ref in entry.get("related", []):
            object_fields(ref, ("label", "file", "symbol"))
            if ref["file"] not in sources or not ref["file"].endswith(".py"):
                raise ValueError("Related source must be a learner-visible Python file")
            node = node_at(ref["file"], nonempty(ref["symbol"]).split("."))
            related.append({"label": nonempty(ref["label"]), **source_range(ref["file"], node)})
        described[test_id] = {
            **entry, "assertions": assertions, "source": source_range(path, method), "related": related,
            "method": symbols[-1],
        }
    if described.keys() != visible.keys():
        raise ValueError(f"Missing metadata for: {', '.join(visible.keys() - described.keys())}")
    return list(described.values())


def load_test_explorer(challenge):
    try:
        raw = read_file(settings.CHALLENGES_DIR / challenge.manifest["slug"], "tests.json")
        return describe(challenge, json.loads(raw, parse_constant=reject_constant))
    except (OSError, ValueError, TypeError, KeyError, SyntaxError, RecursionError) as exc:
        raise ImproperlyConfigured(
            f"Invalid test metadata for {challenge.manifest['slug']}: {exc}"
        ) from exc


def reject_constant(value):
    raise ValueError(f"Non-JSON number: {value}")
