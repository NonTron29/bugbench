# Bugbench | Django debugging practice

## What to build

Build a site where a learner takes a bug report, investigates a small Django repository, fixes the code, and runs the project's tests. Each exercise should teach one debugging skill the learner can reuse in a real codebase.

**The first milestone is one complete exercise.** A learner opens “Draft posts appear in the public feed,” reproduces the failure, traces the request from URL to view to queryset, edits the view, and gets three passing tests. Afterward, they can explain which records the original query returned and why a regression test matters.

Use this document as the implementation brief. Start with the first exercise and its tests. Add the other exercises once the full edit, run, and review cycle works.

## Scope and defaults

- Build for one learner on a local machine. Start the app and runner once, then do every exercise in the browser.
- Ship three curated repositories, each with a realistic issue, readable tests, three progressive hints, and a worked explanation.
- Use real Python, Django, and SQLite. Grade behavior by running the test suite. Accept any implementation that satisfies the contract.
- Save drafts, attempts, and completed challenges across refreshes and restarts.
- Defer accounts, public code execution, arbitrary GitHub imports, AI tutoring, leaderboards, and payments. Keep the first release small enough to finish.

## Learner experience

### Challenge library

Show a short list with a title, difficulty, skill, estimated time, and status for each exercise. Use **Start**, **Resume**, or **Review** as the main action. Show progress as “1 of 3 solved.” Keep every challenge accessible from the start.

| Order | Bug report | Skill | Difficulty | Target time |
| --- | --- | --- | --- | --- |
| 1 | Draft posts appear in the public feed | Trace a request and filter an ORM queryset | Easy | 10 min |
| 2 | An unknown book ID returns a server error | Read a traceback and map a missing object to HTTP 404 | Easy | 15 min |
| 3 | The order list runs a query for every customer | Inspect query counts and load foreign keys efficiently | Medium | 25 min |

### Debugging workspace

Open directly into the issue. Keep the learner's code and test evidence visible together.

| Area | Behavior |
| --- | --- |
| Top bar | Show the challenge title, save state, **Run tests**, and **Reset**. Support Cmd/Ctrl + Enter to run. |
| Left pane | Show the bug report, reproduction steps, expected behavior, and a collapsible repository tree. Mark read-only files with a lock. |
| Center pane | Use a Python editor with tabs, syntax highlighting, indentation, undo, and line numbers. Preserve each file's cursor position. |
| Bottom pane | Show a test summary and expandable results. Lead with the first failure, expected and actual values, and clickable project file locations. Keep raw output available. |
| Help panel | Reveal one hint per click. Offer the explanation and reference diff after success or an explicit **Show solution** action. Never overwrite the draft when showing a solution. |

On narrow screens use Issue, Code, and Results tabs. Keep the run action accessible. Announce test completion to screen readers and use text alongside status colors.

### Practice loop

1. Let the learner reproduce the bug with **Run tests** before changing anything. Show “No runs yet” until a real run finishes.
2. Open the relevant source line when the learner clicks a traceback frame. Keep tests readable so the learner can inspect the assertion.
3. Autosave edits after 500 ms of inactivity. Flush pending changes before a run. Never lose a draft on a failed save.
4. Run a snapshot of the saved revision. If the learner keeps typing, label the result “Earlier revision” and invite a rerun.
5. On a passing run, show the root cause, the fix, the regression test that protects it, and one short reflection question. Offer **Next challenge**.
6. Confirm reset before replacing the draft. Reset preserves attempt history and prior completion. Viewing the solution alone never earns a pass.

## Architecture

Use a React and TypeScript frontend with Vite and CodeMirror 6, a Django REST Framework API, and a single Python runner process. SQLite stores the platform's state and the queue of pending runs. Each test run gets a separate disposable Django database.

