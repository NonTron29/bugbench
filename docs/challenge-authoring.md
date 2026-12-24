# Author a Bugbench challenge

Use the public-feed challenge as a working example. A challenge has a stable
slug, a version, one debugging concept, and tests that check observable behavior.
Keep the runnable repository and the learning content in separate directories.

```text
challenges/<slug>/
  challenge.json
  tests.json
  starter/
    manage.py
    <Django project>
    <Django app and tests>
  review/
    hints.json
    explanation.md
    reference.diff
    reflection.json
```

## Write the manifest and starter

1. Create a folder named for the slug. Use lowercase letters, digits, and
   hyphens. The manifest's `slug` must match the folder. Start `version` at
   1 and bump it when changing starter code, permissions, test expectations,
   or the meaning of previously revealed material.
2. Provide `title`, `difficulty`, `skill`, `estimated_minutes`, `report`,
   `reproduction_steps`, and `expected_behavior`. The optional positive
   integer `order` determines the library sequence. Slug breaks ties.
3. List each visible relative path in `files` with its `editable` flag.
   Keep the tests and project setup read-only. Keep solution and hint files under
   `review/` and outside the visible-file list. Put learner-visible test descriptions in `tests.json`. Symlinks and path aliases
   are rejected. Use `settings_module` if the settings package differs
   from the runtime's default `blog.settings`.
4. Add stable Django tests and list every required full test identifier
   in `expected_tests`, such as
   `posts.tests.PublicFeedTests.test_excludes_drafts`. Use deterministic
   fixtures. Verify the starter fails for the reported reason, the reference
   passes, and an incomplete fix still fails. The runner checks the full
   expected suite and its exit status.

## Write the learning content

- `hints.json` contains three objects with `level`, `title`, and `text`,
  in order from 1 to 3. Direct the learner toward the appropriate file,
  explain the concept, then identify useful methods or fields.
- `explanation.md` uses these level-two headings in order. Root Cause,
  Why the Original Code Failed, Debugging Approach, Corrected Implementation,
  Explanation of the Fix, Why the Tests Catch the Bug, Common Incorrect
  Solutions, Key Takeaways, Reflection Question, and Further Reading.
  Write plain Markdown, including fenced code blocks and verified links to
  official documentation. The app skips raw HTML.
- `reflection.json` contains `question` and `answer`. Repeat the question
  in the explanation when useful. Keep the model answer only in the JSON
  file so the learner can reveal it separately.
- `reference.diff` is a git-style unified diff with `--- a/<path>` and
  `+++ b/<path>` headers. Use files already declared editable, with LF
  endings and final newlines. Apply a candidate fix to a temporary copy
  and generate the diff against the starter. The loader checks patch context
  against the exact starter text and builds the displayed reference in memory.
  A patch may change multiple editable files. Rename, add, delete, and binary
  patch operations are outside the current format.

## Offer a personal test script

To enable **My tests**, include the root-level `my_tests.py` template in the
starter and list it in the manifest with `"editable": true` and
`"custom_test": true`. Give learners a small `TestCase` scaffold. Keep the
script out of the expected test IDs and leave all supplied challenge test
modules read-only. Bugbench runs `my_tests` separately and excludes the script
from challenge runs and reference diffs.

## Describe the public tests

Add one object to `tests.json` for each `expected_tests` entry whose Python
module is listed as a read-only learner file. Use the full
`package.module.TestClass.test_method` as the `id`. Provide a `title`, a
one-sentence `purpose`, an optional `category`, a nonempty `concepts` list,
and a `catches` explanation that says which behavior the test would expose.
Write `arrange` as a description of the inputs or fixtures. Give each item in
`assertions` a `description` of the behavior under test.

- An HTTP `act` has `kind: "http"`, a `description`, a `method`, and a
  local `path`. Optional fields are `params`, `body`, and `headers`. Header
  previews allow only Accept and Content-Type. Use public example values.
  A function `act` uses `kind: "function"`, `description`, `function`,
  `args`, and `output_type`.
