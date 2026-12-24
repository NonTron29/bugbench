import { diffLines } from 'diff'
import { useId, useState } from 'react'
import type { ReviewFile } from '../../types/api'
import { Modal } from '../ui/Modal'

export interface ComparisonPair {
  id: string
  before: { label: string; files: readonly ReviewFile[] }
  after: { label: string; files: readonly ReviewFile[] }
}

interface Line {
  text: string
  number: number
}

interface Row {
  before?: Line
  after?: Line
}

export function diffRows(before: string, after: string): Row[] {
  let previous = 1
  let next = 1
  return diffLines(before, after).flatMap((change) =>
    change.value.replace(/\n$/, '').split('\n').map((text): Row => ({
      before: !change.added ? { text, number: previous++ } : undefined,
      after: !change.removed ? { text, number: next++ } : undefined,
    })))
}

function alignChanges(rows: Row[]) {
  const aligned: Row[] = []
  let removed: Line[] = []
  let added: Line[] = []
  function appendChanges() {
    for (let i = 0; i < Math.max(removed.length, added.length); i++) {
      aligned.push({ before: removed[i], after: added[i] })
    }
    removed = []
    added = []
  }
  for (const row of rows) {
    if (row.before && row.after) {
      appendChanges()
      aligned.push(row)
    } else if (row.before) removed.push(row.before)
    else if (row.after) added.push(row.after)
  }
  appendChanges()
  return aligned
}

export function Comparison({ pairs, onClose }: { pairs: ComparisonPair[]; onClose: () => void }) {
  const titleId = useId()
  const [pairId, setPairId] = useState(pairs[0]?.id)
  const [path, setPath] = useState('')
  const [sideBySide, setSideBySide] = useState(false)
  const pair = pairs.find((item) => item.id === pairId) ?? pairs[0]
  if (!pair) return null
  const names = [...new Set([...pair.before.files, ...pair.after.files].map((file) => file.path))]
  const file = names.includes(path) ? path : names[0]
  const rows = file ? diffRows(
    pair.before.files.find((entry) => entry.path === file)?.text ?? '',
    pair.after.files.find((entry) => entry.path === file)?.text ?? '',
  ) : []

  return (
    <Modal titleId={titleId} className="comparison-dialog" onClose={onClose}>
      <h2 id={titleId}>Compare code</h2>
      <div className="comparison-toolbar">
        <label>Versions <select value={pair.id} onChange={(event) => setPairId(event.target.value)}>
          {pairs.map((option) => <option key={option.id} value={option.id}>{option.before.label} → {option.after.label}</option>)}
        </select></label>
        {file && <label>File <select value={file} onChange={(event) => setPath(event.target.value)}>
          {names.map((name) => <option key={name}>{name}</option>)}
        </select></label>}
        <label className="comparison-layout">Layout <select value={sideBySide ? 'side' : 'unified'} onChange={(event) => setSideBySide(event.target.value === 'side')}>
          <option value="unified">Unified</option><option value="side">Side by side</option>
        </select></label>
      </div>
      <p>{pair.before.label} → {pair.after.label}{file && <> · <code>{file}</code></>}</p>
      {rows.length ? (
        <div className={`diff-scroll ${sideBySide ? 'diff--side' : ''}`} tabIndex={0} aria-label="Code differences">
          <table className="diff-unified"><thead><tr><th scope="col">Old</th><th scope="col">New</th><th scope="col">Source</th></tr></thead>
            <tbody>{rows.map(({ before, after }, index) => (
              <tr key={index} className={!before ? 'diff-added' : !after ? 'diff-removed' : undefined}>
                <td>{before?.number}</td><td>{after?.number}</td>
                <td><code>{!before ? '+ ' : !after ? '− ' : '  '}{(after ?? before)?.text}</code></td>
              </tr>
            ))}</tbody>
          </table>
          {sideBySide && <table className="diff-side"><thead><tr><th scope="colgroup" colSpan={2}>{pair.before.label}</th><th scope="colgroup" colSpan={2}>{pair.after.label}</th></tr></thead>
            <tbody>{alignChanges(rows).map(({ before, after }, index) => {
              const modified = before?.text !== after?.text
              const removed = modified && before ? 'diff-removed' : undefined
              const added = modified && after ? 'diff-added' : undefined
              return <tr key={index}>
                <td className={removed}>{before?.number}</td>
                <td className={removed}><code>{before && `${removed ? '− ' : '  '}${before.text}`}</code></td>
                <td className={added}>{after?.number}</td>
                <td className={added}><code>{after && `${added ? '+ ' : '  '}${after.text}`}</code></td>
              </tr>
            })}</tbody>
          </table>}
        </div>
      ) : <p>No source lines to compare.</p>}
      <div className="dialog-actions"><button className="button" onClick={onClose} autoFocus>Close</button></div>
    </Modal>
  )
}
