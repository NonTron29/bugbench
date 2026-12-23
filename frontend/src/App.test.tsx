import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { App } from './App'
import type { Catalog, Challenge, Run } from './types/api'

const title = 'Draft posts appear in the public feed'
const summary = {
  slug: 'public-feed', version: 1, title, difficulty: 'Easy', skill: 'Filter an ORM queryset',
  estimated_minutes: 10, status: 'not_started', action: 'Start', attempt_count: 0, hints_seen: 0,
  solution_seen: false, first_passed_at: null,
} as const
const catalog: Catalog = {
  challenges: [summary, {
    ...summary, slug: 'fixture', title: 'Fixture challenge', difficulty: 'Medium',
    status: 'solved', action: 'Review', tags: ['Routing'],
  }],
  solved: 1, total: 2,
}
const challenge: Challenge = {
  ...summary,
  report: 'A draft is visible in the public feed.',
  reproduction_steps: ['Create a draft.', 'Request the feed.'],
  expected_behavior: 'Only published posts appear.',
  updated_at: null, revision: 0, latest_run_id: null,
  files: [
    { path: 'posts/views.py', editable: true, text: 'def public_feed(request):\n    return posts\n' },
    { path: 'posts/models.py', editable: false, text: 'class Post(Model):\n    pass\n' },
    { path: 'posts/tests.py', editable: false, text: 'class PublicFeedTests(TestCase):\n    pass\n' },
  ],
}

const completed: Run = {
  id: 'test-run', challenge_slug: 'public-feed', challenge_version: 1, revision: 0, status: 'failed',
  created_at: '', started_at: '', finished_at: '', duration_ms: 42,
  result: {
    status: 'failed', summary: { total: 1, passed: 0, failed: 1 }, message: null, frames: [],
    tests: [{
      id: 'posts.tests.test_drafts', name: 'test_drafts', status: 'failed',
      message: 'Expected one post', frames: [{ file: 'posts/tests.py', line: 12 }],
    }],
    output: 'Django output', output_truncated: false, duration_ms: 42,
  },
}

function respond(data: unknown, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(data), { status }))
}

function mount(path = '/', detail = challenge, customCatalog?: () => Promise<Response>) {
  const fetchMock = vi.fn((url: string) => {
    if (url === '/api/challenges/') return customCatalog ? customCatalog() : respond(catalog)
    if (url === '/api/challenges/public-feed/') return respond(detail)
    if (url === '/api/runs/test-run/') return respond(completed)
    return respond({ detail: 'Challenge not found.' }, 404)
  })
  vi.stubGlobal('fetch', fetchMock)
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  const router = createMemoryRouter([{ path: '*', element: <App /> }], { initialEntries: [path] })
  const root = render(<QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider>)
  return { ...root, fetchMock }
}

