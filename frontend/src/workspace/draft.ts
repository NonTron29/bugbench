import { api, ApiError } from '../api/client'
import type { RunSuite, Challenge } from '../types/api'

type Files = Record<string, string>
export type SaveStatus = 'Saved' | 'Unsaved changes' | 'Saving' | 'Save failed' | 'Revision conflict'
export const AUTOSAVE_MS = 500

export interface DraftSnapshot {
  revision: number
  local: Files
  dirty: Files
  status: SaveStatus
  error: string | null
  resetting: boolean
  generation: number
}

interface Recovery {
  conflict?: boolean
  revision: number
  files: Files
}

function editableText(challenge: Challenge) {
  return Object.fromEntries(challenge.files.filter((file) => file.editable).map((file) => [file.path, file.text]))
}

function readRecovery(key: string): Recovery | undefined {
  try {
    const raw = sessionStorage.getItem(key)
    const value = raw ? JSON.parse(raw) as Recovery : undefined
    return Number.isInteger(value?.revision) && value?.files && typeof value.files === 'object' ? value : undefined
  } catch { return undefined }
}

export class Draft {
  private confirmed: Files
  private current: DraftSnapshot
  private listeners = new Set<() => void>()
  private pending: Promise<boolean> | null = null
  private sent: Files | null = null
  private timer: ReturnType<typeof setTimeout> | undefined
  private lastEdit = Date.now()
  private held = false
  private attached = false
  private key: string

  constructor(private slug: string, challenge: Challenge) {
    this.key = `bugbench.draft.${slug}.${challenge.version}`
    this.confirmed = editableText(challenge)
    const recovery = readRecovery(this.key)
    const dirty = Object.fromEntries(Object.entries(recovery?.files ?? {}).filter(([path, text]) =>
      Object.hasOwn(this.confirmed, path) && typeof text === 'string' && text !== this.confirmed[path]))
    const status = Object.keys(dirty).length
      ? recovery?.revision === challenge.revision && !recovery.conflict ? 'Unsaved changes' : 'Revision conflict'
      : 'Saved'
    this.current = {
      revision: challenge.revision, local: { ...this.confirmed, ...dirty }, dirty,
      status, error: null, resetting: false, generation: 0,
    }
  }

  snapshot = () => this.current

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  activate = () => {
    this.attached = true
    this.publish({})
    this.schedule()
    return () => { this.attached = false; clearTimeout(this.timer) }
  }

  private changes(local = this.current.local) {
    return Object.fromEntries(Object.entries(local).filter(([path, text]) => text !== this.confirmed[path]))
  }

  private publish(update: Partial<DraftSnapshot>) {
    this.current = { ...this.current, ...update }
    const dirty = this.changes()
    for (const [path, text] of Object.entries(this.sent ?? {})) {
      if (text !== this.current.local[path]) dirty[path] = this.current.local[path]
    }
    this.current.dirty = dirty
    if (this.attached) {
      try {
        const backup = { revision: this.current.revision, files: dirty, conflict: this.current.status === 'Revision conflict' }
        if (Object.keys(dirty).length) sessionStorage.setItem(this.key, JSON.stringify(backup))
        else sessionStorage.removeItem(this.key)
      } catch { /* The editor still keeps its in-memory copy. */ }
    }
    for (const listener of this.listeners) listener()
  }

  private schedule() {
    clearTimeout(this.timer)
    if (!this.attached || this.held || this.pending || this.current.status !== 'Unsaved changes') return
    this.timer = setTimeout(() => { void this.saveOne() }, Math.max(0, AUTOSAVE_MS - (Date.now() - this.lastEdit)))
  }

  edit = (path: string, text: string) => {
    if (!Object.hasOwn(this.confirmed, path) || this.current.resetting || text === this.current.local[path]) return
    this.lastEdit = Date.now()
    const local = { ...this.current.local, [path]: text }
    const status = this.current.status === 'Revision conflict' ? 'Revision conflict' :
      this.pending ? 'Saving' : Object.keys(this.changes(local)).length ? 'Unsaved changes' : 'Saved'
    this.publish({ local, status, error: status === 'Revision conflict' ? this.current.error : null })
    this.schedule()
  }