- Optional `fixtures` is a list of tables with `title`, unique string
  `columns`, and `rows` of JSON scalars. Every row must match the number of
  columns. Use ISO timestamps and ordinary IDs to represent relationships.
  Generated IDs are illustrative. Do not include credentials or platform data.
- Optional `related` entries have a `label`, an approved Python `file`, and
  a `symbol` such as `Post` or `MyTests.setUp`. Bugbench parses the trusted
  files with Python’s AST to resolve real ranges. Tests can be documented
  with plain assertions. The explorer remains useful without runtime evidence.

### Opt in to assertion evidence

The public-feed starter ships a reusable example in `posts/assertions.py`.
Mixin `ObservedAssertions` comes before Django’s `TestCase` in the class list.
Use a stable, unique literal key per observed call and match it in the
corresponding `assertions` object in `tests.json`.

```python
self.observe("http_status", self.assertEqual, response.status_code, 200)
with self.observe_context("bad_input", self.assertRaises, ValueError):
    parse_quantity("invalid")
```

`observe` calls the original assertion once, with its original arguments.
`observe_context` delegates to the original assertion context manager.
Supported methods include `assertEqual`, `assertNotEqual`, `assertTrue`,
`assertFalse`, `assertIn`, `assertNotIn`, `assertIsNone`, `assertIsNotNone`,
`assertContains`, `assertRaises`, and `assertNumQueries`. The last three show
the expectation and outcome when capture is possible. They do not read
response contents a second time, serialize arbitrary exceptions, or collect
SQL for display. Pass the values positionally for evidence. Evidence uses
bounded built-in JSON-compatible values, with at most 12 observations
per test and 1 KiB per value. Unavailable values or oversized reports can
omit evidence. Django’s suite, process exit, and actual test outcomes still
determine the grade. Never put secrets in an observed assertion.

The metadata endpoint excludes tests without a learner-visible file.
The current local runtime shares its test workspace with learner code and
prints a raw log. A confidential grading suite would require a different
execution and reporting boundary.

## Validate the exercise

Run these commands from the repository root. Build the runtime first with
`make setup` if it is missing.

```sh
.venv/bin/python backend/manage.py validate_challenges
.venv/bin/python backend/manage.py execute_snapshot <slug> --challenge-version 1
.venv/bin/python backend/manage.py execute_snapshot <slug> --challenge-version 1 --snapshot /tmp/reference-snapshot.json
make test-integration
```

The reference snapshot JSON maps each changed editable path to its full
corrected text. The Docker run verifies behavior independently of the route
used to display the reference. Review the completed exercise in the browser
before shipping it. Verify that hints and the reference remain hidden until
revealed, and that comparison and history leave the editor alone.

The current workspace lists attempts for the installed challenge version.
If a revision changes the starter, keep older material available separately
if you intend to author cross-version review later.

Keep one plausible wrong attempt in `review/incorrect.json` as a map of
editable paths to full file contents. The Docker validator requires it to fail
a complete suite and requires the reference to pass. This is a regression
check for a particular mistake, so author tests for other realistic alternatives
too. The incorrect variant stays outside the learner's workspace.

Set `category`, `tags`, `learning_objectives`, `acceptance_criteria`, and a
unique positive `order` in the manifest for curriculum grouping. Keep
`actual_behavior` focused on the symptoms. Use structured request parameters
and JSON bodies in `tests.json` when they help reproduce the report.

Add a curator-authored personal regression under `review/regression.py`.
It must use the same Django test architecture as the learner script. Verify it
with `make validate-challenges SLUG=<slug> VALIDATION_FLAGS=--personal`.
The validator requires a discovered assertion failure on the starter and a
passing run for the same test IDs on the reference. This is an authoring
check run from the repository, with the reference kept out of learner
submissions and their outputs.
