"""Read the protected content for a versioned challenge."""

import json
import re

from django.conf import settings
from django.core.exceptions import ImproperlyConfigured

from .challenges import read_file


HINT_COUNT = 3
HUNK = re.compile(r"@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@[^\n]*\n")
SECTIONS = (
    "Root Cause", "Why the Original Code Failed", "Debugging Approach",
    "Corrected Implementation", "Explanation of the Fix", "Why the Tests Catch the Bug",
    "Common Incorrect Solutions", "Key Takeaways", "Reflection Question", "Further Reading",
)


def review_text(challenge, filename):
    slug = challenge.manifest["slug"]
    try:
        return read_file(settings.CHALLENGES_DIR / slug, f"review/{filename}")
    except (OSError, ValueError) as exc:
        raise ImproperlyConfigured(f"{slug}: invalid or missing review/{filename}") from exc


def review_json(challenge, filename):
    try:
        return json.loads(review_text(challenge, filename))
    except ValueError as exc:
        raise ImproperlyConfigured(f"{challenge.manifest['slug']}: invalid review/{filename}") from exc


def hint_cards(challenge):
    cards = review_json(challenge, "hints.json")
    if not isinstance(cards, list) or len(cards) != HINT_COUNT or any(
        not isinstance(card, dict) or set(card) != {"level", "title", "text"}
        or type(card["level"]) is not int or card["level"] != level
        or any(not isinstance(card[key], str) or not card[key].strip() for key in ("title", "text"))
        for level, card in enumerate(cards, 1)
    ):
        raise ImproperlyConfigured("Expected three ordered hints with a title and text.")
    return cards


def reflection(challenge):
    entry = review_json(challenge, "reflection.json")
    if not isinstance(entry, dict) or set(entry) != {"question", "answer"} or any(
        not isinstance(value, str) or not value.strip() for value in entry.values()
    ):
        raise ImproperlyConfigured("Expected a reflection question and model answer.")
    return entry


def apply_hunks(source, hunks):
    """Apply strict unified-diff hunks to an in-memory copy of one starter file."""
    original = source.splitlines(keepends=True)
    text, consumed = [], 0
    changes = iter(hunks)
    for header in changes:
        match = HUNK.fullmatch(header)
        if not match:
            raise ValueError("Invalid hunk header.")
        old_start, old_count, new_start, new_count = match.groups()
        old_count = int(old_count if old_count is not None else 1)
        new_count = int(new_count if new_count is not None else 1)
        offset = int(old_start) - bool(old_count)
        if not consumed <= offset <= len(original):
            raise ValueError("Invalid hunk position.")
        text.extend(original[consumed:offset])
        consumed = offset
        if len(text) != int(new_start) - bool(new_count):
            raise ValueError("Invalid destination position.")
        while old_count or new_count:
            line = next(changes, "")
            mark, row = line[:1], line[1:]
            if mark not in (" ", "-", "+") or not row.endswith("\n"):
                raise ValueError("Incomplete hunk.")
            if mark != "+":
                if not old_count or consumed >= len(original) or original[consumed] != row:
                    raise ValueError("Reference context does not match the starter.")
                old_count -= 1
                consumed += 1
            if mark != "-":
                if not new_count:
                    raise ValueError("Too many destination lines.")
                new_count -= 1
                text.append(row)
    return "".join(text + original[consumed:])


def reference_files(challenge, patch):
    starter = challenge.editable_files
    prefix, *blocks = re.split(r"(?m)^diff --git [^\n]+\n", patch)
    result = dict(starter)
    seen = set()
    try:
        if prefix or not blocks:
            raise ValueError("Expected a git-style unified diff.")
        for block in blocks:
            old, new, *hunks = block.splitlines(keepends=True)
            path = old.removeprefix("--- a/").removesuffix("\n")
            if path not in starter or path in seen or old != f"--- a/{path}\n" or new != f"+++ b/{path}\n" or not hunks:
                raise ValueError("Reference paths must be declared editable files.")
            seen.add(path)
            result[path] = apply_hunks(starter[path], hunks)
    except ValueError as exc:
        raise ImproperlyConfigured(f"Invalid reference diff for {challenge.manifest['slug']}: {exc}") from exc
    return [{"path": path, "text": text} for path, text in result.items()]


def solution_content(challenge):
    markdown = review_text(challenge, "explanation.md")
    headings = re.findall(r"(?m)^## (.+)$", markdown)
    if headings != list(SECTIONS):
        raise ImproperlyConfigured("Expected all ten solution sections in order.")
    patch = review_text(challenge, "reference.diff")
    return {
        "markdown": markdown,
        "files": reference_files(challenge, patch),
        "reference_diff": patch,
        "question": reflection(challenge)["question"],
    }
