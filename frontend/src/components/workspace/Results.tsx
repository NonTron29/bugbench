import { CheckCircle2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { Execution } from '../../hooks/useExecution'
import type { Challenge, ProjectFrame, RepositoryFile, ReviewFile, Run, TestDefinition } from '../../types/api'
import { AttemptHistory } from '../learning/AttemptHistory'
import { Feedback } from '../ui/Feedback'
import { Tabs } from '../ui/Tabs'
import { RunReport } from './RunReport'
import type { TestFocus } from '../testing/TestsPanel'

const tabs = [{ id: 'tests', label: 'Test Results' }, { id: 'output', label: 'Output' }, { id: 'history', label: 'History' }] as const
export type ResultTab = (typeof tabs)[number]['id']

function Completion({ run, challenge, onReview }: { run: Run; challenge: Challenge; onReview: () => void }) {
  const first = challenge.first_passed_at && run.finished_at &&
    Date.parse(challenge.first_passed_at) === Date.parse(run.finished_at)
  if (!first) return null
  return <section className="completion-panel">
    <p className="pass-banner"><CheckCircle2 size={15} /> Challenge completed · {run.result?.summary.passed} tests passed
      {run.duration_ms !== null && ` in ${(run.duration_ms / 1000).toFixed(2)} s`}</p>
    <div className="completion-actions">
      <span>{challenge.attempt_count} {challenge.attempt_count === 1 ? 'attempt' : 'attempts'} · {challenge.hints_seen} {challenge.hints_seen === 1 ? 'hint' : 'hints'} used</span>
      <button className="button" onClick={onReview}>Review Solution</button>
      <Link className="button button--quiet" to="/">Return to Challenges</Link>
      {challenge.next_challenge && <Link className="button button--primary" to={`/challenges/${challenge.next_challenge.slug}`}>Next Challenge</Link>}
    </div>
  </section>
}

export function Results({ execution, revision, unsaved, challenge, draftFiles, onReview, files, onJump, definitions, focus, tab, setTab, onInspect }: {
  execution: Execution; revision: number; unsaved: boolean; challenge: Challenge; draftFiles: ReviewFile[]
  files: RepositoryFile[]; onReview: () => void; onJump: (frame: ProjectFrame & { endLine?: number }) => void
  definitions?: TestDefinition[]; focus: TestFocus | null; tab: ResultTab; setTab: (tab: ResultTab) => void
  onInspect: (id: string) => void
}) {
  const { query, runId } = execution
  const run = query.data
  return (
    <div className="console">
      <Tabs group="console" label="Run details" tabs={tabs} active={tab} onSelect={setTab} />
      {tab === 'history' ? <div role="tabpanel" id="console-history" aria-labelledby="console-history-tab">
        <AttemptHistory challenge={challenge} draftFiles={draftFiles} definitions={definitions} onTestSource={onJump} />
      </div> : run ? (
        <RunReport run={run} tab={tab} group="console" earlier={run.revision !== revision || unsaved}
          stale={query.isError} files={files} onJump={onJump} onInspect={onInspect} focus={focus}
          definitions={run.challenge_version === challenge.version ? definitions : undefined}
          notice={run.suite !== 'custom' && run.status === 'passed' && <Completion run={run} challenge={challenge} onReview={onReview} />} />
      ) : <div role="tabpanel" id={`console-${tab}`} aria-labelledby={`console-${tab}-tab`}>
        {!runId ? <Feedback title="No test results yet" detail="Run tests to see how the repository behaves." /> :
          query.isPending ? <Feedback kind="loading" title="Loading latest run" /> :
            <Feedback kind="error" title="Could not load the latest run" retry={() => void query.refetch()} />}
      </div>}
    </div>
  )
}
