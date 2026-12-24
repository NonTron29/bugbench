"""Docker CLI transport and bounded stream capture."""

import os
import selectors
import subprocess
import time
import uuid
from dataclasses import dataclass


IMAGE = "bugbench-runtime:milestone-2b"
LABEL = "io.bugbench.runner=execution"
QUEUE_LABEL = "io.bugbench.queue"
TIMEOUT_SECONDS = 15
OUTPUT_LIMIT = 64 * 1024
REPORT_LIMIT = 256 * 1024


@dataclass(frozen=True)
class ProcessResult:
    returncode: int | None
    stdout: bytes
    stderr: bytes
    timed_out: bool = False
    stdout_truncated: bool = False
    stderr_truncated: bool = False


def capture(command, timeout, stdout_limit, stderr_limit):
    deadline = time.monotonic() + timeout
    buffers = [bytearray(), bytearray()]
    truncated = [False, False]
    limits = [stdout_limit, stderr_limit]
    with subprocess.Popen(
        command, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
        start_new_session=True,
    ) as process, selectors.DefaultSelector() as selector:
        selector.register(process.stdout, selectors.EVENT_READ, 0)
        selector.register(process.stderr, selectors.EVENT_READ, 1)
        try:
            while selector.get_map():
                remaining = deadline - time.monotonic()
                events = selector.select(remaining) if remaining > 0 else []
                if not events:
                    raise subprocess.TimeoutExpired(command, timeout)
                for key, _ in events:
                    chunk = os.read(key.fd, 8192)
                    if not chunk:
                        selector.unregister(key.fileobj)
                        continue
                    index = key.data
                    available = limits[index] - len(buffers[index])
                    buffers[index].extend(chunk[:available])
                    truncated[index] |= len(chunk) > available
            process.wait(timeout=max(0, deadline - time.monotonic()))
            timed_out = False
        except subprocess.TimeoutExpired:
            timed_out = True
        finally:
            if process.poll() is None:
                process.kill()
                process.wait()
    return ProcessResult(
        None if timed_out else process.returncode,
        bytes(buffers[0]), bytes(buffers[1]), timed_out, *truncated,
    )


class DockerError(RuntimeError):
    pass


def create_command(name, project, settings_module, *, queue_scope=None, suite="challenge"):
    labels = ["--label", LABEL]
    if queue_scope:
        labels += ["--label", f"{QUEUE_LABEL}={queue_scope}"]
    return [
        "docker", "create", "--name", name, *labels,
        "--pull", "never", "--user", "65534:65534", "--network", "none",
        "--cpus", "1", "--memory", "512m", "--memory-swap", "512m",
        "--pids-limit", "64", "--read-only", "--cap-drop", "ALL",
        "--security-opt", "no-new-privileges",
        "--tmpfs", "/tmp:rw,nosuid,nodev,size=16m,mode=1777",
        "--log-driver", "none",
        "--mount", f"type=bind,source={project},target=/workspace,readonly",
        "--env", f"BUGBENCH_PROJECT_SETTINGS={settings_module}",
        "--env", f"BUGBENCH_TEST_SUITE={suite}",
        IMAGE, "python", "/opt/bugbench/execute_tests.py",
    ]


def docker_detail(result):
    return result.stderr.decode("utf-8", errors="replace").strip()


def remove_container(name):
    result = capture(["docker", "rm", "--force", name], 10, 1024, 4096)
    if result.returncode != 0 and f"No such container: {name}" not in docker_detail(result):
        raise DockerError(f"Docker cleanup failed for {name}: {docker_detail(result) or 'no response'}")


def execute_container(project, settings_module, *, queue_scope=None, suite="challenge"):
    name = f"bugbench-{uuid.uuid4().hex}"
    try:
        created = capture(
            create_command(name, project, settings_module, queue_scope=queue_scope, suite=suite), 10, 1024, 4096
        )
        if created.returncode != 0:
            raise DockerError(f"Docker could not create the container: {docker_detail(created) or 'no response'}")
        return capture(["docker", "start", "--attach", name], TIMEOUT_SECONDS, REPORT_LIMIT, OUTPUT_LIMIT)
    finally:
        remove_container(name)


def remove_queue_containers(queue_scope):
    found = capture([
        "docker", "ps", "--all", "--no-trunc",
        "--filter", f"label={QUEUE_LABEL}={queue_scope}",
        "--format", '{{.ID}} {{.Label "io.bugbench.runner"}}',
    ], 10, OUTPUT_LIMIT, 4096)
    if found.returncode != 0 or found.stdout_truncated:
        raise DockerError(docker_detail(found) or "Could not list queue containers.")
    for line in found.stdout.decode("ascii").splitlines():
        container_id, _, kind = line.partition(" ")
        if kind != "execution":
            continue
        if len(container_id) != 64 or any(char not in "0123456789abcdef" for char in container_id):
            raise DockerError("Docker returned an invalid container ID.")
        remove_container(container_id)
