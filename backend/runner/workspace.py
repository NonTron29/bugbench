"""Prepare a disposable copy of a curated starter and overlay a snapshot."""

import shutil
from collections.abc import Mapping
from contextlib import contextmanager
from pathlib import Path
from tempfile import TemporaryDirectory

from django.conf import settings


MAX_SNAPSHOT_BYTES = 128 * 1024


class InvalidSnapshot(ValueError):
    pass


def validate_snapshot(challenge, snapshot, *, suite="challenge"):
    if not isinstance(snapshot, Mapping):
        raise InvalidSnapshot("Snapshot must map editable paths to text.")
    editable = challenge.editable_files
    if suite == "custom" and challenge.custom_test:
        editable[challenge.custom_test.path] = challenge.custom_test.text
    changes = dict(snapshot)
    size = 0
    for path, text in changes.items():
        if path not in editable:
            raise InvalidSnapshot(f"Path is not editable: {path!r}")
        if not isinstance(text, str):
            raise InvalidSnapshot("File content must be text.")
        try:
            size += len(text.encode("utf-8"))
        except UnicodeEncodeError as exc:
            raise InvalidSnapshot("File content must be valid UTF-8.") from exc
    # Count the complete editable workspace, including any starter defaults.
    size += sum(len(text.encode("utf-8")) for path, text in editable.items() if path not in changes)
    if size > MAX_SNAPSHOT_BYTES:
        raise InvalidSnapshot("The merged snapshot exceeds 128 KiB.")
    return changes


def copy_starter(source, target):
    if source.is_symlink() or not source.is_dir():
        raise ValueError(f"Invalid starter directory: {source.name}")
    target.mkdir()
    target.chmod(0o755)
    for entry in source.iterdir():
        if entry.is_symlink():
            raise ValueError(f"Symlink in starter: {entry.name}")
        if entry.name.startswith(".") or entry.name == "__pycache__" or ".sqlite3" in entry.name:
            continue
        destination = target / entry.name
        if entry.is_dir():
            copy_starter(entry, destination)
        elif entry.is_file():
            shutil.copyfile(entry, destination)
            destination.chmod(0o644)
        else:
            raise ValueError(f"Unsupported starter entry: {entry.name}")


@contextmanager
def prepare_workspace(challenge, snapshot, *, queue_scope=None, suite="challenge"):
    changes = validate_snapshot(challenge, snapshot, suite=suite)
    root = settings.CHALLENGES_DIR / challenge.manifest["slug"]
    if root.is_symlink():
        raise ValueError("Challenge directory is a symlink.")
    # Docker Desktop shares /tmp. Resolve its host path before bind mounting.
    prefix = queue_workspace_prefix(queue_scope) if queue_scope else "bugbench-"
    with TemporaryDirectory(prefix=prefix, dir="/tmp") as directory:
        temporary = Path(directory).resolve()
        temporary.chmod(0o755)
        project = temporary / "project"
        copy_starter(root / "starter", project)
        if suite == "challenge" and challenge.custom_test:
            (project / challenge.custom_test.path).unlink()
        for path, text in changes.items():
            destination = project / path
            if not destination.is_file() or not destination.resolve().is_relative_to(project):
                raise ValueError(f"Missing or invalid editable starter file: {path}")
            destination.write_bytes(text.encode("utf-8"))
        yield project


def queue_workspace_prefix(queue_scope):
    return f"bugbench-queue-{queue_scope}-"


def remove_queue_workspaces(queue_scope):
    for path in Path("/tmp").glob(f"{queue_workspace_prefix(queue_scope)}*"):
        if path.is_dir() and not path.is_symlink():
            shutil.rmtree(path)