```mermaid
flowchart TD
    UI["Browser workspace"] -->|"Load, save, run, poll"| API["Django REST API"]
    API -->|"Drafts and run records"| DB[("Platform SQLite")]
    API -->|"Read approved files"| REPO["Versioned challenges"]
    RUN["Local runner process"] -->|"Claim job and write result"| DB
    RUN -->|"Read starter and tests"| REPO
    RUN -->|"Copy snapshot and start"| BOX["Temporary Docker container"]
    BOX -->|"Test results"| RUN
    BOX --> TESTDB[("Disposable SQLite")]
```

### Responsibility boundaries

- **Browser** owns the editor, issue display, keyboard shortcuts, and result navigation. It sends edited text and a revision number. It never chooses a shell command, image, or test target.
- **Django API** validates files against the challenge manifest, stores the draft, creates run records, and serves results. Keep Docker access out of the web process.
- **Runner** runs as a separate Django management command. It claims one queued record at a time, assembles a clean repository, runs the fixed test command, and records the result. A database row is enough for the initial queue.
- **Challenge repository** contains source files, a read-only test suite, a manifest, and an explanation. Keep reference fixes outside the learner's test workspace.
- **Container** executes one attempt. It receives the challenge and draft snapshot only. The platform database, credentials, and other attempts stay outside it.

### What happens when someone clicks Run tests

```mermaid
sequenceDiagram
    participant B as Browser
    participant A as Django API
    participant W as Runner
    participant C as Container
    B->>A: Save changes with base revision
    A-->>B: Saved revision 8
    B->>A: Run revision 8
    A-->>B: 202 Accepted with run ID
    W->>W: Claim queued snapshot from SQLite
    W->>C: Start fresh project and run tests
    loop While queued or running
        B->>A: Fetch run status
        A-->>B: Current status
    end
    C-->>W: Results and exit status
    W->>W: Persist result and remove container
    B->>A: Fetch final result
    A-->>B: Summary, failures, and project frames
```

## Repository layout

```text
frontend/
  src/
    pages/                  ChallengeLibrary, Workspace
    components/             FileTree, CodeEditor, TestResults, HelpPanel
    api/                    Typed requests and polling
backend/
  manage.py
  config/                   Django settings and URLs
  practice/                 Models, serializers, API views, challenge loader
  practice/management/commands/
    run_worker.py           Local queue consumer
  runner/                   Snapshot assembly, container lifecycle, result parsing
  tests/                    API and worker tests
challenges/
  public-feed/
    challenge.json          Issue, file permissions, hints, test identifiers
    starter/                Runnable Django project including tests
    review/                 Reference diff and explanation
  missing-book/
  order-queries/
runtime/
  Dockerfile                Pinned Python and Django test environment
  test_runner.py            Structured Django test reporting
e2e/                        Browser tests for complete practice sessions
README.md                   Setup, start, stop, and challenge-authoring instructions
```

## First exercise to implement

**Issue** — Draft posts appear in the public feed

**Report shown to the learner**

> I saved a post as a draft, then opened the public feed. My draft was already visible. Published posts should appear newest first. If there are only drafts, the feed should be empty.

**Reproduce** — Create one draft and one published post, request `GET /api/posts/`, and inspect the response. The tests create these records automatically.

**Files** — Include `manage.py`, project settings and URLs, `posts/urls.py`, `posts/models.py`, `posts/views.py`, and `posts/tests.py`. Make only `posts/views.py` editable for this exercise. Define a Post with a title, an `is_published` boolean defaulting to false, and a creation timestamp.

**Starter code in `posts/views.py`**

```python
from django.http import JsonResponse

from .models import Post


def public_feed(request):
    posts = Post.objects.order_by("-created_at", "-pk")
    return JsonResponse({"posts": list(posts.values("id", "title"))})
```

**Regression test in `posts/tests.py`**

```python
from django.test import TestCase

from .models import Post


class PublicFeedTests(TestCase):
    def test_excludes_drafts(self):
        Post.objects.create(title="Work in progress")
        post = Post.objects.create(title="Hello", is_published=True)

        response = self.client.get("/api/posts/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.json()["posts"],
            [{"id": post.pk, "title": "Hello"}],
        )
```

