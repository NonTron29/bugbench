import uuid

from django.db import models


class ChallengeState(models.Model):
    challenge_slug = models.SlugField(max_length=80)
    challenge_version = models.PositiveIntegerField()

    class Meta:
        abstract = True


class Draft(ChallengeState):
    revision = models.PositiveBigIntegerField(default=0)
    files_json = models.JSONField(default=dict)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["challenge_slug", "challenge_version"], name="unique_challenge_draft"
            )
        ]


class Run(ChallengeState):
    class Status(models.TextChoices):
        QUEUED = "queued", "Queued"
        RUNNING = "running", "Running"
        PASSED = "passed", "Passed"
        FAILED = "failed", "Failed"
        TIMED_OUT = "timed_out", "Timed out"
        ERROR = "error", "Error"

    class Suite(models.TextChoices):
        CHALLENGE = "challenge", "Challenge tests"
        CUSTOM = "custom", "My tests"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    revision = models.PositiveBigIntegerField()
    snapshot_json = models.JSONField(editable=False)
    suite = models.CharField(max_length=9, choices=Suite, default=Suite.CHALLENGE)
    status = models.CharField(max_length=10, choices=Status, default=Status.QUEUED)
    result_json = models.JSONField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    started_at = models.DateTimeField(null=True, blank=True)
    finished_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        indexes = [
            models.Index(fields=["status", "created_at"], name="run_queue_idx"),
            models.Index(
                fields=["challenge_slug", "challenge_version", "-created_at"],
                name="run_challenge_latest_idx",
            ),
        ]


class Progress(ChallengeState):
    hints_seen = models.PositiveIntegerField(default=0)
    solution_seen = models.BooleanField(default=False)
    first_passed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["challenge_slug", "challenge_version"], name="unique_challenge_progress"
            )
        ]