  private failure(error: unknown, operation: string) {
    const conflict = error instanceof ApiError && error.status === 409
    const message = error instanceof Error ? error.message : 'Unknown error.'
    this.publish({ status: conflict ? 'Revision conflict' : 'Save failed', error: `${operation} ${message}` })
  }

  private saveOne() {
    if (this.pending) return this.pending
    if (this.current.status === 'Revision conflict') return Promise.resolve(false)
    const files = this.changes()
    if (!Object.keys(files).length) return Promise.resolve(true)
    this.sent = files
    const revision = this.current.revision
    const save = (async () => {
      try {
        const saved = await api.save(this.slug, revision, files)
        this.confirmed = { ...this.confirmed, ...files }
        this.sent = null
        this.publish({
          revision: saved.revision,
          status: Object.keys(this.changes()).length ? 'Unsaved changes' : 'Saved',
          error: null,
        })
        return true
      } catch (error) {
        const reverted = Object.keys(files).some((path) => this.current.local[path] === this.confirmed[path])
        const uncertain = !(error instanceof ApiError) || error.status === 409 || error.status >= 500
        if (reverted && uncertain) {
          this.publish({ status: 'Revision conflict', error: 'Could not confirm the save. Compare your changes with the saved draft.' })
        } else {
          this.sent = null
          this.failure(error, 'Could not save.')
        }
        return false
      } finally {
        this.pending = null
        this.schedule()
      }
    })()
    this.pending = save
    this.publish({ status: 'Saving', error: null })
    return save
  }

  flush = async () => {
    if (this.held) return false
    do {
      if (!await this.saveOne()) return false
    } while (!this.held && Object.keys(this.changes()).length)
    return true
  }

  async submit(suite: RunSuite = 'challenge') {
    if (this.held) return null
    this.held = true
    clearTimeout(this.timer)
    try {
      if (this.pending && !await this.pending) return null
      while (Object.keys(this.changes()).length) {
        if (!await this.saveOne()) return null
      }
      if (this.current.status === 'Revision conflict') return null
      return await api.submit(this.slug, this.current.revision, suite)
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        this.failure(error, 'Could not queue tests.')
        return null
      }
      throw error
    } finally {
      this.held = false
      this.schedule()
    }
  }

  async reset() {
    if (this.held) return false
    this.held = true
    clearTimeout(this.timer)
    this.publish({ resetting: true, error: null })
    let resetAccepted = false
    try {
      if (this.pending) await this.pending
      const saved = await api.reset(this.slug, this.current.revision)
      resetAccepted = true
      const remote = await api.challenge(this.slug)
      if (remote.revision !== saved.revision) {
        this.publish({ status: 'Revision conflict', error: 'The saved draft changed after the reset. Compare before continuing.' })
        return false
      }
      this.adopt(remote, false)
      return true
    } catch (error) {
      if (resetAccepted) {
        this.publish({ status: 'Revision conflict', error: 'Reset was saved, but the starter could not be loaded. Compare with the saved draft.' })
      } else this.failure(error, 'Could not reset.')
      return false
    } finally {
      this.held = false
      this.publish({ resetting: false })
      this.schedule()
    }
  }

  adopt(remote: Challenge, keepLocal: boolean) {
    const localChanges = this.current.dirty
    this.sent = null
    this.confirmed = editableText(remote)
    const local = { ...this.confirmed }
    if (keepLocal) {
      for (const [path, text] of Object.entries(localChanges)) {
        if (Object.hasOwn(local, path)) local[path] = text
      }
    }
    this.publish({
      revision: remote.revision, local, generation: this.current.generation + 1, error: null,
      status: Object.keys(this.changes(local)).length ? 'Unsaved changes' : 'Saved',
    })
    if (keepLocal) void this.flush()
  }
}
