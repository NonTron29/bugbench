from collections.abc import Mapping

from rest_framework import serializers

from .models import Run


class RevisionField(serializers.IntegerField):
    def __init__(self):
        super().__init__(min_value=0, max_value=2**63 - 1)

    def to_internal_value(self, data):
        if type(data) is not int:
            self.fail("invalid")
        return super().to_internal_value(data)


class RequestSerializer(serializers.Serializer):
    def to_internal_value(self, data):
        if isinstance(data, Mapping):
            unknown = set(data) - set(self.fields)
            if unknown:
                raise serializers.ValidationError(
                    {field: ["Unknown field."] for field in sorted(unknown)}
                )
        return super().to_internal_value(data)


class ResetSerializer(RequestSerializer):
    base_revision = RevisionField()


class DraftSerializer(ResetSerializer):
    files = serializers.DictField(allow_empty=False)

    def validate_files(self, files):
        challenge = self.context["challenge"]
        editable = set(challenge.editable_files)
        if challenge.custom_test:
            editable.add(challenge.custom_test.path)
        errors = {}
        for path, content in files.items():
            if path not in editable:
                errors[path] = ["This path is not editable."]
            elif not isinstance(content, str):
                errors[path] = ["File content must be a string."]
        if errors:
            raise serializers.ValidationError(errors)
        return files


class QueueRunSerializer(RequestSerializer):
    revision = RevisionField()
    suite = serializers.ChoiceField(choices=Run.Suite.values, default=Run.Suite.CHALLENGE)

class HintSerializer(RequestSerializer):
    level = RevisionField()


class SolutionSerializer(RequestSerializer):
    confirmed = serializers.BooleanField(default=False)


class RunSerializer(serializers.ModelSerializer):
    result = serializers.JSONField(source="result_json", read_only=True)
    duration_ms = serializers.SerializerMethodField()

    def get_duration_ms(self, run):
        return run.result_json.get("duration_ms") if run.result_json else None

    class Meta:
        model = Run
        fields = (
            "id", "challenge_slug", "challenge_version", "revision", "status", "suite",
            "result", "created_at", "started_at", "finished_at", "duration_ms",
        )
        read_only_fields = fields
