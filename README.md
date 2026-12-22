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

## Platform backend

The platform runs separately from the exercise. Its SQLite database is
`backend/platform.sqlite3`. Django REST Framework exposes the API at
`http://127.0.0.1:8000/api/`. Run these commands from the repository root.

```sh
.venv/bin/python -m pip install -r backend/requirements.txt
.venv/bin/python backend/manage.py migrate
.venv/bin/python backend/manage.py runserver 127.0.0.1:8000
```

The development server is for trusted local use. Stop it with Ctrl+C. To run the
platform test suite from the repository root, use
`.venv/bin/python backend/manage.py test tests --noinput`.

### Try all six endpoints with curl

Open a second terminal at the repository root. This example saves sample text to
the current public-feed draft, queues an attempt, and resets the draft to the
starter. Use it with a fresh draft or one you are comfortable replacing.

```sh
api=http://127.0.0.1:8000/api
challenge="$api/challenges/public-feed"
cookies=$(mktemp)

# GET the library and store Django's CSRF cookie.
curl -fsS -c "$cookies" "$api/challenges/"
csrf=$(awk '$6 == "csrftoken" { print $7 }' "$cookies")

# GET issue, visible files, permissions, and the current revision.
detail=$(curl -fsS "$challenge/")
printf '%s\n' "$detail"
revision=$(printf '%s' "$detail" | .venv/bin/python -c 'import json,sys; print(json.load(sys.stdin)["revision"])')

# PUT a draft edit against that revision.
saved=$(curl -fsS -X PUT -b "$cookies" -H "X-CSRFToken: $csrf" \
  -H 'Content-Type: application/json' \
  -d "{\"base_revision\":$revision,\"files\":{\"posts/views.py\":\"# Example draft\\n\"}}" \
  "$challenge/draft/")
printf '%s\n' "$saved"
revision=$(printf '%s' "$saved" | .venv/bin/python -c 'import json,sys; print(json.load(sys.stdin)["revision"])')

# POST a run for exactly the revision that came back from the save.
run=$(curl -fsS -b "$cookies" -H "X-CSRFToken: $csrf" \
  -H 'Content-Type: application/json' -d "{\"revision\":$revision}" "$challenge/runs/")
printf '%s\n' "$run"
run_id=$(printf '%s' "$run" | .venv/bin/python -c 'import json,sys; print(json.load(sys.stdin)["id"])')

# GET the attempt using its UUID.
curl -fsS "$api/runs/$run_id/"

# POST a reset using the current revision.
curl -fsS -b "$cookies" -H "X-CSRFToken: $csrf" -H 'Content-Type: application/json' \
  -d "{\"base_revision\":$revision}" "$challenge/reset/"
rm -f "$cookies"
```

The save and reset each advance the revision by one. A new run returns HTTP 202
with status `queued` and a null result in Phase 2A. Reset preserves that run and
its snapshot. Reusing a stale revision returns HTTP 409 with `current_revision`.
Invalid payloads and writes to locked files return HTTP 400. Mutations require
both the CSRF cookie and its matching header.
