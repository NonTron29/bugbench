FROM python:3.13.11-slim-bookworm

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

COPY requirements.txt /tmp/requirements.txt
RUN python -m pip install --no-cache-dir -r /tmp/requirements.txt

COPY bugbench_settings.py test_runner.py execute_tests.py /opt/bugbench/
ENV PYTHONPATH=/opt/bugbench
WORKDIR /workspace
USER 65534:65534
CMD ["python", "manage.py", "test", "--noinput"]
