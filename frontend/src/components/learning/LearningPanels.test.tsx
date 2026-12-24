import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { api } from '../../api/client'
import type { AttemptRow, Challenge, Run } from '../../types/api'
import { ChallengeTable } from '../challenges/ChallengeTable'
import { AttemptHistory } from './AttemptHistory'
import { Comparison } from './Comparison'
import { HintsPanel, SolutionPanel } from './LearningPanels'

const challenge: Challenge = {
  slug: 'fixture', version: 1, title: 'Practice', difficulty: 'Easy', skill: 'Trace', estimated_minutes: 10,
  status: 'not_started', action: 'Start', attempt_count: 0, hints_seen: 0, solution_seen: false,
  first_passed_at: null, report: '', expected_behavior: '', reproduction_steps: [], files: [],
  revision: 0, latest_run_id: null, updated_at: null,
}
const draft = [{ path: 'sample.py', text: 'kept locally\n' }]
const solution = {
  markdown: '## Root Cause\n\nPlain **guidance**.\n\n<script>hidden()</script>',
  question: 'Which input exposes the bug?',
  reference_diff: '',
  files: [{ path: 'sample.py', text: 'reference\n' }],
}

function mount(child: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(<QueryClientProvider client={client}><MemoryRouter>{child}</MemoryRouter></QueryClientProvider>)
}

afterEach(() => vi.restoreAllMocks())

it('loads revealed hints and sends the next specific level once on a double click', async () => {
  vi.spyOn(api, 'hints').mockResolvedValue({ total: 3, hints: [] })
  const reveal = vi.spyOn(api, 'revealHint').mockResolvedValue({
    total: 3, hints: [{ level: 1, title: 'Direction', text: 'Read the view.' }],
  })
  mount(<HintsPanel challenge={challenge} visible />)
  const user = userEvent.setup()
  await user.dblClick(await screen.findByRole('button', { name: 'Reveal hint 1' }))
  expect(await screen.findByText('1 of 3 hints revealed')).toBeVisible()
  expect(screen.getByText('Read the view.')).toBeVisible()
  expect(reveal).toHaveBeenCalledExactlyOnceWith(challenge.slug, 1)
})

it('shows loading and a retry after a failed hint read', async () => {
  let reject!: (error: Error) => void
  const first = new Promise<Awaited<ReturnType<typeof api.hints>>>((_, fail) => { reject = fail })
  vi.spyOn(api, 'hints').mockReturnValueOnce(first).mockResolvedValueOnce({ total: 3, hints: [] })
  mount(<HintsPanel challenge={challenge} visible />)
  expect(screen.getByText('Loading hints')).toBeVisible()
  reject(new Error('offline'))
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'Retry' }))
  expect(await screen.findByText('0 of 3 hints revealed')).toBeVisible()
})

it('requires confirmation before opening the solution and reveals the reflection separately', async () => {
  const show = vi.spyOn(api, 'solution').mockResolvedValue(solution)
  const answer = vi.spyOn(api, 'reflection').mockResolvedValue({ answer: 'A mixed fixture.' })
  mount(<SolutionPanel challenge={challenge} draftFiles={draft} reviewRequest={0} />)
  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: 'Reveal Solution' }))
  let dialog = screen.getByRole('dialog')
  await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
  expect(show).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: 'Reveal Solution' }))
  dialog = screen.getByRole('dialog')
  await user.click(within(dialog).getByRole('button', { name: 'Reveal Solution' }))
  expect(await screen.findByRole('heading', { name: 'Root Cause' })).toBeVisible()
  expect(screen.getByText('guidance').tagName).toBe('STRONG')
  expect(screen.queryByText('hidden()')).not.toBeInTheDocument()
  expect(show).toHaveBeenCalledExactlyOnceWith('fixture', true)
  expect(answer).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: 'Show Explanation' }))
  expect(await screen.findByText('A mixed fixture.')).toBeVisible()
  expect(draft[0].text).toBe('kept locally\n')
})

