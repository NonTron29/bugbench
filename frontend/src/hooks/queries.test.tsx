import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { api, ApiError } from '../api/client'
import type { Run } from '../types/api'
import { useRun } from './queries'

const fixture = (status: Run['status']): Run => ({
  id: 'poll', challenge_slug: 'public-feed', challenge_version: 1, revision: 0, status,
  result: null, created_at: '', started_at: null, finished_at: null, duration_ms: null,
})

function renderRun() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  const wrapper = ({ children }: { children: ReactNode }) =>
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  return renderHook(() => {
    const { data, isRefetchError } = useRun('poll')
    return { data, isRefetchError }
  }, { wrapper })
}

async function advance(ms: number) {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms) })
}

beforeEach(() => {
  vi.useFakeTimers()
  focusManager.setFocused(true)
})
afterEach(() => {
  focusManager.setFocused(undefined)
  vi.useRealTimers()
  vi.restoreAllMocks()
})

it('polls through queued, network interruption, running, and timeout, then stops', async () => {
  const fetchRun = vi.spyOn(api, 'run')
    .mockResolvedValueOnce(fixture('queued'))
    .mockRejectedValueOnce(new ApiError(503))
    .mockResolvedValueOnce(fixture('running'))
    .mockResolvedValue(fixture('timed_out'))
  const { result } = renderRun()
  await advance(50)
  expect(result.current.data?.status).toBe('queued')
  await advance(1000)
  expect(fetchRun).toHaveBeenCalledTimes(2)
  expect(result.current.isRefetchError).toBe(true)
  await advance(1000)
  expect(result.current.data?.status).toBe('running')
  await advance(1000)
  expect(result.current.data?.status).toBe('timed_out')
  await advance(4000)
  expect(fetchRun).toHaveBeenCalledTimes(4)
})

it('cancels an outstanding run read and stops polling when the workspace unmounts', async () => {
  let signal: AbortSignal | undefined
  const fetchRun = vi.spyOn(api, 'run').mockImplementation((_, activeSignal) => {
    signal = activeSignal
    return new Promise(() => {})
  })
  const { unmount } = renderRun()
  await advance(50)
  expect(signal?.aborted).toBe(false)
  unmount()
  await advance(3000)
  expect(signal?.aborted).toBe(true)
  expect(fetchRun).toHaveBeenCalledTimes(1)
})
