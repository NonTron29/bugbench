from django.db import transaction
from rest_framework.exceptions import APIException, ValidationError

from .models import Draft, Run


MAX_DRAFT_BYTES = 128 * 1024


class RevisionConflict(APIException):
    status_code = 409

    def __init__(self, revision):
        self.detail = {"detail": "The saved revision has changed.", "current_revision": revision}


def read_draft(challenge):
    draft = Draft.objects.filter(**challenge.key).first()
    if draft is None:
        return Draft(**challenge.key, files_json=challenge.editable_files)
    return draft


def require_revision(draft, revision):
    if draft.revision != revision:
        raise RevisionConflict(draft.revision)


def validate_size(files):
    try:
        size = sum(len(text.encode("utf-8")) for text in files.values())
    except UnicodeEncodeError as exc:
        raise ValidationError({"files": "File content must be valid UTF-8 text."}) from exc
    if size > MAX_DRAFT_BYTES:
        raise ValidationError({"files": "The merged draft exceeds 128 KiB."})


@transaction.atomic
def write_draft(challenge, base_revision, changes=None):
    # SQLite begins an IMMEDIATE transaction before the read. A second writer
    # waits, then reads the committed revision before it can write.
    draft = read_draft(challenge)
    require_revision(draft, base_revision)
    files = challenge.editable_files if changes is None else draft.files_json | changes
    validate_size(files)
    draft.files_json = files
    draft.revision += 1
    draft.save()
    return draft


@transaction.atomic
def queue_run(challenge, revision, suite):
    draft = read_draft(challenge)
    require_revision(draft, revision)
    snapshot = draft.files_json.copy()
    custom = challenge.custom_test
    if suite == Run.Suite.CUSTOM:
        if custom is None:
            raise ValidationError({"suite": "This challenge does not have a personal test file."})
        snapshot.setdefault(custom.path, custom.text)
    elif custom:
        snapshot.pop(custom.path, None)
    validate_size(snapshot)
    return Run.objects.create(
        **challenge.key, revision=draft.revision, snapshot_json=snapshot, suite=suite
    )
