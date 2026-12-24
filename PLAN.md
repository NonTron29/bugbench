# Bugbench implementation plan

The first deliverable is one complete browser session for **Draft posts appear in the public feed**. Milestones 1–4 build that session in testable steps. Start the other exercises only after the learner can reproduce the leak, trace it, fix it, pass all three tests and explain why the mixed-data test matters.

## Local environment checked on 2026-12-22

| Component | Observed | Implication |
| --- | --- | --- |
| Workspace | macOS 26.6.2 on arm64, Git 2.50.1, make available. Only AGENTS.md tracked before planning | No existing app, dependency manifests or lockfiles to preserve |
| Python | Active python3 is 3.13.5, pip 25.3, venv available, bundled SQLite 3.49.1 | Multiple interpreters on PATH. Create a project .venv from the selected interpreter. Django and Django REST Framework are absent from the active interpreter |
| Frontend | Node 24.11.1, npm 11.6.2, empty local npm tree | Install React, TypeScript, Vite, CodeMirror 6 and browser test tooling locally when needed |
| Docker | Docker Desktop installed, CLI 29.8.2, desktop-linux context. Both the selected socket and /var/run/docker.sock were missing | Engine availability is unverified. Start Docker Desktop and require docker version to report a server before running container checks |

No packages installed or services started during planning. Choose compatible patch versions at setup, pin Python and Django in the runtime, match Django in the backend and commit dependency locks. Verify the image builds and runs on Apple Silicon.

## Architecture and communication

Keep the proposed stack. Three long-lived local processes suffice. Vite serves the editor, Django handles HTTP, and one Django management command consumes jobs. Only the worker needs Docker access. A container exists for one attempt.

1. React requests the challenge through Vite's same-origin /api/ proxy. Django reads approved files from the manifest and overlays the learner's saved draft from platform SQLite. The response includes permissions, revision and latest run ID.
2. After 500 ms idle, the editor sends changed text and base_revision by PUT. Django validates and saves the merged draft, then returns the new revision. Run tests waits for pending saves and posts that revision.
3. Django checks the revision and inserts a queued Run with a frozen copy of the editable files in one transaction. HTTP 202 returns the run UUID immediately. A queued row is the message to the worker.
4. The worker claims the oldest queued row, commits running status, copies the matching starter into a fresh temporary directory and overlays the snapshot. Docker runs the fixed test command against this read-only copy. Django's test client calls /api/posts/ inside the exercise. That URL never goes through the platform API.
5. Tests create records in disposable SQLite inside the container. The worker captures test results and exit status, removes the container and temporary files, then stores the outcome in platform SQLite. A pass also records first completion in the same transaction.
6. React polls GET /api/runs/{id}/ every second while active, stops on completion or navigation and reconnects on reopen. A result belongs to its snapshot. If the editor has unsaved changes or a newer revision, show **Earlier revision** and offer a rerun.

## Design decisions and failure modes

| Risk | MVP decision |
| --- | --- |
| SQLite writes compete with autosave | Keep transactions short. Use an IMMEDIATE transaction for each draft write or snapshot and a conditional status update for each run claim. Close the transaction before Docker runs. Enforce one worker with a local process lock before restart cleanup. |
| Two tabs or slow saves overwrite work | Serialize saves, acknowledge only the text sent and retain subsequent edits. On HTTP 409 stop autosave, fetch the saved copy for comparison and require explicit reconciliation. Keep a per-tab recovery copy until acknowledged. |
| Changing a starter changes a queued run | Key state by slug and version. Bump the version when starter or tests change. If the exact version is unavailable, return an infrastructure error. Never silently use a newer starter. |
| Anonymous writes bypass intended CSRF checks | Bind both servers to loopback, preserve the browser host through the proxy, issue a CSRF cookie on load and explicitly enforce token checks on unsafe DRF requests, including anonymous ones. Test missing and valid tokens. |
| Broken imports prevent normal test reporting | Capture bounded raw output alongside structured results. Parse project locations for early errors and distinguish tests that never ran from passes. Keep learner failures separate from Docker failures. |
| A timeout leaves a container running | Give each container a project label and run UUID. Force removal on timeout and in final cleanup. On restart reconcile only this project's abandoned resources and running rows. Leave queued rows available. |
| Extra infrastructure adds maintenance | Use the existing Run table, one-second polling, direct typed requests and component state. Defer Redis, Celery, WebSockets, multiple workers, accounts, remote imports and public hosting. |

