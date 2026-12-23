import type { Catalog, Challenge, Run } from '../types/api'

export class ApiError extends Error {
  constructor(public status: number, public payload?: unknown) {
    const detail = payload && typeof payload === 'object' && 'detail' in payload ? payload.detail : undefined
    super(typeof detail === 'string' ? detail : `Request failed (HTTP ${status}).`)
  }
}

interface RevisionResponse {
  revision: number
  updated_at: string
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`/api${path}`, {
    credentials: 'same-origin',
    ...init,
    headers: { Accept: 'application/json', ...init.headers },
  })
  if (!response.ok) throw new ApiError(response.status, await response.json().catch(() => undefined))
  return (await response.json()) as T
}

function write<T>(path: string, method: 'POST' | 'PUT', body: object) {
  const cookie = document.cookie.split('; ').find((entry) => entry.startsWith('csrftoken='))
  const token = cookie ? decodeURIComponent(cookie.slice('csrftoken='.length)) : ''
  return request<T>(path, {
    method, body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', 'X-CSRFToken': token },
  })
}

const challengePath = (slug: string) => `/challenges/${encodeURIComponent(slug)}/`

export const api = {
  catalog: (signal: AbortSignal) => request<Catalog>('/challenges/', { signal }),
  challenge: (slug: string, signal?: AbortSignal) => request<Challenge>(challengePath(slug), { signal }),
  run: (id: string, signal: AbortSignal) => request<Run>(`/runs/${encodeURIComponent(id)}/`, { signal }),
  save: (slug: string, base_revision: number, files: Record<string, string>) =>
    write<RevisionResponse>(`${challengePath(slug)}draft/`, 'PUT', { base_revision, files }),
  reset: (slug: string, base_revision: number) =>
    write<RevisionResponse>(`${challengePath(slug)}reset/`, 'POST', { base_revision }),
  submit: (slug: string, revision: number) =>
    write<Run>(`${challengePath(slug)}runs/`, 'POST', { revision }),
}
