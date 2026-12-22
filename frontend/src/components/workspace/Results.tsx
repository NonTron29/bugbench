import { CheckCircle2, Circle, XCircle, MinusCircle } from 'lucide-react'
import { useRun } from '../../hooks/queries'
import type { ProjectFrame } from '../../types/api'
import { Feedback } from '../ui/Feedback'

const runLabels = {
  queued: 'Queued', running: 'Running', passed: 'Passed', failed: 'Failed', timed_out: 'Timed out', error: 'Execution error',
}

function Frames({ frames }: { frames: ProjectFrame[] }) {
  if (!frames.length) return null
  return <ul className="frames">{frames.map((frame, index) => <li key={index}><code>{frame.file}:{frame.line}</code></li>)}</ul>
}

export function Results({ runId, revision }: { runId: string | null; revision: number }) {
  const query = useRun(runId)
  if (!runId) return <Feedback title="No test results yet" detail="Completed runs for this challenge will appear here." />
  if (query.isPending) return <Feedback kind="loading" title="Loading latest run" />
  if (!query.data) return <Feedback kind="error" title="Could not load the latest run" retry={() => void query.refetch()} />
  const run = query.data
  const result = run.result
  return (
    <div className="result-body">
      <div className="result-overview">
        <strong className={`run-state run-state--${run.status}`}><Circle size={10} />{runLabels[run.status]}</strong>
        {result && <span>{result.summary.passed} of {result.summary.total} tests passed</span>}
        {run.duration_ms != null && <span>{run.duration_ms} ms</span>}
        <span>Revision {run.revision}{run.revision !== revision ? ' · Earlier revision' : ''}</span>
      </div>
      {!result && <p className="result-message">This run had no results when the workspace loaded.</p>}
      {result?.message && <p className="result-message">{result.message}</p>}
      {result && (result.tests.length === 0 || result.frames.some((frame) => !result.tests.some(
        (test) => test.frames?.some((entry) => entry.file === frame.file && entry.line === frame.line),
      ))) && <Frames frames={result.frames} />}
      {result?.tests.map((test) => {
        const Icon = test.status === 'passed' ? CheckCircle2 : test.status === 'failed' ? XCircle : MinusCircle
        return (
          <details key={test.id} className="test-case">
            <summary><span className={`test-name run-state--${test.status}`}><Icon size={15} /><code>{test.name}</code></span><span className="test-status">{test.status}</span></summary>
            {test.message && <pre>{test.message}</pre>}
            <Frames frames={test.frames ?? []} />
          </details>
        )
      })}
      {result?.output && <details className="test-case output"><summary>Raw output{result.output_truncated ? ' (truncated)' : ''}</summary><pre>{result.output}</pre></details>}
    </div>
  )
}
