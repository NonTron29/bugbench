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
  hints_seen: number
  solution_seen: boolean
  first_passed_at: string | null
  framework?: string
  tags?: string[]
}

export interface Catalog {
  challenges: ChallengeSummary[]
  solved: number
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
  revision: number
  updated_at: string | null
  latest_run_id: string | null
  files: RepositoryFile[]
}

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
  result: RunResult | null
  created_at: string
  started_at: string | null
  finished_at: string | null
  duration_ms: number | null
}
