import json
import re
from dataclasses import dataclass
from pathlib import Path

from django.conf import settings
from django.core.exceptions import ImproperlyConfigured


SLUG = re.compile(r"[a-z0-9][a-z0-9-]{0,79}")
LIBRARY_FIELDS = ("slug", "version", "title", "difficulty", "skill", "estimated_minutes")
ISSUE_FIELDS = ("report", "reproduction_steps", "expected_behavior")
CUSTOM_TEST_PATH = "my_tests.py"

def strings(values):
    return isinstance(values, list) and bool(values) and all(
        isinstance(value, str) and value.strip() for value in values
    )


@dataclass(frozen=True)
class ChallengeFile:
    path: str
    editable: bool
    text: str
    custom_test: bool = False


@dataclass(frozen=True)
class Challenge:
    manifest: dict
    files: tuple[ChallengeFile, ...]

    @property
    def key(self):
        return {
            "challenge_slug": self.manifest["slug"],
            "challenge_version": self.manifest["version"],
        }

    @property
    def editable_files(self):
        return {file.path: file.text for file in self.files if file.editable and not file.custom_test}

    @property
    def custom_test(self):
        return next((file for file in self.files if file.custom_test), None)

    def library_metadata(self):
        return {key: self.manifest[key] for key in LIBRARY_FIELDS + ("category", "tags") if key in self.manifest}

    def issue_metadata(self):
        return {key: self.manifest[key] for key in ISSUE_FIELDS + ("actual_behavior", "learning_objectives", "acceptance_criteria") if key in self.manifest}


def read_file(root: Path, path: str) -> str:
    # Reject aliases and symlinks, including symlinks in parent directories.
    parts = path.split("/")
    if any(part in ("", ".", "..") or "\\" in part or ":" in part for part in parts):
        raise ValueError(f"Invalid challenge path: {path}")
    file = root
    for part in parts:
        file = file / part
        if file.is_symlink():
            raise ValueError(f"Symlink in challenge path: {path}")
    return file.read_bytes().decode("utf-8")


def load_challenge(slug: str) -> Challenge | None:
    if not SLUG.fullmatch(slug):
        return None
    root = settings.CHALLENGES_DIR / slug
    if root.is_symlink():
        raise ImproperlyConfigured(f"Challenge directory is a symlink: {slug}")
    if not root.is_dir():
        return None

    try:
        manifest = json.loads(read_file(root, "challenge.json"))
        if manifest["slug"] != slug or type(manifest["version"]) is not int or manifest["version"] < 1:
            raise ValueError("Manifest slug or version does not match the catalog")
        for key in (*LIBRARY_FIELDS, *ISSUE_FIELDS):
            manifest[key]
        for key in ("title", "difficulty", "skill", "report", "expected_behavior"):
            if not isinstance(manifest[key], str) or not manifest[key].strip():
                raise ValueError(f"{key} must contain text")
        for key in ("estimated_minutes", "order"):
            value = manifest.get(key, 1)
            if type(value) is not int or value < 1:
                raise ValueError(f"{key} must be a positive integer")
        for key in ("tags", "learning_objectives", "acceptance_criteria"):
            if key in manifest and not strings(manifest[key]):
                raise ValueError(f"{key} must contain nonempty text entries")
        for key in ("actual_behavior", "category"):
            if key in manifest and (not isinstance(manifest[key], str) or not manifest[key].strip()):
                raise ValueError(f"{key} must contain text")
        tests = manifest["expected_tests"]
        if not strings(manifest["reproduction_steps"]) or not strings(tests) or len(tests) != len(set(tests)):
            raise ValueError("Expected reproduction steps and unique test IDs")

        starter = root / "starter"
        if starter.is_symlink():
            raise ValueError("Starter directory is a symlink")
        files = []
        seen = set()
        for entry in manifest["files"]:
            path, editable = entry["path"], entry["editable"]
            if not isinstance(path, str) or path in seen or type(editable) is not bool:
                raise ValueError("Invalid or duplicate file declaration")
            custom_test = entry.get("custom_test", False)
            if type(custom_test) is not bool or custom_test != (path == CUSTOM_TEST_PATH) or (custom_test and not editable):
                raise ValueError("The custom test must be the editable my_tests.py file.")
            files.append(ChallengeFile(path, editable, read_file(starter, path), custom_test))
            seen.add(path)
        if not any(file.editable and not file.custom_test for file in files):
            raise ValueError("At least one file must be editable")
        return Challenge(manifest, tuple(files))
    except (OSError, ValueError, KeyError, TypeError) as exc:
        raise ImproperlyConfigured(f"Invalid challenge content for {slug}") from exc


def list_challenges():
    entries = (load_challenge(entry.name) for entry in settings.CHALLENGES_DIR.iterdir())
    return sorted(
        (challenge for challenge in entries if challenge is not None),
        key=lambda challenge: (challenge.manifest.get("order", 10**9), challenge.manifest["slug"]),
    )
