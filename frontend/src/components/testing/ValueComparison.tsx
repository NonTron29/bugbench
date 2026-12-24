import { useState } from 'react'
import { diffLines } from 'diff'
import type { JsonValue } from '../../types/api'
import { CopyText } from '../ui/CopyText'

function canonical(value: JsonValue): JsonValue {
  if (Array.isArray(value)) return value.map(canonical)
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key])]))
  }
  return value
}

export function formatValue(value: JsonValue) {
  return JSON.stringify(canonical(value), null, 2)
}

type Difference = { tone: 'missing' | 'extra' | 'changed'; text: string }

function object(value: JsonValue): value is Record<string, JsonValue> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

export function describeDifferences(expected: JsonValue, actual: JsonValue): Difference[] {
  const changes: Difference[] = []
  function compare(left: JsonValue, right: JsonValue, path: string) {
    if (changes.length >= 12) return
    const wanted = formatValue(left)
    const got = formatValue(right)
    if (wanted === got) return
    if (Array.isArray(left) && Array.isArray(right)) {
      if (left.length !== right.length) {
        const missing = left.length > right.length
        const delta = Math.abs(left.length - right.length)
        changes.push({ tone: missing ? 'missing' : 'extra', text: `${path}: expected ${left.length} ${left.length === 1 ? 'element' : 'elements'}, received ${right.length} (${delta} ${missing ? 'missing' : 'extra'}).` })
        return
      }
      const leftItems = left.map(formatValue).sort()
      const rightItems = right.map(formatValue).sort()
      if (leftItems.every((item, index) => item === rightItems[index])) {
        changes.push({ tone: 'changed', text: `${path}: the same elements appear in a different order.` })
        return
      }
      left.forEach((value, index) => compare(value, right[index], `${path}[${index}]`))
    } else if (object(left) && object(right)) {
      for (const key of new Set([...Object.keys(left), ...Object.keys(right)])) {
        if (changes.length >= 12) break
        const name = `${path}[${JSON.stringify(key)}]`
        if (!Object.hasOwn(right, key)) changes.push({ tone: 'missing', text: `${name}: missing field.` })
        else if (!Object.hasOwn(left, key)) changes.push({ tone: 'extra', text: `${name}: unexpected field.` })
        else compare(left[key], right[key], name)
      }
    } else {
      changes.push({ tone: 'changed', text: `${path}: the value differs.` })
    }
  }
  compare(expected, actual, 'Value')
  return changes
}

export function ValueComparison({ expected, actual, equality }: { expected: JsonValue; actual: JsonValue; equality: boolean }) {
  const [mode, setMode] = useState<'split' | 'unified'>('split')
  const before = formatValue(expected)
  const after = formatValue(actual)
  const diff = diffLines(`${before}\n`, `${after}\n`)
  const expectedLines = diff.filter((chunk) => !chunk.added)
  const actualLines = diff.filter((chunk) => !chunk.removed)
  const changes = equality ? describeDifferences(expected, actual) : []
  return <section className="value-comparison" aria-label="Expected and actual values">
    <div className="comparison-toolbar">
      <strong>Expected versus actual</strong>
      <label>View <select aria-label="Comparison view" value={mode} onChange={(event) => setMode(event.target.value === 'unified' ? 'unified' : 'split')}>
        <option value="split">Side by side</option><option value="unified">Unified diff</option>
      </select></label>
    </div>
    {changes.length > 0 && <ul className="value-discrepancies">{changes.map(({ tone, text }) =>
      <li className={`value-difference--${tone}`} key={text}>{text}</li>)}</ul>}
    <div className="value-copy">
      <CopyText text={before} label="Copy expected" /><CopyText text={after} label="Copy actual" />
    </div>
    {mode === 'split' ? <div className="value-split">
      <div><strong>Expected</strong><pre aria-label="Expected value" tabIndex={0}>{expectedLines.map((chunk, index) => <span key={index} className={chunk.removed ? 'value-diff--remove' : undefined}>{chunk.value}</span>)}</pre></div>
      <div><strong>Actual</strong><pre aria-label="Actual value" tabIndex={0}>{actualLines.map((chunk, index) => <span key={index} className={chunk.added ? 'value-diff--add' : undefined}>{chunk.value}</span>)}</pre></div>
    </div> : <pre className="value-diff" aria-label="Unified value diff" tabIndex={0}>
      {diff.flatMap((chunk, index) => chunk.value.trimEnd().split('\n').map((line, offset) =>
        <span key={`${index}-${offset}`} className={chunk.added ? 'value-diff--add' : chunk.removed ? 'value-diff--remove' : undefined}>
          {chunk.added ? '+ ' : chunk.removed ? '− ' : '  '}{line}{'\n'}
        </span>))}
    </pre>}
  </section>
}
