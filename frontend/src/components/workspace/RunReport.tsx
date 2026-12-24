import { useEffect, useRef } from 'react'
import { CheckCircle2, Circle, XCircle, MinusCircle, Clock } from 'lucide-react'
import type { ReactNode } from 'react'
import type { ProjectFrame, RepositoryFile, Run, SourceRange, TestCase, TestDefinition } from '../../types/api'
import { AssertionResults, FailureExplanation } from '../testing/AssertionResults'
import { TestDetails } from '../testing/TestDetails'
import { testStatus, type TestFocus } from '../testing/TestsPanel'
import { CopyText } from '../ui/CopyText'

export const runLabels = {
  queued: 'Queued', running: 'Running', passed: 'Passed', failed: 'Failed', timed_out: 'Timed out', error: 'Execution error',
}

const priority = { failed: 0, skipped: 1, passed: 2 }

interface FrameProps {
  files: RepositoryFile[]
  onJump?: (frame: ProjectFrame & { endLine?: number }) => void
}

function Frames({ frames, files, onJump }: FrameProps & { frames: ProjectFrame[] }) {
  if (!frames.length) return null
  return (
    <ul className="frames">
      {frames.map((frame, index) => {
        const text = `${frame.file}:${frame.line}`
        return <li key={index}>{onJump && files.some((file) => file.path === frame.file) && Number.isInteger(frame.line) && frame.line > 0
          ? <button className="frame-link" onClick={() => onJump(frame)}><code>{text}</code></button>
          : <code>{text} {onJump && <span className="frame-unavailable">(unavailable)</span>}</code>}</li>
      })}
    </ul>
  )
}

function Case({ test, first, definition, focus, onInspect, onTestSource, ...frames }: FrameProps & {
  test: TestCase; first: boolean; definition?: TestDefinition; focus: TestFocus | null;
  onInspect?: (id: string) => void; onTestSource?: (range: SourceRange) => void
}) {
  const element = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    if (focus?.id === test.id && element.current) {
      element.current.open = true
      element.current.scrollIntoView?.({ block: 'nearest' })
      element.current.querySelector('summary')?.focus()
    }
  }, [focus, test.id])
  const Icon = test.status === 'passed' ? CheckCircle2 : test.status === 'failed' ? XCircle : MinusCircle
  const applicationFrame = test.frames?.slice().reverse().find((frame) => frames.files.some((file) => file.editable && file.path === frame.file))
  const applicationSource = definition?.related.find((entry) => frames.files.some((file) => file.editable && file.path === entry.file))
  const jumpToTest = onTestSource ?? frames.onJump
  return (
    <details className="test-case" open={first || undefined} ref={element}>
      <summary>
        <Icon size={15} aria-hidden="true" className={`run-state--${test.status}`} />
        <span className="test-name">{definition && <strong>{definition.title}</strong>}<code>{test.name}</code></span>
        <span className="test-status">{testStatus(test)}{test.duration_ms !== undefined && ` · ${test.duration_ms} ms`}</span>
      </summary>
      <FailureExplanation kind={test.error_type} message={test.message} />
      <AssertionResults test={test} definition={definition} />
      {test.message && <><pre tabIndex={0}>{test.message}</pre><CopyText text={test.message} label="Copy error" /></>}
      <Frames frames={test.frames ?? []} {...frames} />
      {frames.onJump && (applicationFrame || applicationSource) && <button className="button" onClick={() => {
        if (applicationFrame) frames.onJump?.(applicationFrame)
        else if (applicationSource) frames.onJump?.({ file: applicationSource.file, line: 1 })
      }}>View Relevant Application Source</button>}
      {definition && jumpToTest && <button className="button" onClick={() => jumpToTest(definition.source)}>View Test Source</button>}
      {definition && <details className="result-test-lesson"><summary>Test purpose and Arrange, Act, Assert</summary>
        <TestDetails definition={definition} />
        {onInspect && <button className="button" onClick={() => onInspect(test.id)}>Inspect in Tests</button>}
      </details>}
    </details>
  )
}


export function RunReport({ run, tab, group, earlier, stale, notice, definitions = [], focus = null, onInspect, onTestSource, ...frames }: FrameProps & {
  run: Run
  tab: 'tests' | 'output'
  group: string
  earlier?: boolean
  stale?: boolean
  notice?: ReactNode
  definitions?: TestDefinition[]
  focus?: TestFocus | null
  onInspect?: (id: string) => void
  onTestSource?: (range: SourceRange) => void
}) {
  const result = run.result
  const duration = run.duration_ms === null ? null : `${(run.duration_ms / 1000).toFixed(2)} s`
  const ordered = [...(result?.tests ?? [])].sort((a, b) => priority[a.status] - priority[b.status])
  const firstFailure = ordered.findIndex((test) => test.status === 'failed')
  const topFrames = result?.frames.filter((frame) => !ordered.some((test) =>
    test.frames?.some((entry) => entry.file === frame.file && entry.line === frame.line))) ?? []
  const StatusIcon = run.status === 'passed' ? CheckCircle2 : run.status === 'failed' || run.status === 'error' ? XCircle : run.status === 'timed_out' ? Clock : Circle
  return (
    <div className="result-body">
      <div className="result-overview">
        {run.suite === 'custom' && <strong>My tests</strong>}
        <strong className={`run-state run-state--${run.status}`}><StatusIcon size={14} />{runLabels[run.status]}</strong>
        {result && <span>{result.summary.total ? `${result.summary.passed} of ${result.summary.total} tests passed` : 'No tests ran'}</span>}
        {result && result.summary.failed > 0 && <span>{result.summary.failed} {result.summary.failed === 1 ? 'non-passing test' : 'non-passing tests'}</span>}
        {duration && <span>{duration}</span>}
        <span>Revision {run.revision}</span>
      </div>
      {run.suite === 'custom' && <p className="test-explorer-note">Personal tests do not affect challenge completion.</p>}
      {notice}
      {earlier && <p className="earlier-warning">Earlier revision. Line positions may have changed.</p>}
      {stale && <p role="status" className="result-message">Connection interrupted. Checking again when available.</p>}
      <div role="tabpanel" id={`${group}-tests`} aria-labelledby={`${group}-tests-tab`} hidden={tab !== 'tests'}>
        {!result && <p className="result-message">{run.status === 'queued' ? 'Waiting for the worker.' : 'Tests are executing.'}</p>}
        {result?.message && <p className="result-message">{result.message}</p>}
        {run.status === 'timed_out' || result?.message && !ordered.length
          ? <FailureExplanation kind={run.status === 'timed_out' ? 'Timeout' : undefined} message={result?.message} /> : null}
        {result && !ordered.length && <p className="test-explorer-note">No individual assertion results are available for this run.</p>}
        {result?.message && !ordered.length && <CopyText text={result.message} label="Copy error" />}
        <Frames frames={topFrames} {...frames} />
        {ordered.map((test, index) => <Case key={`${run.id}-${test.id}-${index}`} test={test} first={index === firstFailure}
          definition={definitions.find((entry) => entry.id === test.id)} focus={focus} onInspect={onInspect}
          onTestSource={onTestSource} {...frames} />)}
      </div>
      <div role="tabpanel" id={`${group}-output`} aria-labelledby={`${group}-output-tab`} hidden={tab !== 'output'}>
        {result?.output ? <>
          {result.output_truncated && <p className="result-message">Output was truncated by the runner.</p>}
          <CopyText text={result.output} label="Copy output" />
          <pre className="console-output" tabIndex={0}>{result.output}</pre>
        </> : <p className="result-message">No output available.</p>}
      </div>
    </div>
  )
}
