# Bugbench

The public-feed exercise is a standalone Django project under challenges/public-feed/starter. Use Python 3.13 and Docker Desktop for this milestone.

## Set up

From the repository root, create the virtual environment and install the pinned exercise dependencies.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r runtime/requirements.txt
docker build -t bugbench-runtime:milestone-1 runtime
```

## Run the starter tests

```sh
docker run --rm --network none --read-only --tmpfs /tmp \
  --cpus 1 --memory 512m --pids-limit 64 \
  --mount "type=bind,source=$PWD/challenges/public-feed/starter,target=/workspace,readonly" \
  bugbench-runtime:milestone-1 python manage.py test --noinput -v 2
```

The starter should pass the ordering test and fail the two tests that check draft exclusion. To verify the reference fix, copy starter to a separate directory, apply review/reference.diff in that copy with `patch -p1`, and rerun the same command with the copy as the mount source. All three tests should pass. Both runs use a fresh in-memory SQLite database.
