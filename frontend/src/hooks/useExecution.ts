import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { ApiError } from '../api/client'
import type { Challenge, Run, RunSuite } from '../types/api'
import type { Draft } from '../workspace/draft'
import { isActiveRun, useRun } from './queries'

export function useExecution(challenge: Challenge, draft: Draft) {
  const client = useQueryClient()
  const [runId, setRunId] = useState(challenge.latest_run_id)
  const latestId = useRef(runId)
  const query = useRun(runId)
  const lock = useRef(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string>()
  const handled = useRef<string>(null)
  const missing = query.error instanceof ApiError && query.error.status === 404
  const active = Boolean(runId && !missing && (!query.data || isActiveRun(query.data)))

  useEffect(() => {
    const run = query.data
    if (!run || isActiveRun(run) || handled.current === run.id) return
    handled.current = run.id
    void client.invalidateQueries({ queryKey: ['attempts', challenge.slug] })
    void client.invalidateQueries({ queryKey: ['catalog'] })
    void client.invalidateQueries({ queryKey: ['challenge', challenge.slug] })
  }, [challenge.slug, client, query.data])

  async function start(showResults: () => void, suite: RunSuite = 'challenge') {
    if (lock.current || draft.snapshot().resetting) return
    const current = latestId.current
    if (current) {
      const state = client.getQueryState<Run>(['run', current])
      const notFound = state?.error instanceof ApiError && state.error.status === 404
      if (!notFound && (!state?.data || isActiveRun(state.data))) return
    }
    lock.current = true
    setSubmitting(true)
    setError(undefined)
    try {
      const run = await draft.submit(suite)
      if (!run) return
      latestId.current = run.id
      client.setQueryData(['run', run.id], run)
      setRunId(run.id)
      void client.invalidateQueries({ queryKey: ['attempts', challenge.slug] })
      showResults()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not queue tests.')
    } finally {
      lock.current = false
      setSubmitting(false)
    }
  }

  return { query, runId, start, active, submitting, error }
}

export type Execution = ReturnType<typeof useExecution>
