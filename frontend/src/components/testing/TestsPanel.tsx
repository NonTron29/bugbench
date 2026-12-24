import { useEffect, useRef } from 'react'
import { CheckCircle2, Circle, Clock, MinusCircle, XCircle } from 'lucide-react'
import type { Run, SourceRange, TestCase, TestDefinition } from '../../types/api'
import { Feedback } from '../ui/Feedback'
import { TestDetails } from './TestDetails'

export type TestFocus = { id: string }

export function testStatus(test: TestCase) {
  if (test.outcome === 'error') return 'Error'
  if (test.status === 'failed') return 'Failed'
  if (test.status === 'skipped') return 'Skipped'
  return 'Passed'
}

const indicators = {
  Passed: CheckCircle2, Failed: XCircle, Error: XCircle, Skipped: MinusCircle, Pending: Clock, 'Not run': Circle,
}

export function TestsPanel({ definitions, error, retry, run, earlier, focus, onJump, onResult }: {
  definitions?: TestDefinition[]; error: boolean; retry: () => void; run?: Run; earlier: boolean;
  focus: TestFocus | null; onJump: (range: SourceRange) => void; onResult?: (id: string) => void
}) {
  const selected = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    if (focus && selected.current) {
      selected.current.open = true
      selected.current.scrollIntoView?.({ block: 'nearest' })
      selected.current.querySelector('summary')?.focus()
    }
  }, [focus, definitions])
  if (!definitions) return <Feedback kind={error ? 'error' : 'loading'} title={error ? 'Could not load test definitions' : 'Loading test definitions'}
    retry={error ? retry : undefined} />
  if (!definitions.length) return <Feedback title="No test definitions are available" detail="Execution results remain available in the results panel." />
  const pending = run?.status === 'queued' || run?.status === 'running'
  return <section className="test-explorer" aria-label="Test explorer">
    <h2>Test explorer</h2>
    {earlier && <p className="earlier-warning">Earlier revision. These outcomes describe revision {run?.revision}.</p>}
    {pending && <p className="test-explorer-note">{run.status === 'queued' ? 'Run queued.' : 'Run in progress.'} Individual outcomes appear after reporting.</p>}
    {run?.result && <p className="test-explorer-note">Outcomes from the latest run · revision {run.revision}</p>}
    {definitions.map((definition) => {
      const result = run?.result?.tests.find((item) => item.id === definition.id)
      const status = result ? testStatus(result) : pending ? 'Pending' : 'Not run'
      const Icon = indicators[status]
      return <details className="test-case explorer-case" key={definition.id} ref={focus?.id === definition.id ? selected : undefined}>
        <summary>
          <span className="test-name"><strong>{definition.title}</strong><code>{definition.method}</code></span>
          <span className={`test-outcome test-outcome--${status.toLowerCase().replace(' ', '-')}`}><Icon size={14} aria-hidden="true" />{status}</span>
        </summary>
        {definition.category && <p className="test-category">{definition.category}</p>}
        <TestDetails definition={definition} full onJump={onJump} />
        {result && onResult && <button className="button" onClick={() => onResult(definition.id)}>View execution result</button>}
      </details>
    })}
  </section>
}
