import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import type { Run, TestCase, TestDefinition } from '../../types/api'
import { RunReport } from '../workspace/RunReport'
import { TestsPanel } from './TestsPanel'
import { ValueComparison, describeDifferences } from './ValueComparison'

const definition: TestDefinition = {
  id: 'app.tests.Entries.test_items', method: 'test_items', title: 'Returns the expected entries', purpose: 'Check which entries are returned.',
  category: 'Filtering', arrange: 'Create two entries.', act: { kind: 'http', description: 'Request the list.', method: 'GET', path: '/api/entries/' },
  assertions: [{ key: 'payload', type: 'assertEqual', line: 12, sequential: true, description: 'Compare the returned entries.' },
    { key: 'count', type: 'assertEqual', line: 13, sequential: true, description: 'Check the record count.' }],
  catches: 'Extra records.', concepts: ['Regression tests'],
  source: { file: 'app/tests.py', line: 4, endLine: 13 },
  fixtures: [{ title: 'Entries', columns: ['Title', 'Visible', 'Time'], rows: [['One', false, null], ['Two', true, '2025-01-01T00:00:00Z']] }],
  related: [],
}

const test: TestCase = {
  id: definition.id, name: definition.method, status: 'failed', message: 'AssertionError: records differ',
  assertions: [{ key: 'payload', type: 'assertEqual', status: 'failed', file: 'app/tests.py', line: 12, expected: [], actual: ['One'] }],
}
const run: Run = {
  id: 'run-1', challenge_slug: 'example', challenge_version: 1, revision: 2, status: 'failed',
  created_at: '', started_at: '', finished_at: '', duration_ms: 500,
  result: { status: 'failed', summary: { total: 1, passed: 0, failed: 1 }, tests: [test],
    duration_ms: 500, message: 'Tests failed.', frames: [], output: '', output_truncated: false },
}

it('lets the learner inspect a test, the illustrative fixture and request before running, then jump to its range', async () => {
  const jump = vi.fn()
  render(<TestsPanel definitions={[definition]} error={false} retry={vi.fn()} focus={null} earlier={false} onJump={jump} onResult={vi.fn()} />)
  const user = userEvent.setup()
  expect(screen.getByText('Not run')).toBeVisible()
  await user.click(screen.getByText(definition.title))
  for (const label of ['Arrange', 'Act', 'Assert']) expect(screen.getByText(label)).toBeVisible()
  const table = screen.getByRole('table', { name: 'Entries' })
  expect(within(table).getByText('false')).toBeVisible()
  expect(within(table).getByText('null')).toBeVisible()
  expect(screen.getByText(/Illustrative fixture/)).toBeVisible()
  await user.click(screen.getByText(/Request preview/))
  expect(screen.getByText(/"method": "GET"/)).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'View Test Source' }))
  expect(jump).toHaveBeenCalledWith({ file: 'app/tests.py', line: 4, endLine: 13 })
})

it('distinguishes pending evidence from executed tests and links to a result from an earlier revision', async () => {
  const onResult = vi.fn()
  const props = { definitions: [definition], error: false, retry: vi.fn(), focus: null, onJump: vi.fn(), onResult }
  const { rerender } = render(<TestsPanel {...props} earlier={false} run={{ ...run, result: null, status: 'running' }} />)
  expect(screen.getByText('Pending')).toBeVisible()
  expect(screen.queryByText('Running', { exact: true })).not.toBeInTheDocument()
  rerender(<TestsPanel {...props} earlier run={run} />)
  expect(screen.getByText(/Earlier revision/)).toBeVisible()
  await userEvent.click(screen.getByText(definition.title))
  await userEvent.click(screen.getByRole('button', { name: 'View execution result' }))
  expect(onResult).toHaveBeenCalledWith(definition.id)
})

it('uses actual evidence and labels later assertions as not reached in historical reports', async () => {
  render(<RunReport run={run} tab="tests" group="historical" earlier definitions={[definition]} files={[]} />)
  expect(screen.getByText(definition.title)).toBeVisible()
  expect(screen.getByText('1 non-passing test')).toBeVisible()
  expect(screen.getByText('Not reached')).toBeVisible()
  expect(screen.getByText('Check the record count.', { selector: 'p' })).toBeVisible()
  expect(screen.getByText(/1 extra/)).toBeVisible()
  expect(screen.getByLabelText('Actual value')).toHaveTextContent('One')
  expect(screen.getByText('Earlier revision. Line positions may have changed.')).toBeVisible()
})

it('falls back to the legacy name and message when metadata and structured assertions are missing', () => {
  const legacy = { ...run, result: { ...run.result!, tests: [{ ...test, assertions: undefined }] } }
  render(<RunReport run={legacy} tab="tests" group="historical" files={[]} />)
  expect(screen.getByText('test_items')).toBeVisible()
  expect(screen.getByText('AssertionError: records differ')).toBeVisible()
  expect(screen.getByText(/Structured assertion details are unavailable/)).toBeVisible()
  expect(screen.queryByText('Not reached')).not.toBeInTheDocument()
})

it('shows a retry when test definitions are unavailable', async () => {
  const retry = vi.fn()
  render(<TestsPanel definitions={undefined} error retry={retry} focus={null} earlier={false} onJump={vi.fn()} onResult={vi.fn()} />)
  await userEvent.click(screen.getByRole('button', { name: 'Retry' }))
  expect(retry).toHaveBeenCalledOnce()
})

it('compares JSON by fields, preserves list ordering, and renders a safe unified diff', async () => {
  expect(describeDifferences({ a: 1, b: 2 }, { b: 2, a: 1 })).toEqual([])
  expect(describeDifferences(['a', 'b'], ['b', 'a'])[0].text).toContain('different order')
  expect(describeDifferences({ a: null }, { b: true }).map((item) => item.tone)).toEqual(['missing', 'extra'])
  render(<ValueComparison expected={{ safe: null }} actual={{ script: '<script>ignore()</script>' }} equality />)
  expect(screen.getByLabelText('Expected value')).toHaveTextContent('null')
  await userEvent.selectOptions(screen.getByLabelText('Comparison view'), 'unified')
  expect(screen.getByLabelText('Unified value diff')).toHaveTextContent('<script>ignore()</script>')
  expect(document.querySelector('script')).toBeNull()
})