describe('challenge library', () => {
  it('renders challenge rows, backend actions and actual progress', async () => {
    mount()
    const table = await screen.findByRole('table', { name: 'Challenges' })
    expect(within(table).getByText(title)).toBeVisible()
    expect(within(table).getByRole('link', { name: 'Start' })).toHaveAttribute('href', '/challenges/public-feed')
    expect(screen.getByRole('progressbar')).toHaveValue(1)
  })

  it('searches titles and clears an empty result', async () => {
    mount()
    const user = userEvent.setup()
    const search = await screen.findByRole('searchbox')
    await user.type(search, 'unmatched')
    expect(screen.getByText('No matching challenges')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(screen.getByText(title)).toBeVisible()
  })

  it('filters by completion, difficulty, and supported tags', async () => {
    mount()
    const user = userEvent.setup()
    await user.selectOptions(await screen.findByRole('combobox', { name: 'All statuses' }), 'solved')
    expect(screen.queryByText(title)).not.toBeInTheDocument()
    expect(screen.getByText('Fixture challenge')).toBeVisible()
    await user.selectOptions(screen.getByRole('combobox', { name: 'All difficulties' }), 'Easy')
    expect(screen.getByText('No matching challenges')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Clear filters' }))
    await user.selectOptions(screen.getByRole('combobox', { name: 'All tags' }), 'Routing')
    expect(screen.getByText('Fixture challenge')).toBeVisible()
    expect(screen.queryByText(title)).not.toBeInTheDocument()
  })

  it('shows loading while the request is pending and passes an abort signal', async () => {
    const { fetchMock, unmount } = mount('/', challenge, () => new Promise<Response>(() => {}))
    expect(screen.getByText('Loading challenges')).toBeVisible()
    const signal = (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].signal
    expect(signal).toBeInstanceOf(AbortSignal)
    unmount()
    expect(signal?.aborted).toBe(true)
  })

  it('offers a retry after a server error', async () => {
    const request = vi.fn().mockImplementationOnce(() => respond({}, 503)).mockImplementation(() => respond(catalog))
    mount('/', challenge, request)
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load challenges')
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByRole('table', { name: 'Challenges' })).toBeVisible()
  })

  it('shows an empty catalog when the API has no challenges', async () => {
    mount('/', challenge, () => respond({ challenges: [], solved: 0, total: 0 }))
    expect(await screen.findByText('No challenges available')).toBeVisible()
  })
})

describe('workspace', () => {
  it('navigates from the library to the issue and back', async () => {
    mount()
    await userEvent.click(await screen.findByRole('link', { name: 'Start' }))
    expect(await screen.findByRole('heading', { name: title, level: 1 })).toBeVisible()
    expect(screen.getByText(challenge.report)).toBeVisible()
    expect(screen.getByText(challenge.expected_behavior)).toBeVisible()
    await userEvent.click(screen.getByRole('link', { name: /^Challenges$/ }))
    expect(await screen.findByRole('heading', { name: 'Challenges' })).toBeVisible()
  })

  it('expands the tree with the keyboard, opens and switches files, and closes a tab', async () => {
    mount('/challenges/public-feed')
    const user = userEvent.setup()
    await user.click(await screen.findByRole('tab', { name: 'Files' }))
    const directory = screen.getByRole('treeitem', { name: 'posts' })
    expect(directory).toHaveAttribute('aria-expanded', 'false')
    directory.focus()
    await user.keyboard('{ArrowRight}{ArrowRight}{Enter}')
    expect(screen.getByRole('tab', { name: 'posts/models.py' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText('Read-only file', { selector: '.source-mode' })).toBeVisible()
    expect(screen.getByRole('region', { name: 'Source for posts/models.py' })).toHaveTextContent('class Post(Model):')
    await user.click(screen.getByRole('treeitem', { name: 'posts/tests.py' }))
    expect(screen.getByRole('tab', { name: 'posts/tests.py' })).toHaveAttribute('aria-selected', 'true')
    await user.click(screen.getByRole('tab', { name: 'posts/views.py' }))
    expect(screen.getByText('Editable file')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Close posts/models.py' }))
    expect(screen.queryByRole('tab', { name: 'posts/models.py' })).not.toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'posts/views.py' })).toHaveFocus()
  })

  it('shows the empty results state and avoids fetching a missing run', async () => {
    const { fetchMock } = mount('/challenges/public-feed')
    expect(await screen.findByText('No test results yet')).toBeVisible()
    expect(fetchMock.mock.calls.some(([path]) => path.startsWith('/api/runs'))).toBe(false)
  })

  it('renders real-response-shaped test details and frames from the latest run', async () => {
    mount('/challenges/public-feed', { ...challenge, latest_run_id: 'test-run' })
    expect(await screen.findByText('0 of 1 tests passed')).toBeVisible()
    expect(screen.getByText('Expected one post')).toBeVisible()
    expect(screen.getByText('posts/tests.py:12')).toBeVisible()
  })

  it('recovers gracefully from an invalid challenge route', async () => {
    mount('/challenges/absent')
    expect(await screen.findByText('Challenge not found')).toBeVisible()
    expect(screen.getByRole('link', { name: 'Back to challenges' })).toHaveAttribute('href', '/')
  })

  it('persists the collapsed sidebar and restores it when expanded', async () => {
    const first = mount('/challenges/public-feed')
    await userEvent.click(await screen.findByRole('button', { name: 'Hide sidebar' }))
    expect(document.getElementById('sidebar')).toHaveAttribute('data-panel-size', '0.0')
    await waitFor(() => expect(localStorage.getItem('react-resizable-panels:bugbench.workspace.columns.v1')).toContain('"layout":[0,100]'))
    first.unmount()
    mount('/challenges/public-feed')
    await userEvent.click(await screen.findByRole('button', { name: 'Show sidebar' }))
    expect(document.getElementById('sidebar')).toHaveAttribute('data-panel-size', '27.0')
  })
})
