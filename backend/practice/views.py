from django.core.paginator import InvalidPage, Paginator
from django.db import transaction
from django.db.models import Count, IntegerField, Max, Q, Value
from django.db.models.fields.json import KeyTextTransform
from django.db.models.functions import Cast, NullIf
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from rest_framework import status
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from .challenges import list_challenges, load_challenge
from .drafts import queue_run, read_draft, write_draft
from .learning import HINT_COUNT, hint_cards, reflection, solution_content
from .models import Progress, Run
from .test_explorer import load_test_explorer
from .serializers import (
    DraftSerializer, HintSerializer, QueueRunSerializer, ResetSerializer, RunSerializer, SolutionSerializer,
)


def get_challenge(slug):
    challenge = load_challenge(slug)
    if challenge is None:
        raise NotFound("Challenge not found.")
    return challenge


def result_int(key):
    return Cast(NullIf(KeyTextTransform.from_lookup(f"result_json__{key}"), Value("null")), IntegerField())


def challenge_summary(challenge, draft, runs):
    progress = Progress.objects.filter(**challenge.key).first()
    runs = runs.filter(suite=Run.Suite.CHALLENGE)
    stats = runs.aggregate(
        attempt_count=Count("id"),
        successful_attempt_count=Count("id", filter=Q(status=Run.Status.PASSED)),
        best_passed=Max(result_int("summary__passed")),
    )
    latest = runs.order_by("-created_at", "-id").values("id", "status", "created_at").first()
    first_passed_at = progress.first_passed_at if progress else None
    if first_passed_at:
        challenge_status, action = "solved", "Review"
    elif draft.revision or stats["attempt_count"] or (progress and (progress.hints_seen or progress.solution_seen)):
        challenge_status, action = "in_progress", "Resume"
    else:
        challenge_status, action = "not_started", "Start"
    return {
        **challenge.library_metadata(),
        "status": challenge_status,
        "action": action,
        **stats,
        "expected_test_count": len(challenge.manifest["expected_tests"]),
        "latest_attempt": latest,
        "hints_seen": progress.hints_seen if progress else 0,
        "hint_count": HINT_COUNT,
        "solution_seen": progress.solution_seen if progress else False,
        "solution_available": bool(progress and (progress.solution_seen or first_passed_at)),
        "first_passed_at": first_passed_at,
    }


@method_decorator(csrf_protect, name="dispatch")
class PracticeView(APIView):
    # APIView's outer callable is exempt from Django's middleware check.
    # Protect dispatch explicitly even when the local learner is anonymous.
    pass


class ChallengeListView(PracticeView):
    @method_decorator(ensure_csrf_cookie)
    def get(self, request):
        entries = []
        resume = []
        for challenge in list_challenges():
            draft = read_draft(challenge)
            runs = Run.objects.filter(**challenge.key)
            entry = challenge_summary(challenge, draft, runs)
            entries.append(entry)
            if entry["status"] != "solved":
                last_run = runs.order_by("-created_at").values_list("created_at", flat=True).first()
                activity = [stamp for stamp in (draft.updated_at, last_run) if stamp is not None]
                if activity:
                    resume.append((max(activity), entry["slug"]))
        latest = max(resume)[1] if resume else None
        return Response({
            "challenges": entries,
            "solved": sum(entry["status"] == "solved" for entry in entries),
            "total": len(entries),
            "continue_slug": latest,
        })


class ChallengeDetailView(PracticeView):
    @method_decorator(ensure_csrf_cookie)
    def get(self, request, slug):
        challenge = get_challenge(slug)
        draft = read_draft(challenge)
        runs = Run.objects.filter(**challenge.key)
        summary = challenge_summary(challenge, draft, runs)
        latest_run_id = runs.order_by("-created_at", "-id").values_list("id", flat=True).first()
        catalog = list_challenges()
        index = next((i for i, item in enumerate(catalog) if item.manifest["slug"] == slug), -1)
        following = catalog[index + 1] if 0 <= index < len(catalog) - 1 else None
        return Response({
            **summary,
            **challenge.issue_metadata(),
            "revision": draft.revision,
            "updated_at": draft.updated_at,
            "latest_run_id": latest_run_id,
            "custom_test_path": challenge.custom_test.path if challenge.custom_test else None,
            "next_challenge": (
                {key: following.manifest[key] for key in ("slug", "title")} if following else None
            ),
            "files": [
                {
                    "path": file.path,
                    "editable": file.editable,
                    "text": draft.files_json.get(file.path, file.text) if file.editable else file.text,
                }
                for file in challenge.files
            ],
        })


class TestExplorerView(PracticeView):
    def get(self, request, slug):
        challenge = get_challenge(slug)
        version = challenge.manifest["version"]
        if request.query_params.get("version", str(version)) != str(version):
            raise NotFound("The requested test definitions are unavailable.")
        return Response({"version": version, "tests": load_test_explorer(challenge)})