## Milestones

Each milestone depends on the preceding acceptance checks. Add automated checks alongside the behavior they cover.

### 1. Reproduce the public-feed bug

**Depends on** a reachable Docker engine and a pinned minimal Python/Django image.

- [x] Build the runtime image with dependencies installed at build time. Use the standard Django runner for the first fixture checks.
- [x] Create challenges/public-feed with the supplied report, steps, expected behavior, two hints, visible paths, editable posts/views.py and expected test IDs. Keep the reference diff, explanation and reflection under review/ outside starter/.
- [x] Add manage.py, settings, project and app URLs, Post model and supplied buggy view. Use a default-false publication flag and a timestamp that accepts explicit fixture values.
- [x] Test mixed data, newest-first published posts and drafts alone through the Django client. Insert the newer post first so increasing IDs cannot substitute for timestamp ordering. Check response status and exact JSON.
- [x] Run the starter, reference patch and an always-empty variant in separate disposable copies.

**Accept when** only test_orders_newest_first passes on the starter, the reference passes 3/3 and the empty variant fails both tests requiring published posts. Confirm GET /api/posts/ resolves to public_feed.

**Verified on Apple Silicon with Docker Desktop.** The runtime built with Python 3.13.11 and Django 5.2.20. The local .venv uses Python 3.13.5 and the same Django pin. Each variant ran in a separate container against fresh SQLite.

| Variant | Excludes drafts | Newest first | Only drafts | Passed |
| --- | --- | --- | --- | --- |
| Starter | Fail | Pass | Fail | 1/3 |
| Reference patch | Pass | Pass | Pass | 3/3 |
| Always empty | Fail | Fail | Pass | 1/3 |

Django resolved GET /api/posts/ to public_feed. The reference patch was applied only to a disposable copy.

### 2. Save and execute real attempts

#### 2A. Platform backend and API

**Depends on** the verified public-feed manifest and starter from milestone 1.

- [x] Add the separate Django REST Framework project, platform SQLite database and migrations for Draft, Run and Progress. Scope state to challenge slug and version. Derive attempts from runs.
- [x] Load the curated catalog and serve only manifest-declared files. Implement list, detail, draft, queue, run status and reset endpoints.
- [x] Enforce CSRF, the exact editable-path allowlist and a 128 KiB limit on merged draft text. Serialize revision checks and writes in short SQLite IMMEDIATE transactions.
- [x] Queue a copy of the requested draft revision. Verify that edits and reset preserve old snapshots, attempts and completion.

**Verified** with 18 backend tests, migration checks, all six curl calls against a temporary SQLite database, and both public-feed baselines. The current run endpoint returns a queued row with a null result.

#### 2B. Execute and report one snapshot

**Depends on** 2A and the pinned runtime from milestone 1.

- [x] Add the standalone engine and manual execute_snapshot command. Match the requested challenge version, revalidate editable paths, copy the starter, and overlay the snapshot outside the challenge repository.
- [x] Run a fresh container with the fixed Django command, disposable SQLite, non-root execution, disabled networking, a read-only bind mount and root filesystem, writable temporary storage, one CPU, 512 MiB RAM, 64 processes, 15 seconds, and 64 KiB of captured output.
- [x] Capture per-test unittest results, assertion messages, project-relative frames, duration and bounded text. Require exit zero and a complete passing suite. Distinguish learner failures, timeouts and infrastructure errors.
- [x] Clean up containers and project copies on completion, execution failure, timeout and handled interruption. Verify the baseline, reference, always-empty response and failure paths in automated tests.

**Verified** with 34 tests, including all 18 existing platform tests and eight live Docker cases. The public-feed starter passed 1/3, the reference passed 3/3, and the empty response passed 1/3. A clean attempt passed after a timeout, and the integration checks found no leftover containers.

#### 2C. Connect execution to the queue

**Depends on** the tested engine from 2B.

