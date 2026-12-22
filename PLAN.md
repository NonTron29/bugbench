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

#### 2B. Execute queued attempts

**Depends on** 2A and the pinned runtime image from milestone 1.

- [ ] Add run_worker and backend/runner to claim queued records and assemble the exact starter version with its saved snapshot. Revalidate paths, exclude review material and execute python manage.py test --noinput.
- [ ] Use non-root execution, no network, read-only project, writable temporary storage, one CPU, 512 MiB RAM, 64 processes, 15 seconds and 64 KiB captured output. Drain output without unbounded buffering. Exclude host secrets, Docker socket and platform database. Never execute a draft on the host.
- [ ] Implement cleanup for every exit path, including timeout, shutdown and restart recovery. Leave queued jobs available.

**Accept when** a real run uses its queued revision, a looping draft times out, the next attempt executes, and interrupted jobs and containers are cleaned up after restart.

#### 2C. Report and grade test outcomes

**Depends on** the working execution path from 2B.

- [ ] Configure runtime/test_runner.py to collect per-test IDs, statuses, assertion details, relative frames, duration, summary and plain text. Preserve syntax and discovery errors.
- [ ] Persist terminal results and set first_passed_at once on a complete pass. Require exit zero and every expected test passing. Classify learner failures and infrastructure errors separately.
- [ ] Cover starter, reference, syntax errors, incomplete suites and retry after infrastructure failure in integration tests.

**Accept when** run status serves structured results with project frames, incomplete or skipped suites cannot earn a pass, and completed work remains saved.

### 3. Solve the first issue in the browser

**Depends on** the working run API and worker.

- [ ] Set up React, TypeScript, Vite proxy and typed API calls. Build issue, reproduction steps, collapsible file tree, locks and CodeMirror tabs with Python highlighting, indentation, line numbers, undo and per-file cursor state.
- [ ] Add save status, recovery, conflict comparison, Run tests and Cmd/Ctrl + Enter. Flush pending edits before enqueueing. Disable duplicate launches while active.
- [ ] Show No runs yet before the first result, live run status, first failure with expected and actual values where available, expandable test rows, clickable project frames and raw text. Add retry and earlier-revision handling.
- [ ] Provide narrow-screen Issue, Code and Results tabs, persistent run access, textual statuses and a screen-reader completion announcement.
- [ ] Start a Playwright test against the real local stack with isolated platform state.

**Accept when** a learner can run the untouched starter, follow a failing assertion, inspect URLs and the view, edit, refresh and pass 3/3. Verify editing during execution labels the old result, closing stops polling, reopening reconnects and failed saves retain text.

### 4. Complete the teaching and progress loop

**Depends on** a working browser session.

- [ ] Add hint and solution POST endpoints. Persist hint count and solution reveal. Return only revealed help until a pass or explicit solution request.
- [ ] Show one hint per click, then support review with root cause, reference diff, regression coverage and reflection. Offer Next challenge when available.
- [ ] Confirm reset, coordinate pending saves and restore starter text as a new revision using base_revision. Preserve attempts and completion.
- [ ] Show difficulty, skill, time, Start/Resume/Review and solved count from the catalog. Extend browser coverage through review and reset.

**Accept when** a reveal changes neither draft nor completion, two tabs cannot silently overwrite work, and a pass survives reset and restart. The learner can explain that sorting retained drafts and why published-only fixtures missed the leak. This completes the first deliverable.

### 5. Expand and verify a fresh checkout

**Depends on** milestone 4 passing end to end.

- [ ] Add missing-book. Test valid ID with exact book data, unknown numeric ID and malformed URL. Explain the difference between URL matching and object lookup.
- [ ] Add order-queries. Check exact ordered JSON and one query for one and twenty distinct customers. Create fixtures outside the measured block and avoid unrelated middleware. Explain the join produced by select_related().
- [ ] Give each exercise a versioned manifest, readable starter, two hints, review diff, explanation and reflection. Run every starter and reference through the same worker.
- [ ] Provide make setup for dependencies, migrations and image build, and make dev for Vite, Django and one worker with coordinated shutdown. Document prerequisites, stop and restart, test commands, adding a fourth challenge and the trusted-local execution boundary in README.md.

**Accept when** only the unknown numeric ID breaks the book starter and the order starter issues 2 and 21 queries respectively. All references pass. From a clean checkout, run the documented commands, complete all three challenges in the browser and verify progress after restart. Run API, worker, challenge and first-session browser tests. Confirm all challenges are accessible from the start.
