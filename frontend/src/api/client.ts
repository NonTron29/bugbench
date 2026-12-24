import type { AttemptPage, Catalog, Challenge, RevealedHints, ReviewFile, Run, RunSuite, SolutionReview, TestDefinition } from '../types/api'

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
  tests: (slug: string, version: number, signal: AbortSignal) =>
    request<{ version: number; tests: TestDefinition[] }>(`${challengePath(slug)}tests/?version=${version}`, { signal }),
  run: (id: string, signal: AbortSignal) => request<Run>(`/runs/${encodeURIComponent(id)}/`, { signal }),
  save: (slug: string, base_revision: number, files: Record<string, string>) =>
    write<RevisionResponse>(`${challengePath(slug)}draft/`, 'PUT', { base_revision, files }),
  reset: (slug: string, base_revision: number) =>
    write<RevisionResponse>(`${challengePath(slug)}reset/`, 'POST', { base_revision }),
  submit: (slug: string, revision: number, suite: RunSuite) =>
    write<Run>(`${challengePath(slug)}runs/`, 'POST', { revision, suite }),
  hints: (slug: string, signal: AbortSignal) =>
    request<RevealedHints>(`${challengePath(slug)}hint/`, { signal }),
  revealHint: (slug: string, level: number) =>
    write<RevealedHints>(`${challengePath(slug)}hint/`, 'POST', { level }),
  solution: (slug: string, confirmed: boolean) =>
    write<SolutionReview>(`${challengePath(slug)}solution/`, 'POST', { confirmed }),
  reflection: (slug: string, signal: AbortSignal) =>
    request<{ answer: string }>(`${challengePath(slug)}reflection/`, { signal }),
  starter: (slug: string, signal: AbortSignal) =>
    request<{ files: ReviewFile[] }>(`${challengePath(slug)}starter/`, { signal }),
  attempts: (slug: string, page: number, signal: AbortSignal) =>
    request<AttemptPage>(`${challengePath(slug)}runs/?page=${page}`, { signal }),
  snapshot: (id: string, signal: AbortSignal) =>
    request<{ id: string; revision: number; files: ReviewFile[] }>(`/runs/${encodeURIComponent(id)}/snapshot/`, { signal }),
}