- [x] Add the run_worker command with FIFO claims, a configurable empty-queue delay, a one-job mode and graceful shutdown.
- [x] Run Docker outside database transactions. Store terminal results and the first successful completion in one transaction. Expose available results and duration through the existing run status route.
- [x] Use conditional SQLite updates and bounded lock retries. Protect restart recovery with one process lock per database. Reconcile interrupted runs and remove resources scoped to that queue.
- [x] Add Make commands and verify the full HTTP submission lifecycle with separate API and worker processes, a temporary platform database and real Docker.

**Verified.** All 45 backend tests passed with Docker enabled, including the 34 previous tests. The separate-process demonstration observed the following results.

| Case | Terminal status | Evidence |
| --- | --- | --- |
| Starter | failed | 1/3 passed |
| Reference | passed | 3/3 passed |
| Invalid Python | failed | SyntaxError and a posts/views.py frame |
| Infinite loop | timed_out | About 15.1 seconds including cleanup |
| Valid submission after timeout | passed | 3/3 passed |
| Saved a newer draft after queueing | passed | Submitted revision 5 passed 3/3 while draft revision 6 remained saved |
| Worker killed during execution | error | Restart removed one abandoned container and its workspace. The next submission passed 3/3 |

Polling returned running status during execution. A second worker was refused while the first owned the queue. The first successful completion timestamp remained unchanged after later passes. The README curl lifecycle also passed against a temporary API and worker, ending with an observed 1/3 result and a reset to revision 2.

**Remaining limits.** Execution is single-host and single-worker per SQLite database. Retries create new attempts. Public execution isolation, multi-user state, and distributed scheduling remain outside the MVP. The backend is ready for milestone 3.

### 3. Solve the first issue in the browser

**Depends on** the working API and worker.

#### 3A. Frontend architecture and read-only workspace

- [x] Set up React, strict TypeScript, Vite, Tailwind, Router, Query and keyboard-accessible panes under frontend/.
- [x] Build the real challenge library with search, filtering, progress, and loading, empty and error states.
- [x] Build the issue, approved-file explorer, tabbed read-only source viewer and latest-results panel. Persist splitter sizes, and use section tabs on mobile.
- [x] Verify type checking, the production build, isolated frontend tests, backend regression tests, and Chrome against the Django API and a saved Docker run.

**Verified.** 12 frontend tests, 45 backend tests and the separate-process backend demonstration passed. Chrome passed at 1440×900, 1280×800, 1024×768 and 390×844. Screenshots were reviewed for the catalog, issue, code and results layouts. The current API provides skill and omits framework and tags. The UI renders optional metadata only when supplied.

#### 3B. Edit and run from the workspace

- [x] Replace the source preview with CodeMirror 6. Add Python editing tools, enforce file permissions, and preserve per-file undo, selection, and scroll state.
- [x] Add debounced draft saves, shortcuts, local recovery, and explicit conflict comparison. Flush changes before submitting the confirmed revision.
- [x] Poll active jobs, reconnect on reopen, and surface earlier revisions. Add focused traceback navigation, raw output, pass feedback, and completion refresh.
- [x] Confirm reset, clear obsolete editor state, and preserve attempts and earned completion. Add a single supervised local dev command.

**Verified.** 23 frontend tests passed and the strict TypeScript production build succeeded. All 45 backend tests and the separate-process Docker regression workflow passed. Chrome verified the full editing workflow through Django and the real worker on a temporary database.

| Browser case | Observed result |
| --- | --- |
| Unchanged starter | 1 of 3 tests passed |
| Edited queryset | 3 of 3 tests passed and the library showed 1 of 1 solved |
| Invalid Python | SyntaxError with a clickable source location and highlighted line |
| Autosave and refresh | Django restored the edited source |
| Edit during execution and reload | The earlier run finished, and the newer saved text remained |
| Reset after a pass | Starter returned, old undo cleared, and completion remained |
| Two-tab conflict | Django returned 409, and both versions remained available until an explicit recovery choice |

The responsive Chrome regression passed at 1440×900, 1280×800, 1024×768 and 390×844. Screenshots were reviewed. The dev supervisor started all three services and Ctrl+C released both ports. Conflict recovery compares whole files and offers an explicit choice. The unsaved recovery copy lives in the current browser tab.

