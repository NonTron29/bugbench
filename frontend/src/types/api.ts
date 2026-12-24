export type ChallengeStatus = 'not_started' | 'in_progress' | 'solved'

export interface ChallengeSummary {
  slug: string
  version: number
  title: string
  difficulty: string
  skill: string
  estimated_minutes: number
  status: ChallengeStatus
  action: 'Start' | 'Resume' | 'Review'
  attempt_count: number
  successful_attempt_count?: number
  best_passed?: number | null
  expected_test_count?: number
  latest_attempt?: Pick<AttemptRow, 'id' | 'status' | 'created_at'> | null
  hint_count?: number
  solution_available?: boolean
  hints_seen: number
  solution_seen: boolean
  first_passed_at: string | null
  framework?: string
  tags?: string[]
  category?: string
}

export interface Catalog {
  challenges: ChallengeSummary[]
  solved: number
  continue_slug?: string | null
  total: number
}

export interface RepositoryFile {
  path: string
  editable: boolean
  text: string
}

export interface Challenge extends ChallengeSummary {
  report: string
  reproduction_steps: string[]
  expected_behavior: string
  actual_behavior?: string
  learning_objectives?: string[]
  acceptance_criteria?: string[]
  revision: number
  updated_at: string | null
  latest_run_id: string | null
  custom_test_path?: string | null
  next_challenge?: { slug: string; title: string } | null
  files: RepositoryFile[]
}

export type RunSuite = 'challenge' | 'custom'

export type RunStatus = 'queued' | 'running' | 'passed' | 'failed' | 'timed_out' | 'error'

export interface ProjectFrame {
  file: string
  line: number
}

export interface TestCase {
  id: string
  name: string
  status: 'passed' | 'failed' | 'skipped'
  message?: string
  frames?: ProjectFrame[]
  duration_ms?: number
  error_type?: string
  outcome?: 'error'
  assertions?: TestObservation[]
}

export interface RunResult {
  status: RunStatus
  summary: { total: number; passed: number; failed: number }
  tests: TestCase[]
  message: string | null
  frames: ProjectFrame[]
  output: string
  output_truncated: boolean
  duration_ms: number | null
}

export interface Run {
  id: string
  challenge_slug: string
  challenge_version: number
  revision: number
  status: RunStatus
  suite?: RunSuite
  result: RunResult | null
  created_at: string
  started_at: string | null
  finished_at: string | null
  duration_ms: number | null
}

export interface ReviewFile {
  path: string
  text: string
}

export interface HintCard {
  level: number
  title: string
  text: string
}

export interface RevealedHints {
  total: number
  hints: HintCard[]
}

export interface SolutionReview {
  markdown: string
  files: ReviewFile[]
  reference_diff: string
  question: string
}

export interface AttemptRow {
  id: string
  attempt: number
  suite?: RunSuite
  revision: number
  status: RunStatus
  created_at: string
  passed: number | null
  total: number | null
  duration_ms: number | null
}

export interface AttemptPage {
  count: number
  next: number | null
  previous: number | null
  results: AttemptRow[]
}

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue }

export interface SourceRange extends ProjectFrame {
  endLine: number
}

export interface TestObservation extends ProjectFrame {
  key: string
  type: string
  status: 'passed' | 'failed' | 'error'
  expected?: JsonValue
  actual?: JsonValue
  message?: string
}

export interface TestDefinition {
  id: string
  method: string
  title: string
  purpose: string
  category?: string
  arrange: string
  fixtures?: { title: string; columns: string[]; rows: (string | number | boolean | null)[][] }[]
  act: { description: string } & (
    { kind: 'http'; method: string; path: string; params?: Record<string, JsonValue>; body?: JsonValue; headers?: Record<string, string> }
    | { kind: 'function'; function: string; args: JsonValue; output_type: string }
  )
  assertions: { description: string; key?: string; type?: string; line?: number; sequential?: boolean }[]
  catches: string
  concepts: string[]
  source: SourceRange
  related: (SourceRange & { label: string })[]
}
