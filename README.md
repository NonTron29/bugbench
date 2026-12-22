# Bugbench

Bugbench is a local Django debugging practice project. The first exercise,
**Draft posts appear in the public feed**, lives in
`challenges/public-feed/starter`. The platform backend and the exercise each
use their own SQLite database.

## Start the API and worker

Install Python 3.13, start Docker Desktop or a local Docker Engine, and run from
the repository root.

```sh
make setup
```

This creates the virtual environment when needed, installs the pinned backend
dependencies, builds the reusable Docker image, and migrates the platform
database. Start two terminals from the repository root.

| Terminal | Command | Role |
| --- | --- | --- |
| 1 | `make run` | Serve the API at `http://127.0.0.1:8000/api/` |
| 2 | `make worker` | Claim queued jobs and run the Docker engine |

Use Ctrl+C in either terminal to stop that process. The worker finishes its
current attempt and persists its result before exiting. To process one job, or
check an empty queue once, run the following with the continuous worker stopped.

```sh
.venv/bin/python backend/manage.py run_worker --once
.venv/bin/python backend/manage.py run_worker --poll-interval 0.5
```

The default poll interval is one second. Worker logs are JSON lines with the
event name, time, run ID when available, status and duration. The shared database
defaults to `backend/platform.sqlite3`. Set `BUGBENCH_DB_PATH` to the same
absolute path in both terminals if you want different local state, and run
`.venv/bin/python backend/manage.py migrate` with that setting before startup.

## Start the browser workspace

With the Python setup above complete, install the locked frontend dependencies
using Node 20.19+ or 22.12+ in a supported release line.

```sh
make frontend-install
make frontend
```

Keep Django running in another terminal with `make run`, then open
`http://127.0.0.1:5173`. Vite proxies relative `/api/` requests to Django
at `http://127.0.0.1:8000` by default. For a backend on another local port,
set `BUGBENCH_API_TARGET` before starting Vite. Django's CSRF and host settings
stay in effect.

The library and read-only workspace only require Django and Vite. Start
`make worker` in a third terminal if you want to create real runs through
the curl workflow below. The workspace reads the latest available run on
entry or reload. Code editing, autosaving, run submission, and live polling
belong to a later phase.

Desktop panes can be resized by dragging their dividers or focusing a
divider and pressing the arrow keys. The toolbar collapses and restores
the sidebar and test results. Sizes are saved in browser storage. Narrow
screens use Issue, Files, Code, and Results tabs. In Files, use the arrow
keys to move or expand directories and Enter to open a file.

### Frontend verification

```sh
make frontend-test
make frontend-build
cd frontend
npx playwright install chromium
cd ..
make frontend-browser-test
```

The production build also runs the strict TypeScript checker. Playwright
starts Django and Vite using an isolated temporary database and saves
screenshots under `frontend/test-results/`. It verifies 1440×900, 1280×800,
1024×768, and 390×844 layouts. For a run featuring real Docker output, build
the runtime with `make setup` and use
`BUGBENCH_BROWSER_RUN=1 make frontend-browser-test`. You can select an
installed Chrome with `BUGBENCH_BROWSER_CHANNEL=chrome`.

### Frontend layout

| Location | Responsibility |
| --- | --- |
| `frontend/src/api`, `types`, `hooks/queries.ts` | REST fetches, response shapes, query keys and cancellation |
| `frontend/src/pages` | Library and workspace routes |
| `frontend/src/components/ui`, `layout`, `challenges` | Shared controls, navigation and catalog presentation |
| `frontend/src/components/workspace`, `hooks/useFileTabs.ts` | Issue, tree, file tabs, source preview, pane layout and saved results |
| `frontend/src/styles`, `utils` | Tailwind tokens, layout styles, and repository-tree helpers |
| `frontend/tests` | Test setup and live browser verification |

## How the backend is connected

```mermaid
flowchart LR
    C["Local HTTP client"] -->|"Save draft, submit revision, poll"| A["Django REST API"]
    A -->|"Read drafts and results, enqueue snapshot"| DB[("Platform SQLite")]
    W["Worker process"] -->|"Claim oldest job, save outcome and progress"| DB
    W -->|"Execute fixed test command on snapshot"| D["Disposable Docker container"]
    D -->|"JSON report and bounded text"| W
    D --> T[("In-memory exercise SQLite")]
```

```mermaid
stateDiagram-v2
    [*] --> queued: Accepted revision
    queued --> running: Claim and record start
    running --> passed: Complete passing suite
    running --> failed: Learner error or incomplete suite
    running --> timed_out: Execution deadline
    running --> error: Infrastructure failure or interrupted worker
    passed --> [*]
    failed --> [*]
    timed_out --> [*]
    error --> [*]
```

The API uses one transaction to check the submitted revision and insert a Run
containing a copy of the editable files. It returns HTTP 202 immediately. The
worker selects the oldest queued row in a short SQLite IMMEDIATE transaction
and conditionally changes its status from `queued` to `running`. It commits
before starting Docker. Another short transaction stores the outcome and, on
the first valid pass, updates progress. Later edits, resets, and retries leave
previous run records intact.