### 4. Complete the teaching and progress loop

**Depends on** a working browser session.

- [x] Add three progressively revealed hints, protected solution content, and a separately revealed reflection answer. Use the existing per-version progress row.
- [x] Render read-only starter, draft, reference, and attempt comparisons with numbered unified and side-by-side views.
- [x] Add paginated attempt history with submitted source fetched on demand. Retain attempts and completion across reset.
- [x] Derive library attempt counts, successful submissions, and best result from stored runs. Offer first-completion review and a next-challenge link when available.
- [x] Validate the catalog and review content and document the authoring workflow.

**Verified.** 30 frontend tests and the strict TypeScript production build passed. All 56 backend tests passed with Docker enabled, as did the separate-process backend verification. Django reported no migration changes. The learning Chrome suite passed all nine scenarios using temporary databases, including 1/3 tests for the original starter and 3/3 after the fix. The existing live debugging flow and four responsive navigation projects passed again. Desktop and 390px mobile screenshots were inspected.

Viewing learning content preserved the draft and attempts. Reset preserved earned completion, and historical source stayed read-only. The current catalog shows 1 of 1 solved after a verified pass. History is scoped to the installed challenge version. Source comparison switches to unified mode on narrow screens.

### 5. Expand and verify a fresh checkout

#### 5A. Teach learners to inspect tests and evidence

**Depends on** milestone 4 passing end to end.

- [x] Add validated descriptions for the three public-feed tests and expose their approved source ranges through the versioned test metadata API.
- [x] Add a Tests tab with Arrange, Act, Assert, illustrative fixtures, request previews, and read-only source jumps.
- [x] Capture opt-in, bounded assertion evidence inside the existing Django runner. Preserve original grades and show details for historical attempts with legacy fallback.
- [x] Compare recorded expected and actual values, explain common failures, and distinguish observed assertions from later assertions that were not reached.
- [x] Verify the real explorer workflow on desktop and mobile along with the existing backend and frontend regressions.

**Verified.** 64 backend tests passed with Docker enabled, 36 frontend tests
passed, and the strict TypeScript production build succeeded. Catalog validation
passed and Django reported no migration changes. The starter passed 1/3, the
reference passed 3/3, and the always-empty response passed 1/3.

The live Chrome explorer suite used a temporary database and verified all three
descriptions before a run, read-only source range and cursor preservation,
fixture and request previews, both recorded starter mismatches, unexecuted
assertions, a passing edit, syntax-error fallback, and reviewing history without
changing the draft. The comparison stacked at 390px. Desktop and mobile
screenshots were inspected. The live debugging and learning regressions and all
four responsive navigation projects passed.

**Remaining limits.** Assertion evidence is optional and bounded. Legacy runs
and discovery failures can still be investigated through their messages and
output. Source maps apply to the installed challenge version. The worker reports
test outcomes after execution, so the explorer shows individual tests as pending
during an active run. The current local sandbox has no confidential grading
suite.

#### 5B. Expand the challenge curriculum

**Depends on** 5A passing end to end.

- [x] Batch A added five Django Fundamentals exercises.
- [x] Batch B added six REST API exercises.
- [x] Batch C added five Databases and ORM exercises.
- [x] Batch D added three Application Logic exercises.
- [x] Add metadata-driven library groups, category progress, and Continue Learning.
- [x] Validate all 20 starters, references, incorrect variants, and the private personal regression examples in Docker.
- [x] Verify the full browser curriculum and frontend regressions.

The recorded Docker results are in [curriculum-validation.md](docs/curriculum-validation.md).
Chrome completed all 20 exercises using a temporary SQLite database and the
real Docker worker. It opened each workspace and the Test Explorer, ran
each starter, saved authorized reference edits, verified completion, and checked
the next challenge. Personal tests, learning, debugging, Test Explorer, and all
four responsive navigation projects passed. The 36 frontend tests and production
build passed.

All 70 backend tests passed with Docker enabled, including the new curriculum
ordering and isolation checks. The separate worker regression verified syntax
errors, timeout recovery, immutable snapshots, and abandoned container cleanup.
The final Docker validation covered 100 isolated runs across 20 exercises and
110 required tests.
