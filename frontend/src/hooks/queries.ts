import { useQuery } from '@tanstack/react-query'
import { api } from '../api/client'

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

export function useRun(id: string | null) {
  return useQuery({
    queryKey: ['run', id],
    queryFn: ({ signal }) => {
      if (!id) throw new Error('Missing run ID.')
      return api.run(id, signal)
    },
    enabled: Boolean(id),
  })
}
