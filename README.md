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

With Docker running, install the runtime and locked frontend dependencies once.
Use Python 3.13 and a supported Node release that meets the version in
`frontend/package.json`.

```sh
make setup
make frontend-install
make dev
```

Open `http://127.0.0.1:5173`. The dev command applies pending migrations and
starts Django, the Docker worker, and Vite. Ctrl+C stops all three and gives
the worker time to finish any active attempt and clean up. Set
`BUGBENCH_API_PORT` and `BUGBENCH_FRONTEND_PORT` to use different loopback
ports. The individual `make run`, `make worker`, and `make frontend`
commands are also available. When running Vite by itself,
`BUGBENCH_API_TARGET` can point its same-origin `/api/` proxy at a different
local Django address. Django still enforces CSRF and allowed hosts.

### Debug from the workspace

1. Open public-feed and select **Run Tests** to reproduce the failure. Open
   a failure in **Test Results** or switch to **Output** for the raw log.
2. Select a traceback location to open and focus the corresponding file.
   The editor flashes the target line. An earlier-revision warning means
   that line numbers may have shifted.
3. Open an editable file, make a change, and watch the toolbar. Autosave waits
   500 ms after the last edit. **Cmd/Ctrl+S** saves immediately. Tests and other
   locked files support selection, reading, and search. Use **Cmd/Ctrl+F** for
   editor search. Press **Option+Shift+M** on macOS or **Ctrl+M** elsewhere to
   toggle whether Tab indents or moves focus.
4. Select **Run Tests** or press **Cmd/Ctrl+Enter**. The workspace flushes
   the draft before asking Django to freeze its confirmed revision. Polling
   stops on completion or when you leave. Reopening reconnects to the latest
   run. You can continue editing while it runs.
5. If two tabs save against the same revision, the stale tab keeps its text
   and offers **Compare drafts**. Select the saved draft or explicitly keep
   and save your changes. The browser also keeps an unconfirmed recovery
   copy in that tab's session storage while it is available.
6. **Reset** restores the starter, clears old editor undo history, and
   preserves attempts and earned completion. It asks before discarding edits.

Desktop dividers support mouse and keyboard resizing. The toolbar can collapse
and restore the sidebar and test results, and pane sizes persist in browser
storage. Narrow screens also move the editor and results into the workspace tab bar.

### Frontend verification

```sh
make frontend-test
make frontend-build
cd frontend
npx playwright install chromium
cd ..
make frontend-browser-test
make frontend-debugging-test
make frontend-explorer-test
```

The production build also runs the strict TypeScript checker. Playwright
starts Django and Vite using an isolated temporary database and saves
screenshots under `frontend/test-results/`. It verifies 1440×900, 1280×800,
1024×768, and 390×844 layouts. For a run featuring real Docker output, build
the runtime with `make setup`. The debugging target runs the full desktop
edit, save, run, traceback, reset, and conflict workflow using a real worker.
You can select an installed Chrome with `BUGBENCH_BROWSER_CHANNEL=chrome`.

### Frontend layout

| Location | Responsibility |
| --- | --- |
| `frontend/src/api`, `types`, `hooks/queries.ts` | REST fetches, response shapes, query keys and cancellation |
| `frontend/src/pages` | Library and workspace routes |
| `frontend/src/components/ui`, `layout`, `challenges` | Shared controls, navigation and catalog presentation |
| `frontend/src/components/workspace`, `hooks/useFileTabs.ts` | Issue, tree, CodeMirror state, pane layout and debugging console |
| `frontend/src/components/testing` | Test lessons, fixture and request previews, and expected-versus-actual evidence |
| `frontend/src/workspace/draft.ts`, `hooks/useDraft.ts`, `hooks/useExecution.ts` | Draft serialization, conflict recovery, navigation guard and run orchestration |
| `frontend/src/styles`, `utils` | Tailwind tokens, layout styles, and repository-tree helpers |
| `frontend/tests` | Test setup and live browser verification |

## Investigate tests

Open **Tests** before running code to read what each Django test arranges,
does, and asserts. Fixture rows are illustrative. The live **Test Results**
and **History** panels use values captured by Django inside Docker. **View Test
Source** opens the real read-only Python method and highlights its source range.
Opening it keeps the editor state for your application file.

A failed equality assertion can show its recorded expected and actual values
side by side or as a unified diff. JSON object key order is ignored in the
comparison. List order is preserved. **Not reached** means a later straight-line
assertion had no evidence after an earlier assertion stopped the test. For an
older attempt, an unsupported assertion, or a discovery error, inspect the
available message, source frames, or **Output**.