it('opens review after passing without displaying a confirmation', async () => {
  const show = vi.spyOn(api, 'solution').mockResolvedValue(solution)
  mount(<SolutionPanel challenge={{ ...challenge, first_passed_at: '2026-01-01T00:00:00Z' }} draftFiles={draft} reviewRequest={1} />)
  expect(await screen.findByRole('heading', { name: 'Root Cause' })).toBeVisible()
  expect(show).toHaveBeenCalledExactlyOnceWith('fixture', false)
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

it('renders numbered added, removed and unchanged code and supports side-by-side mode', async () => {
  const close = vi.fn()
  mount(<Comparison pairs={[{
    id: 'draft', before: { label: 'Starter', files: [{ path: 'sample.py', text: 'first\nold\n' }] },
    after: { label: 'Current draft', files: [{ path: 'sample.py', text: 'first\nnew\n' }] },
  }]} onClose={close} />)
  const dialog = screen.getByRole('dialog')
  expect(within(dialog).getByText('first', { exact: true })).toBeInTheDocument()
  expect(within(dialog).getByText('− old')).toBeInTheDocument()
  expect(within(dialog).getByText('+ new')).toBeInTheDocument()
  const user = userEvent.setup()
  await user.selectOptions(within(dialog).getByLabelText('Layout'), 'side')
  expect(dialog.querySelector('.diff-side .diff-added')).toBeInTheDocument()
  await user.click(within(dialog).getByRole('button', { name: 'Close' }))
  expect(close).toHaveBeenCalledOnce()
})

it('loads history and fetches submitted source only when requested', async () => {
  const attempt: AttemptRow = {
    id: 'old', revision: 2, attempt: 1, status: 'failed', passed: 1, total: 3,
    created_at: '2026-01-01T00:00:00Z', duration_ms: 100,
  }
  vi.spyOn(api, 'attempts').mockResolvedValue({ count: 1, next: null, previous: null, results: [attempt] })
  const run: Run = {
    id: 'old', challenge_slug: 'fixture', challenge_version: 1, revision: 2, status: 'failed',
    created_at: attempt.created_at, started_at: null, finished_at: null, duration_ms: 100,
    result: { status: 'failed', summary: { total: 3, passed: 1, failed: 2 }, tests: [], frames: [],
      message: 'AssertionError from the earlier attempt', output: 'Earlier output', output_truncated: false, duration_ms: 100 },
  }
  vi.spyOn(api, 'run').mockResolvedValue(run)
  const snapshot = vi.spyOn(api, 'snapshot').mockResolvedValue({
    id: 'old', revision: 2, files: [{ path: 'sample.py', text: 'earlier code' }],
  })
  mount(<AttemptHistory challenge={challenge} draftFiles={draft} />)
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'Attempt 1' }))
  expect(await screen.findByText('AssertionError from the earlier attempt')).toBeVisible()
  expect(snapshot).not.toHaveBeenCalled()
  await user.click(screen.getByRole('tab', { name: 'Submitted source' }))
  expect(await screen.findByLabelText('Read-only source for sample.py')).toHaveTextContent('earlier code')
  await user.click(screen.getByRole('button', { name: 'Compare with current draft' }))
  expect(within(screen.getByRole('dialog')).getByText('+ kept locally')).toBeVisible()
  expect(draft[0].text).toBe('kept locally\n')
})

it('renders progress and practice totals from the catalog response', () => {
  mount(<ChallengeTable entries={[{ ...challenge, action: 'Review', status: 'solved',
    attempt_count: 2, best_passed: 3, expected_test_count: 3 }]} />)
  expect(screen.getByText('2 attempts')).toBeVisible()
  expect(screen.getByText('Best 3 / 3')).toBeVisible()
  expect(screen.getByRole('link', { name: 'Review' })).toBeVisible()
})