class DraftView(PracticeView):
    def put(self, request, slug):
        challenge = get_challenge(slug)
        serializer = DraftSerializer(data=request.data, context={"challenge": challenge})
        serializer.is_valid(raise_exception=True)
        draft = write_draft(
            challenge, serializer.validated_data["base_revision"], serializer.validated_data["files"]
        )
        return Response({"revision": draft.revision, "updated_at": draft.updated_at})


class ResetView(PracticeView):
    def post(self, request, slug):
        challenge = get_challenge(slug)
        serializer = ResetSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        draft = write_draft(challenge, serializer.validated_data["base_revision"])
        return Response({"revision": draft.revision, "updated_at": draft.updated_at})


class ChallengeRunsView(PracticeView):
    def get(self, request, slug):
        challenge = get_challenge(slug)
        runs = Run.objects.filter(**challenge.key).order_by("-created_at", "-id").annotate(
            passed=result_int("summary__passed"), total=result_int("summary__total"),
            duration_ms=result_int("duration_ms"),
        ).values("id", "revision", "status", "suite", "created_at", "passed", "total", "duration_ms")
        paginator = Paginator(runs, 10)
        try:
            page = paginator.page(request.query_params.get("page", 1))
        except InvalidPage as exc:
            raise NotFound("Attempt history page not found.") from exc
        return Response({
            "count": paginator.count,
            "next": page.next_page_number() if page.has_next() else None,
            "previous": page.previous_page_number() if page.has_previous() else None,
            "results": [
                {**run, "attempt": paginator.count - page.start_index() + 1 - offset}
                for offset, run in enumerate(page.object_list)
            ],
        })

    def post(self, request, slug):
        challenge = get_challenge(slug)
        serializer = QueueRunSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        run = queue_run(challenge, **serializer.validated_data)
        return Response(RunSerializer(run).data, status=status.HTTP_202_ACCEPTED)


class RunDetailView(PracticeView):
    def get(self, request, run_id):
        run = Run.objects.filter(pk=run_id).first()
        if run is None:
            raise NotFound("Run not found.")
        return Response(RunSerializer(run).data)


class RunSnapshotView(PracticeView):
    def get(self, request, run_id):
        run = Run.objects.filter(pk=run_id).first()
        if run is None:
            raise NotFound("Run not found.")
        challenge = get_challenge(run.challenge_slug)
        if challenge.manifest["version"] != run.challenge_version:
            raise NotFound("The submitted challenge version is unavailable.")
        paths = list(challenge.editable_files)
        if run.suite == Run.Suite.CUSTOM and challenge.custom_test:
            paths.append(challenge.custom_test.path)
        return Response({
            "id": run.pk,
            "revision": run.revision,
            "files": [
                {"path": path, "text": run.snapshot_json[path]}
                for path in paths
                if path in run.snapshot_json and isinstance(run.snapshot_json[path], str)
            ],
        })


class StarterView(PracticeView):
    def get(self, request, slug):
        challenge = get_challenge(slug)
        return Response({"files": [
            {"path": path, "text": text} for path, text in challenge.editable_files.items()
        ]})


def revealed_hints(cards, count):
    return Response({"total": len(cards), "hints": cards[:count]})


class HintView(PracticeView):
    def get(self, request, slug):
        challenge = get_challenge(slug)
        progress = Progress.objects.filter(**challenge.key).first()
        return revealed_hints(hint_cards(challenge), progress.hints_seen if progress else 0)

    @transaction.atomic
    def post(self, request, slug):
        challenge = get_challenge(slug)
        serializer = HintSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        cards = hint_cards(challenge)
        level = serializer.validated_data["level"]
        if not 1 <= level <= len(cards):
            raise ValidationError({"level": "Hint level is out of range."})
        progress = Progress.objects.filter(**challenge.key).first()
        count = progress.hints_seen if progress else 0
        if level > count + 1:
            return Response({"detail": "Reveal hints in order."}, status=status.HTTP_409_CONFLICT)
        if level == count + 1:
            Progress.objects.update_or_create(**challenge.key, defaults={"hints_seen": level})
            count = level
        return revealed_hints(cards, count)


class SolutionView(PracticeView):
    @transaction.atomic
    def post(self, request, slug):
        challenge = get_challenge(slug)
        serializer = SolutionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        progress = Progress.objects.filter(**challenge.key).first()
        if not (progress and (progress.first_passed_at or progress.solution_seen)) and not serializer.validated_data["confirmed"]:
            raise PermissionDenied("Confirm before viewing the solution to an unsolved challenge.")
        content = solution_content(challenge)
        Progress.objects.update_or_create(**challenge.key, defaults={"solution_seen": True})
        return Response(content)


class ReflectionView(PracticeView):
    def get(self, request, slug):
        challenge = get_challenge(slug)
        if not Progress.objects.filter(**challenge.key, solution_seen=True).exists():
            raise PermissionDenied("Open the solution before viewing the model answer.")
        return Response({"answer": reflection(challenge)["answer"]})
