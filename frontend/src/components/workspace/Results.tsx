import { useState } from 'react'
import { CheckCircle2, Circle, XCircle, MinusCircle, Copy, Clock } from 'lucide-react'
import type { Execution } from '../../hooks/useExecution'
import type { ProjectFrame, RepositoryFile, TestCase } from '../../types/api'
import { Feedback } from '../ui/Feedback'
import { Tabs } from '../ui/Tabs'

const runLabels = {
  queued: 'Queued', running: 'Running', passed: 'Passed', failed: 'Failed', timed_out: 'Timed out', error: 'Execution error',
}

const tabs = [{ id: 'tests', label: 'Test Results' }, { id: 'output', label: 'Output' }] as const
type ResultTab = (typeof tabs)[number]['id']
const priority = { failed: 0, skipped: 1, passed: 2 }

function CopyText({ text, label }: { text: string; label: string }) {
  const [feedback, setFeedback] = useState('')
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setFeedback('Copied')
    } catch {
      setFeedback('Copy unavailable. Select and copy the text.')
    }
  }
  return <div className="copy-text"><button className="button button--quiet" onClick={() => void copy()}><Copy size={13} />{label}</button>
    <span role="status">{feedback}</span></div>
}

interface FrameProps {
  files: RepositoryFile[]
  onJump: (frame: ProjectFrame) => void
}

function Frames({ frames, files, onJump }: FrameProps & { frames: ProjectFrame[] }) {
  if (!frames.length) return null
  return (
    <ul className="frames">
      {frames.map((frame, index) => {
        const text = `${frame.file}:${frame.line}`
        return <li key={index}>{files.some((file) => file.path === frame.file) && Number.isInteger(frame.line) && frame.line > 0
          ? <button className="frame-link" onClick={() => onJump(frame)}><code>{text}</code></button>
          : <code>{text} <span className="frame-unavailable">(unavailable)</span></code>}</li>
      })}
    </ul>
  )
}

function Case({ test, first, ...frames }: FrameProps & { test: TestCase; first: boolean }) {
  const Icon = test.status === 'passed' ? CheckCircle2 : test.status === 'failed' ? XCircle : MinusCircle
  return (
    <details className="test-case" open={first || undefined}>
      <summary><span className={`test-name run-state--${test.status}`}><Icon size={15} /><code>{test.name}</code></span><span className="test-status">{test.status}</span></summary>
      {test.message && <><pre tabIndex={0}>{test.message}</pre><CopyText text={test.message} label="Copy error" /></>}
      <Frames frames={test.frames ?? []} {...frames} />
    </details>
  )
}

export function Results({ execution, revision, unsaved, ...frames }: FrameProps & {
  execution: Execution; revision: number; unsaved: boolean
}) {
  const [tab, setTab] = useState<ResultTab>('tests')
  const { query, runId } = execution
  if (!runId) return <Feedback title="No test results yet" detail="Run tests to see how the repository behaves." />
  if (query.isPending) return <Feedback kind="loading" title="Loading latest run" />
  if (!query.data) return <Feedback kind="error" title="Could not load the latest run" retry={() => void query.refetch()} />
  const run = query.data
  const result = run.result
  const duration = run.duration_ms === null ? null : `${(run.duration_ms / 1000).toFixed(2)} s`
  const earlier = run.revision !== revision || unsaved
  const ordered = [...(result?.tests ?? [])].sort((a, b) => priority[a.status] - priority[b.status])
  const firstFailure = ordered.findIndex((test) => test.status === 'failed')
  const topFrames = result?.frames.filter((frame) => !ordered.some((test) =>
    test.frames?.some((entry) => entry.file === frame.file && entry.line === frame.line))) ?? []
  const StatusIcon = run.status === 'passed' ? CheckCircle2 : run.status === 'failed' || run.status === 'error' ? XCircle : run.status === 'timed_out' ? Clock : Circle
  return (
    <div className="console">
      <Tabs group="console" label="Run details" tabs={tabs} active={tab} onSelect={setTab} />
      <div className="result-body">
        <div className="result-overview">
          <strong className={`run-state run-state--${run.status}`}><StatusIcon size={14} />{runLabels[run.status]}</strong>
          {result && <span>{result.summary.total ? `${result.summary.passed} of ${result.summary.total} tests passed` : 'No tests ran'}</span>}
          {result && result.summary.failed > 0 && <span>{result.summary.failed} {result.summary.failed === 1 ? 'non-passing test' : 'non-passing tests'}</span>}
          {duration && <span>{duration}</span>}
          <span>Revision {run.revision}</span>
        </div>
        {run.status === 'passed' && <p className="pass-banner"><CheckCircle2 size={15} /> Challenge completed · {result?.summary.passed} tests passed{duration && ` in ${duration}`}</p>}
        {earlier && <p className="earlier-warning">Earlier revision. Line positions may have changed.</p>}
        {query.isError && <p role="status" className="result-message">Connection interrupted. Checking again when available.</p>}
        <div role="tabpanel" id="console-tests" aria-labelledby="console-tests-tab" hidden={tab !== 'tests'}>
          {!result && <p className="result-message">{run.status === 'queued' ? 'Waiting for the worker.' : 'Tests are executing.'}</p>}
          {result?.message && <p className="result-message">{result.message}</p>}
          {result?.message && !ordered.length && <CopyText text={result.message} label="Copy error" />}
          <Frames frames={topFrames} {...frames} />
          {ordered.map((test, index) => <Case key={`${run.id}-${test.id}-${index}`} test={test} first={index === firstFailure} {...frames} />)}
        </div>
        <div role="tabpanel" id="console-output" aria-labelledby="console-output-tab" hidden={tab !== 'output'}>
          {result?.output ? <>
            {result.output_truncated && <p className="result-message">Output was truncated by the runner.</p>}
            <CopyText text={result.output} label="Copy output" />
            <pre className="console-output" tabIndex={0}>{result.output}</pre>
          </> : <p className="result-message">No output available.</p>}
        </div>
      </div>
    </div>
  )
}