## Submit and poll with curl

Run these commands while both processes are active. The first request captures
the CSRF cookie for subsequent writes. This example saves an always-empty view,
submits that exact revision, polls until completion, and restores the starter.
Use a fresh draft or one you are comfortable replacing.

```sh
api=http://127.0.0.1:8000/api
challenge="$api/challenges/public-feed"
cookies=$(mktemp)

curl -fsS -c "$cookies" "$api/challenges/"
csrf=$(awk '$6 == "csrftoken" { print $7 }' "$cookies")

detail=$(curl -fsS "$challenge/")
revision=$(printf '%s' "$detail" | .venv/bin/python -c 'import json,sys; print(json.load(sys.stdin)["revision"])')

edit=$(.venv/bin/python -c 'import json,sys; print(json.dumps({"base_revision": int(sys.argv[1]), "files": {"posts/views.py": "from django.http import JsonResponse\n\ndef public_feed(request):\n    return JsonResponse({\"posts\": []})\n"}}))' "$revision")
saved=$(curl -fsS -X PUT -b "$cookies" -H "X-CSRFToken: $csrf" \
  -H 'Content-Type: application/json' -d "$edit" "$challenge/draft/")
revision=$(printf '%s' "$saved" | .venv/bin/python -c 'import json,sys; print(json.load(sys.stdin)["revision"])')

run=$(curl -fsS -b "$cookies" -H "X-CSRFToken: $csrf" \
  -H 'Content-Type: application/json' -d "{\"revision\":$revision}" "$challenge/runs/")
run_id=$(printf '%s' "$run" | .venv/bin/python -c 'import json,sys; print(json.load(sys.stdin)["id"])')

for attempt in $(seq 1 45); do
  current=$(curl -fsS "$api/runs/$run_id/") || break
  status=$(printf '%s' "$current" | .venv/bin/python -c 'import json,sys; print(json.load(sys.stdin)["status"])')
  case "$status" in
    queued|running) sleep 1 ;;
    *) printf '%s\n' "$current" | .venv/bin/python -m json.tool; break ;;
  esac
done

curl -fsS -b "$cookies" -H "X-CSRFToken: $csrf" -H 'Content-Type: application/json' \
  -d "{\"base_revision\":$revision}" "$challenge/reset/"
rm -f "$cookies"
```

The empty view should report `failed` with one passing test. The run response
includes revision, lifecycle timestamps, duration in milliseconds and a
`result` object with summary, individual test outcomes, traceback locations and
captured output. The result is null while queued or running. Saving and
resetting each increment the draft revision. A stale write or run request
returns HTTP 409 with `current_revision`. Each accepted run POST creates a new
attempt. A retry after a lost HTTP response can therefore create a second
attempt for the same revision.

## Test and inspect

```sh
make test
make test-integration
```

The first command runs API, queue, and execution-engine unit tests. The second
also runs the real Docker tests and a separate-process API and worker demo on an
ephemeral loopback port with a temporary database. The demo runs the starter,
reference, syntax error, infinite loop, recovery submission, and edit-after-queue
cases. It also kills and restarts its own worker to check orphan cleanup, and
verifies the next run succeeds.

You can run the Docker engine directly without the API or queue. An optional
`--snapshot path.json` supplies a JSON map from editable project paths to
complete file contents. Exercise manifests declare expected unittest IDs and
can set `settings_module` if they use a module other than `blog.settings`.

```sh
.venv/bin/python backend/manage.py execute_snapshot public-feed --challenge-version 1
```

## Recovery and limits

- A process lock tied to the local database file keeps one worker per database.
  Startup under that lock marks interrupted running jobs as `error`. Their
  duration is unknown. Completed jobs remain terminal. Submit a new attempt to
  retry an infrastructure error.
- Recovery removes containers with this queue's Docker label and temporary
  project copies with its directory prefix. If Docker is unavailable, the
  worker logs the cleanup failure and retries when idle or between jobs.
  Short SQLite lock conflicts receive bounded retries with backoff. If result
  persistence still fails, the worker exits and restart recovery handles the job.
- The container runs as a non-root user, with networking disabled, a read-only
  project, disposable SQLite, writable temporary storage, one CPU, 512 MiB RAM,
  and a 64-process limit. Execution times out after 15 seconds. The engine
  captures up to 64 KiB of test output. Learner code and the test harness
  share a process. This is trusted local practice. Public deployment would
  need a separate isolation and abuse-prevention review.
- The file lock and queue assume one local host, one filesystem and a stable
  Docker context. SQLite serializes writes. To support multiple users, add
  identity and ownership to drafts, runs and progress, then revisit quotas,
  fairness, and authorization. If one execution process becomes a bottleneck,
  move queue coordination to infrastructure that supports distributed claims,
  and run isolated executors on dedicated hosts.
