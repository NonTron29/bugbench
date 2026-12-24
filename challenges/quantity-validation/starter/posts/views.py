from rest_framework import serializers
from rest_framework.decorators import api_view
from rest_framework.response import Response


class QuantitySerializer(serializers.Serializer):
    quantity = serializers.IntegerField()


@api_view(["POST"])
def quantity(request):
    data = QuantitySerializer(data=request.data)
    data.is_valid(raise_exception=True)
    return Response(data.validated_data, status=201)