Implement all three tests. Give timestamps explicit values in the ordering test to avoid depending on execution speed.

| Test | Data | Starter result | Required behavior |
| --- | --- | --- | --- |
| test_excludes_drafts | One draft and one published post | Fail | Only the published post appears |
| test_orders_newest_first | Two published posts | Pass | Both appear, newest first |
| test_only_drafts | Two drafts | Fail | HTTP 200 with an empty posts list |

**Hint 1** — Trace the URL to the view. Where does the view decide which rows belong in the response?

**Hint 2** — Compare ordering records with restricting which records are retrieved.

**Hint 3** — Investigate `QuerySet.filter()` and the `Post.is_published` field.

**Review, revealed on request or after success** — The view sorted every row, including drafts. Apply `.filter(is_published=True)` before ordering. The mixed-data test catches leaks, while the ordering test prevents an empty response from passing as a fix.

**Reflection** — Why would a test containing only published posts fail to catch this bug?

### Remaining exercise contracts

- **Missing book** — A detail view uses `Book.objects.get(pk=pk)` without handling a missing record. Test a valid ID, an unknown ID, and a malformed URL. Require a 200 response with the correct book for a valid ID and 404 for the other two. Teach how to follow a traceback and distinguish URL matching from object lookup.
- **Order queries** — A view reads `order.customer.name` inside a loop over orders. Use a plain Django view with no unrelated database middleware. Create fixtures outside the measured block. Check exact JSON output and enforce one query with both one order and twenty orders from distinct customers. Explain how `select_related()` changes the SQL.

## Data model

Keep challenge content in versioned files. Store only learner state and immutable run snapshots in the platform database.

| Record | Required fields | Rules |
| --- | --- | --- |
| Draft | challenge_slug, challenge_version, revision, files_json, updated_at | One per challenge version. Increment revision on save and reset. |
| Run | UUID, challenge_slug, challenge_version, revision, snapshot_json, status, result_json, created_at, started_at, finished_at | Snapshot is immutable. Index status and created_at for queue lookup. |
| Progress | challenge_slug, challenge_version, hints_seen, solution_seen, first_passed_at | A successful run sets first_passed_at once. Derive attempt count from runs. |

Use `queued → running → passed / failed / timed_out / error`. Treat an assertion failure, syntax error, or exception in learner code as a failed attempt. Reserve `error` for infrastructure problems. Preserve the last good draft after every outcome.

## API contract

All routes use the `/api/` prefix. Resolve challenge slugs from the curated catalog. Return only the files declared visible in the manifest.

| Method and path | Purpose |
| --- | --- |
| GET /challenges/ | List exercises and progress. |
| GET /challenges/{slug}/ | Return issue, file tree, current draft, permissions, revision, and latest run ID. |
| PUT /challenges/{slug}/draft/ | Accept base_revision and a map of changed files to text. Return the new revision or 409 on conflict. |
| POST /challenges/{slug}/runs/ | Atomically snapshot the requested revision and return 202 with run ID. Reject stale revisions. |
| GET /runs/{id}/ | Return status and, when complete, structured test results. |
| GET /challenges/{slug}/runs/ | List current-version attempt summaries by page. |
| GET /runs/{id}/snapshot/ | Read the submitted editable files for a matching challenge version. |
| GET /challenges/{slug}/hint/ | Return only previously revealed hints. |
| POST /challenges/{slug}/hint/ | Reveal the explicitly requested next level and record progress. |
| POST /challenges/{slug}/solution/ | Record the reveal and return the explanation and reference diff. |
| POST /challenges/{slug}/reset/ | Check base_revision and restore starter files as a new revision. |

Poll every second while a run is active. Stop polling when it finishes or the workspace closes. Reconnect to the latest run when the workspace reopens. On a save conflict, preserve unsaved text and let the learner compare it with the saved revision.

