import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api, ApiError } from '../api/client'
import type { Challenge, Run } from '../types/api'
import { Draft } from './draft'

const path = 'posts/views.py'
const starter: Challenge = {
  slug: 'test-draft', version: 1, title: 'Fixture', difficulty: 'Easy', estimated_minutes: 1, skill: '',
  action: 'Start', status: 'not_started', attempt_count: 0, first_passed_at: null, hints_seen: 0, solution_seen: false,
  report: '', reproduction_steps: [], expected_behavior: '', revision: 0, latest_run_id: null, updated_at: null,
  files: [{ path, text: 'starter', editable: true }, { path: 'posts/tests.py', editable: false, text: 'tests' }],
}

const ack = (revision: number) => ({ revision, updated_at: 'now' })

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => { resolve = done })
  return { promise, resolve }
}

function queued(revision: number): Run {
  return {
    id: 'fixture-run', challenge_slug: starter.slug, challenge_version: 1, revision,
    status: 'queued', result: null, created_at: '', started_at: null, finished_at: null, duration_ms: null,
  }
}

describe('revisioned draft', () => {
  let draft: Draft
  let detach: () => void
  beforeEach(() => {
    vi.useFakeTimers()
    draft = new Draft(starter.slug, starter)
    detach = draft.activate()
  })

  afterEach(() => {
    detach()
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('debounces rapid keystrokes, uploads one final text, and rejects restricted files', async () => {
    const save = vi.spyOn(api, 'save').mockResolvedValue(ack(1))
    draft.edit('posts/tests.py', 'unauthorized')
    draft.edit(path, 'a')
    await vi.advanceTimersByTimeAsync(430)
    draft.edit(path, 'ab')
    await vi.advanceTimersByTimeAsync(499)
    expect(save).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(save).toHaveBeenCalledExactlyOnceWith(starter.slug, 0, { [path]: 'ab' })
    expect(draft.snapshot().status).toBe('Saved')
  })

  it('manually saves without waiting for the debounce', async () => {
    const save = vi.spyOn(api, 'save').mockResolvedValue(ack(1))
    draft.edit(path, 'manual')
    await draft.flush()
    expect(save).toHaveBeenCalledExactlyOnceWith(starter.slug, 0, { [path]: 'manual' })
  })

  it('keeps edits during an in-flight save and serializes the next revision', async () => {
    const first = deferred<ReturnType<typeof ack>>()
    const save = vi.spyOn(api, 'save').mockReturnValueOnce(first.promise).mockResolvedValueOnce(ack(2))
    draft.edit(path, 'first')
    const flush = draft.flush()
    draft.edit(path, 'second')
    await vi.advanceTimersByTimeAsync(900)
    expect(save).toHaveBeenCalledTimes(1)
    expect(draft.snapshot().dirty[path]).toBe('second')
    first.resolve(ack(1))
    await flush
    expect(save).toHaveBeenNthCalledWith(2, starter.slug, 1, { [path]: 'second' })
    expect(draft.snapshot()).toMatchObject({ revision: 2, status: 'Saved', local: { [path]: 'second' } })
  })

  it('keeps failed saves locally and retries on request', async () => {
    vi.spyOn(api, 'save').mockRejectedValueOnce(new TypeError('Network problem')).mockResolvedValueOnce(ack(1))
    draft.edit(path, 'keep')
    await draft.flush()
    expect(draft.snapshot()).toMatchObject({ status: 'Save failed', dirty: { [path]: 'keep' } })
    expect(await draft.flush()).toBe(true)
    expect(draft.snapshot().dirty).toEqual({})
  })

  it('stops on 409 and rebases only after an explicit choice', async () => {
    const save = vi.spyOn(api, 'save').mockRejectedValueOnce(new ApiError(409)).mockResolvedValueOnce(ack(3))
    draft.edit(path, 'local')
    await draft.flush()
    draft.edit(path, 'still local')
    await vi.advanceTimersByTimeAsync(2000)
    expect(save).toHaveBeenCalledTimes(1)
    expect(draft.snapshot()).toMatchObject({ status: 'Revision conflict', local: { [path]: 'still local' } })
    const remote = { ...starter, revision: 2, files: [{ ...starter.files[0], text: 'remote' }] }
    const reloaded = new Draft(starter.slug, remote)
    expect(reloaded.snapshot().status).toBe('Revision conflict')
    draft.adopt(remote, true)
    await draft.flush()
    expect(save).toHaveBeenNthCalledWith(2, starter.slug, 2, { [path]: 'still local' })
  })

  it('flushes through the confirmed revision and prevents a duplicate submission in flight', async () => {
    const waiting = deferred<Run>()
    const submit = vi.spyOn(api, 'submit').mockReturnValue(waiting.promise)
    vi.spyOn(api, 'save').mockResolvedValue(ack(1))
    draft.edit(path, 'fixed')
    const attempt = draft.submit()
    expect(await draft.submit()).toBeNull()
    await vi.advanceTimersByTimeAsync(0)
    expect(submit).toHaveBeenCalledExactlyOnceWith(starter.slug, 1, 'challenge')
    draft.edit(path, 'newer')
    waiting.resolve(queued(1))
    expect(await attempt).toMatchObject({ revision: 1 })
    expect(draft.snapshot().local[path]).toBe('newer')
  })

  it('waits for an active save before reset and invalidates the old editor state', async () => {
    const waiting = deferred<ReturnType<typeof ack>>()
    vi.spyOn(api, 'save').mockReturnValue(waiting.promise)
    const reset = vi.spyOn(api, 'reset').mockResolvedValue(ack(2))
    vi.spyOn(api, 'challenge').mockResolvedValue({ ...starter, revision: 2 })
    draft.edit(path, 'saved before reset')
    const save = draft.flush()
    const resetting = draft.reset()
    expect(reset).not.toHaveBeenCalled()
    waiting.resolve(ack(1))
    await save
    expect(await resetting).toBe(true)
    expect(reset).toHaveBeenCalledExactlyOnceWith(starter.slug, 1)
    expect(draft.snapshot()).toMatchObject({ local: { [path]: 'starter' }, revision: 2, generation: 1 })
  })

  it('preserves local text when reset fails', async () => {
    vi.spyOn(api, 'reset').mockRejectedValue(new ApiError(503))
    draft.edit(path, 'keep me')
    expect(await draft.reset()).toBe(false)
    expect(draft.snapshot()).toMatchObject({ local: { [path]: 'keep me' }, revision: 0, generation: 0 })
  })

  it('preserves a local revert if an in-flight write has an unknown outcome', async () => {
    let reject!: (error: Error) => void
    const awaiting = new Promise<ReturnType<typeof ack>>((_, fail) => { reject = fail })
    vi.spyOn(api, 'save').mockReturnValueOnce(awaiting).mockResolvedValueOnce(ack(2))
    draft.edit(path, 'sent')
    const flush = draft.flush()
    draft.edit(path, 'starter')
    reject(new TypeError('Connection closed'))
    expect(await flush).toBe(false)
    expect(draft.snapshot()).toMatchObject({ status: 'Revision conflict', dirty: { [path]: 'starter' } })
    draft.adopt({ ...starter, revision: 1, files: [{ ...starter.files[0], text: 'sent' }] }, true)
    await draft.flush()
    expect(draft.snapshot()).toMatchObject({ status: 'Saved', revision: 2, local: { [path]: 'starter' } })
  })
})