`GET /api/challenges/{slug}/tests/?version=1` returns the installed version’s
approved test definitions and AST source ranges. The version query is optional.
Requests for another version return 404. `GET /api/runs/{id}/` keeps its existing
contract and may add `assertions`, `duration_ms`, `error_type`, and `outcome`
to individual records. An absent assertion array means evidence is unavailable.
No database migration is required. Refresh the runtime with `make setup`
to enable live assertion collection on an existing install.

Run `BUGBENCH_BROWSER_CHANNEL=chrome make frontend-explorer-test` with Docker
running to exercise the real API, worker, explorer, and history in Chrome.
The [challenge-authoring guide](docs/challenge-authoring.md) describes the
metadata schema, supported assertion methods, and evidence limits.

### Write and run your own tests

In the **Tests** tab, select **Edit my tests** to open `my_tests.py`.
Add methods whose names start with `test_` to a Django `TestCase` class, then
select **Run my tests**. Bugbench saves the draft first and runs that script
inside Docker against the same revision of your application code. You can
review the result under **History**. Passing personal tests does not unlock
the challenge.

The toolbar’s **Run Tests** action checks the locked challenge suite. Bugbench
keeps the personal script out of that run. Both kinds of attempts preserve
their submitted revisions. **Reset draft** restores the personal test template
along with the exercise code and keeps attempt history.

On an existing install, run `make setup` once to rebuild the Docker runtime and
migrate stored runs. The live browser regression command is
`BUGBENCH_BROWSER_CHANNEL=chrome make frontend-personal-tests`.

## Learn from your attempts

- Reveal one hint at a time in **Hints**. Previously revealed hints survive
  refresh and have no effect on whether the challenge is solved.
- Open **Solution** to compare starter and draft. The explanation and reference
  become available after a pass or an explicit reveal. Use **Show Explanation**
  in the reflection when you are ready to read the model answer.
- Open **History** to inspect real submissions, newest first. Each attempt has
  its own results, output, and read-only submitted source. Comparing an attempt
  with your draft leaves editor state intact.
- A first pass records completion. Reset restores the starter and clears the
  current editor undo history while preserving your attempts, hints, and pass.

### Learning API

| Method and route | Response and access |
| --- | --- |
| GET `/api/challenges/{slug}/hint/` | Total hint count and revealed cards only |
| POST `/api/challenges/{slug}/hint/` | Submit `{"level": 1}` for the next card. Repeating a level is safe. Skipping a level returns 409 |
| POST `/api/challenges/{slug}/solution/` | Record the view and return Markdown, the reference diff and files, and reflection question. An unsolved and unrevealed challenge requires `{"confirmed": true}` |
| GET `/api/challenges/{slug}/reflection/` | Model answer after the solution has been opened |
| GET `/api/challenges/{slug}/starter/` | Original text of editable files for comparisons |
| GET `/api/challenges/{slug}/runs/?page=1` | Up to ten current-version attempt summaries and page numbers |
| GET `/api/runs/{id}/` | Status and detailed test results |
| GET `/api/runs/{id}/snapshot/` | Submitted content restricted to editable files of the installed matching version |

Challenge list and detail responses include derived attempts, successful
attempts, most recent attempt, and best test count. Only the hint count,
solution-view flag, and first-pass timestamp are stored as learner progress.
The normal challenge detail carries no protected material.

Challenge metadata and source stay in `challenge.json` and `starter/`.
The `review/` directory carries the three hints, explanation, reference diff,
and reflection. Validate it with `.venv/bin/python backend/manage.py validate_challenges`.
See the [challenge-authoring guide](docs/challenge-authoring.md) for the
manifest and review formats and ways to verify a new exercise.

To verify the learning flow in Chrome, run
`BUGBENCH_BROWSER_CHANNEL=chrome make frontend-learning-test`. It uses fresh
temporary databases for the unsolved reveal flow and the real Docker
submission flow.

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

### Validate curriculum content

Run `make validate-challenges-fast` for the catalog, test metadata, and review
files. Run `make validate-challenges` with Docker running to exercise the
starter, reference, and incorrect variants in separate containers. Add
`SLUG=missing-book` to either command to check one exercise.

See the [curriculum overview](docs/curriculum.md) for the exercises currently
available in recommended order.

Use `make validate-challenges VALIDATION_FLAGS=--personal` to include the
protected author regression examples. The comparison checks that each example
fails with an assertion against its starter and passes against its reference.
It does not evaluate the quality of arbitrary learner-written tests.

Run `BUGBENCH_BROWSER_CHANNEL=chrome make frontend-curriculum-test` for the
full local browser workflow on a temporary database. Rebuild the runtime via
`make setup` on existing installations to include the pinned DRF dependency.
