PYTHON = .venv/bin/python
MANAGE = $(PYTHON) backend/manage.py

.PHONY: setup run worker test test-integration

$(PYTHON):
	python3 -m venv .venv

setup: $(PYTHON)
	$(PYTHON) -m pip install -r backend/requirements.txt
	docker build -t bugbench-runtime:milestone-2b runtime
	$(MANAGE) migrate --noinput

run: $(PYTHON)
	$(MANAGE) runserver 127.0.0.1:8000

worker: $(PYTHON)
	$(MANAGE) run_worker

test: $(PYTHON)
	$(MANAGE) test tests --noinput

test-integration: $(PYTHON)
	BUGBENCH_DOCKER_TESTS=1 $(MANAGE) test tests --noinput
	$(PYTHON) backend/tests/verify_backend.py

.PHONY: frontend-install frontend frontend-test frontend-build frontend-browser-test

frontend-install:
	npm --prefix frontend ci

frontend:
	npm --prefix frontend run dev

frontend-test:
	npm --prefix frontend test

frontend-build:
	npm --prefix frontend run build

frontend-browser-test:
	npm --prefix frontend run test:browser

.PHONY: dev frontend-debugging-test

dev: $(PYTHON)
	$(PYTHON) scripts/dev.py

frontend-debugging-test:
	BUGBENCH_BROWSER_LIVE=1 npm --prefix frontend run test:browser -- tests/debugging.spec.ts --project desktop

.PHONY: frontend-learning-test

frontend-learning-test:
	BUGBENCH_LEARNING_STAGE=hints npm --prefix frontend run test:browser -- tests/learning.spec.ts --project desktop
	BUGBENCH_LEARNING_STAGE=practice BUGBENCH_BROWSER_LIVE=1 npm --prefix frontend run test:browser -- tests/learning.spec.ts --project desktop

.PHONY: frontend-explorer-test

frontend-explorer-test:
	BUGBENCH_EXPLORER=1 BUGBENCH_BROWSER_LIVE=1 npm --prefix frontend run test:browser -- tests/explorer.spec.ts --project desktop

.PHONY: frontend-personal-tests

frontend-personal-tests:
	BUGBENCH_PERSONAL_TESTS=1 BUGBENCH_BROWSER_LIVE=1 npm --prefix frontend run test:browser -- tests/personal-tests.spec.ts --project desktop

.PHONY: validate-challenges validate-challenges-fast
validate-challenges:
	$(MANAGE) validate_challenges $(SLUG) --docker $(VALIDATION_FLAGS)

validate-challenges-fast:
	$(MANAGE) validate_challenges $(SLUG)

.PHONY: frontend-curriculum-test
frontend-curriculum-test:
	BUGBENCH_CURRICULUM=1 BUGBENCH_BROWSER_LIVE=1 npm --prefix frontend run test:browser -- tests/curriculum.spec.ts --project desktop
