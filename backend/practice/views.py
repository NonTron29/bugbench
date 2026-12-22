from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from rest_framework import status
from rest_framework.exceptions import NotFound
from rest_framework.response import Response
from rest_framework.views import APIView

from .challenges import list_challenges, load_challenge
from .drafts import queue_run, read_draft, write_draft
from .models import Progress, Run
from .serializers import DraftSerializer, QueueRunSerializer, ResetSerializer, RunSerializer


def get_challenge(slug):
    challenge = load_challenge(slug)
    if challenge is None:
        raise NotFound("Challenge not found.")
    return challenge


def challenge_summary(challenge, draft, runs):
    progress = Progress.objects.filter(**challenge.key).first()
    attempts = runs.count()
    first_passed_at = progress.first_passed_at if progress else None
    if first_passed_at:
        challenge_status, action = "solved", "Review"
    elif draft.revision or attempts:
        challenge_status, action = "in_progress", "Resume"
    else:
        challenge_status, action = "not_started", "Start"
    return {
        **challenge.library_metadata(),
        "status": challenge_status,
        "action": action,
        "attempt_count": attempts,
        "hints_seen": progress.hints_seen if progress else 0,
        "solution_seen": progress.solution_seen if progress else False,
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
        entries = [
            challenge_summary(challenge, read_draft(challenge), Run.objects.filter(**challenge.key))
            for challenge in list_challenges()
        ]
        return Response({
            "challenges": entries,
            "solved": sum(entry["status"] == "solved" for entry in entries),
            "total": len(entries),
        })


class ChallengeDetailView(PracticeView):
    @method_decorator(ensure_csrf_cookie)
    def get(self, request, slug):
        challenge = get_challenge(slug)
        draft = read_draft(challenge)
        runs = Run.objects.filter(**challenge.key)
        latest_run_id = runs.order_by("-created_at", "-id").values_list("id", flat=True).first()
        return Response({
            **challenge_summary(challenge, draft, runs),
            **challenge.issue_metadata(),
            "revision": draft.revision,
            "updated_at": draft.updated_at,
            "latest_run_id": latest_run_id,
            "files": [
                {
                    "path": file.path,
                    "editable": file.editable,
                    "text": draft.files_json.get(file.path, file.text) if file.editable else file.text,
                }
                for file in challenge.files
            ],
        })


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
    def post(self, request, slug):
        challenge = get_challenge(slug)
        serializer = QueueRunSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        run = queue_run(challenge, serializer.validated_data["revision"])
        return Response(RunSerializer(run).data, status=status.HTTP_202_ACCEPTED)


class RunDetailView(PracticeView):
    def get(self, request, run_id):
        run = Run.objects.filter(pk=run_id).first()
        if run is None:
            raise NotFound("Run not found.")
        return Response(RunSerializer(run).data)