An illustrative result for the first exercise follows. Include a separate result for every test, even when it passes.

```json
{
  "id": "bc42a0cc-a1d6-45d5-bece-c8ab71305c8b",
  "revision": 8,
  "status": "failed",
  "duration_ms": 842,
  "summary": { "total": 3, "passed": 1, "failed": 2 },
  "tests": [
    {
      "name": "test_excludes_drafts",
      "status": "failed",
      "message": "Expected 1 published post. Received 2 posts.",
      "frames": [{ "file": "posts/tests.py", "line": 13 }]
    },
    { "name": "test_orders_newest_first", "status": "passed" },
    {
      "name": "test_only_drafts",
      "status": "failed",
      "message": "Expected an empty list. Received 2 drafts."
    }
  ]
}
```

## Runner implementation rules

1. Pin a compatible Python and Django version in the runtime image. Install dependencies during the image build. Provide one documented setup command and one local start command.
2. Accept only exact editable paths listed in the manifest. Reject unknown paths, read-only edits, symlinks, and drafts over 128 KiB. Never accept shell commands or uploaded dependencies.
3. Start from a fresh copy of the specified starter version, overlay the saved snapshot, and run the fixed `python manage.py test --noinput` command with a custom Django test runner configured in settings.
4. Use a non-root, disposable container with networking disabled, a read-only project, writable temporary storage, and no host secrets or Docker socket. Start with one CPU, 512 MiB RAM, 64 processes, a 15-second execution timeout, and a 64 KiB output limit.
5. Capture per-test results with Django's test runner and Python's unittest result hooks. Report project-relative frames. Render output as plain text. Preserve import and syntax errors even when test discovery fails.
6. Require a successful process exit and a passing result for every expected test. Empty, skipped, or incomplete suites cannot mark a challenge solved. Show infrastructure failures separately with a retry option.
7. Remove the container and temporary files on every exit path. After a worker restart, clean up abandoned jobs and mark interrupted runs as errors. Never fall back to executing drafts on the host.

**Deployment boundary** — This MVP is for a trusted learner running locally. Bind the app to loopback. Keep Django's CSRF protection enabled and use a same-origin frontend proxy. Public submissions require a separate execution isolation and abuse-prevention review before launch. Treat results as practice feedback, with no competitive scoring.

## Build order and acceptance checks

| Milestone | Build | Verify before moving on |
| --- | --- | --- |
| 1. Reproduce the bug | Public-feed starter, fixtures, tests, reference fix | Starter passes exactly 1 of 3. Reference fix passes 3 of 3. Always returning an empty list fails. |
| 2. Run attempts | Snapshot API, worker, container, structured results | Syntax errors identify the file. An infinite loop times out. The next clean attempt still runs. |
| 3. Complete the workspace | File tree, editor, autosave, run button, results | A learner can solve the first issue in the browser. Refresh restores the draft. Edits during a run cannot change its snapshot. |
| 4. Teach and track | Hints, review, reset, progress, library | Revealing a solution leaves the draft untouched. A pass survives reset. A stale save cannot overwrite another tab's edits. |
| 5. Expand and ship | Other two repositories, setup instructions, end-to-end tests | Every starter has the intended failures. Every reference fix passes. A fresh checkout can complete all three exercises. |

### Definition of done

- [ ] A learner can reproduce, diagnose, fix, and explain each bug without opening a separate IDE.
- [ ] Tests execute the edited Django code. No solution-string comparisons or simulated pass counters are used.
- [ ] The API rejects edits to tests and files outside the editable set.
- [ ] A failed run, timeout, refresh, or worker restart preserves saved work.
- [ ] Automated checks cover starter failures, reference fixes, runner cleanup, and the full browser workflow for the first challenge.
- [ ] The README explains local setup, how to add a fourth challenge, and the limits of local execution.
