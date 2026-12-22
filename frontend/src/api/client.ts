import type { Catalog, Challenge, Run } from '../types/api'

export class ApiError extends Error {
  constructor(public status: number) {
    super(`Request failed (HTTP ${status}).`)
  }
}

async function get<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(`/api${path}`, {
    signal,
    headers: { Accept: 'application/json' },
    credentials: 'same-origin',
  })
  if (!response.ok) throw new ApiError(response.status)
  return (await response.json()) as T
}

export const api = {
  catalog: (signal: AbortSignal) => get<Catalog>('/challenges/', signal),
  challenge: (slug: string, signal: AbortSignal) =>
    get<Challenge>(`/challenges/${encodeURIComponent(slug)}/`, signal),
  run: (id: string, signal: AbortSignal) => get<Run>(`/runs/${encodeURIComponent(id)}/`, signal),
}
