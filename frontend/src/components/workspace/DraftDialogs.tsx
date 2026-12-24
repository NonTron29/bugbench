import { useEffect, useRef, useState } from 'react'
import { api } from '../../api/client'
import type { Challenge } from '../../types/api'
import type { Draft, DraftSnapshot } from '../../workspace/draft'

export function ResetDialog({ onClose, onConfirm, personalTests }: { onClose: () => void; onConfirm: () => void; personalTests?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { dialog.current?.showModal() }, [])
  return (
    <dialog ref={dialog} className="workspace-dialog" aria-labelledby="reset-title" onCancel={onClose}>
      <h2 id="reset-title">Reset this draft?</h2>
      <p>Saved and unsaved edits will be replaced with the starter files. Your test attempts and completion will be kept.</p>
      {personalTests && <p>This also restores the template in <code>my_tests.py</code>.</p>}
      <div className="dialog-actions">
        <button className="button" onClick={onClose} autoFocus>Cancel</button>
        <button className="button button--primary" onClick={onConfirm}>Reset draft</button>
      </div>
    </dialog>
  )
}

export function ConflictDialog({ slug, state, draft, onClose }: {
  slug: string
  state: DraftSnapshot
  draft: Draft
  onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [remote, setRemote] = useState<Challenge>()
  const [error, setError] = useState(false)
  const [retry, setRetry] = useState(0)
  useEffect(() => { dialog.current?.showModal() }, [])
  useEffect(() => {
    const controller = new AbortController()
    void api.challenge(slug, controller.signal).then(setRemote, () => {
      if (!controller.signal.aborted) setError(true)
    })
    return () => controller.abort()
  }, [slug, retry])

  return (
    <dialog ref={dialog} className="workspace-dialog conflict-dialog" aria-labelledby="conflict-title" onCancel={onClose}>
      <h2 id="conflict-title">Compare revisions</h2>
      <p>Your changes are still in this tab. Review them against the saved draft before choosing which version to keep.</p>
      {error && <p role="alert">Could not load the saved draft. <button className="button" onClick={() => {
        setError(false)
        setRetry(retry + 1)
      }}>Retry</button></p>}
      {!remote && !error && <p role="status">Loading saved draft…</p>}
      {remote && (
        <div className="conflict-files">
          <p>Saved revision {remote.revision}</p>
          {Object.entries(state.dirty).map(([path, text]) => {
            const file = remote.files.find((item) => item.path === path)
            return (
              <section key={path}>
                <h3><code>{path}</code></h3>
                <div className="conflict-grid">
                  <div><h4>Your text</h4><pre tabIndex={0}>{text}</pre></div>
                  <div><h4>Saved text</h4><pre tabIndex={0}>{file?.text ?? 'File unavailable'}</pre></div>
                </div>
              </section>
            )
          })}
        </div>
      )}
      <div className="dialog-actions">
        <button className="button" onClick={onClose} autoFocus>Close</button>
        <button className="button" disabled={!remote} onClick={() => {
          if (remote) draft.adopt(remote, false)
          onClose()
        }}>Use saved draft</button>
        <button className="button button--primary" disabled={!remote || !Object.keys(state.dirty).length} onClick={() => {
          if (remote) draft.adopt(remote, true)
          onClose()
        }}>Keep and save my changes</button>
      </div>
    </dialog>
  )
}
