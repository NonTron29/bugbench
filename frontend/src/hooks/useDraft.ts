import { useEffect, useState, useSyncExternalStore } from 'react'
import { useBlocker } from 'react-router-dom'
import type { Challenge } from '../types/api'
import { Draft } from '../workspace/draft'

export function useDraft(challenge: Challenge) {
  const [draft] = useState(() => new Draft(challenge.slug, challenge))
  const state = useSyncExternalStore(draft.subscribe, draft.snapshot)
  const warn = Object.keys(state.dirty).length > 0 || state.status === 'Saving' || state.resetting
  const blocker = useBlocker(warn)

  useEffect(draft.activate, [draft])
  useEffect(() => {
    if (!warn) return
    function beforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', beforeUnload)
    return () => window.removeEventListener('beforeunload', beforeUnload)
  }, [warn])

  useEffect(() => {
    if (blocker.state !== 'blocked') return
    if (window.confirm('This workspace has unconfirmed changes. Leave the workspace?')) blocker.proceed()
    else blocker.reset()
  }, [blocker])

  return { draft, state }
}
