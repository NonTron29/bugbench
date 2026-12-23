import { useQuery } from '@tanstack/react-query'
import type { Run } from '../types/api'
import { api, ApiError } from '../api/client'

export function useCatalog() {
  return useQuery({ queryKey: ['catalog'], queryFn: ({ signal }) => api.catalog(signal) })
}

export function useChallenge(slug: string) {
  return useQuery({
    queryKey: ['challenge', slug],
    queryFn: ({ signal }) => api.challenge(slug, signal),
    enabled: Boolean(slug),
  })
}

export function isActiveRun(run: Run) {
  return run.status === 'queued' || run.status === 'running'
}

export function useRun(id: string | null) {
  return useQuery({
    queryKey: ['run', id],
    queryFn: ({ signal }) => {
      if (!id) throw new Error('Missing run ID.')
      return api.run(id, signal)
    },
    enabled: Boolean(id),
    refetchInterval: (query) => {
      if (query.state.error instanceof ApiError && query.state.error.status === 404) return false
      return !query.state.data || isActiveRun(query.state.data) ? 1000 : false
    },
  })
}
