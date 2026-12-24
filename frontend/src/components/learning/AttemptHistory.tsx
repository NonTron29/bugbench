import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { api } from '../../api/client'
import { useRun } from '../../hooks/queries'
import type { AttemptRow, Challenge, ReviewFile, SourceRange, TestDefinition } from '../../types/api'
import { Feedback } from '../ui/Feedback'
import { Tabs } from '../ui/Tabs'
import { RunReport, runLabels } from '../workspace/RunReport'
import { Comparison } from './Comparison'

const detailTabs = [{ id: 'tests', label: 'Attempt tests' }, { id: 'output', label: 'Attempt output' }, { id: 'source', label: 'Submitted source' }] as const

function SubmittedSource({ attempt, draftFiles }: { attempt: AttemptRow; draftFiles: ReviewFile[] }) {
  const [path, setPath] = useState('')
  const [compare, setCompare] = useState(false)
  const query = useQuery({
    queryKey: ['snapshot', attempt.id], queryFn: ({ signal }) => api.snapshot(attempt.id, signal), staleTime: Infinity,
  })
  if (!query.data) return <Feedback kind={query.isError ? 'error' : 'loading'} title={query.isError ? 'Could not load submitted source' : 'Loading submitted source'}
    retry={query.isError ? () => void query.refetch() : undefined} />
  const file = query.data.files.find((entry) => entry.path === path) ?? query.data.files[0]
  if (!file) return <Feedback title="No submitted source available" />
  return (
    <div className="history-source">
      <div className="comparison-toolbar">
        <label>Submitted file <select value={file.path} onChange={(event) => setPath(event.target.value)}>
          {query.data.files.map((entry) => <option key={entry.path}>{entry.path}</option>)}
        </select></label>
        <button className="button" onClick={() => setCompare(true)}>Compare with current draft</button>
      </div>
      <pre tabIndex={0} aria-label={`Read-only source for ${file.path}`}><code>{file.text}</code></pre>
      {compare && <Comparison onClose={() => setCompare(false)} pairs={[{
        id: 'history', before: { label: `Attempt ${attempt.attempt}`, files: query.data.files },
        after: { label: 'Current draft', files: draftFiles },
      }]} />}
    </div>
  )
}

function AttemptDetails({ attempt, draftFiles, onBack, version, definitions, onTestSource }: {
  attempt: AttemptRow; draftFiles: ReviewFile[]; onBack: () => void; version: number
  definitions?: TestDefinition[]; onTestSource?: (range: SourceRange) => void
}) {
  const [tab, setTab] = useState<(typeof detailTabs)[number]['id']>('tests')
  const query = useRun(attempt.id)
  return (
    <>
      <div className="history-toolbar">
        <button className="button" onClick={onBack}>Back to history</button>
        <strong>Historical attempt {attempt.attempt}{attempt.suite === 'custom' && ' · My tests'}</strong><span>Read-only snapshot · Revision {attempt.revision}</span>
      </div>
      <Tabs group="historical" label="Historical attempt details" tabs={detailTabs} active={tab} onSelect={setTab} />
      {tab === 'source' ? <div role="tabpanel" id="historical-source" aria-labelledby="historical-source-tab"><SubmittedSource attempt={attempt} draftFiles={draftFiles} /></div> :
        query.data ? <RunReport run={query.data} tab={tab} group="historical" files={[]}
          definitions={query.data.challenge_version === version ? definitions : undefined} onTestSource={onTestSource} /> :
          <Feedback kind={query.isError ? 'error' : 'loading'} title={query.isError ? 'Could not load attempt' : 'Loading attempt'}
            retry={query.isError ? () => void query.refetch() : undefined} />}
    </>
  )
}

export function AttemptHistory({ challenge, draftFiles, definitions, onTestSource }: {
  challenge: Challenge; draftFiles: ReviewFile[]; definitions?: TestDefinition[]; onTestSource?: (range: SourceRange) => void
}) {
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState<AttemptRow>()
  const query = useQuery({
    queryKey: ['attempts', challenge.slug, challenge.version, page],
    queryFn: ({ signal }) => api.attempts(challenge.slug, page, signal),
    refetchInterval: (state) => !selected && state.state.data?.results.some((row) => row.status === 'queued' || row.status === 'running') ? 1000 : false,
  })
  if (selected) return <AttemptDetails key={selected.id} attempt={selected} version={challenge.version}
    draftFiles={selected.suite === 'custom' ? draftFiles : draftFiles.filter((file) => file.path !== challenge.custom_test_path)}
    definitions={definitions} onTestSource={onTestSource} onBack={() => setSelected(undefined)} />
  if (!query.data) return <Feedback kind={query.isError ? 'error' : 'loading'} title={query.isError ? 'Could not load attempt history' : 'Loading attempts'}
    retry={query.isError ? () => void query.refetch() : undefined} />
  const data = query.data
  if (!data.count) return <Feedback title="No attempts yet" detail="Submissions will appear here after you run tests." />
  return (
    <div className="attempt-list">
      <table aria-label="Attempt history"><thead><tr>
        <th>Attempt</th><th>Submitted</th><th>Revision</th><th>Status</th><th>Tests passed</th><th>Duration</th>
      </tr></thead><tbody>
        {data.results.map((row) => <tr key={row.id}>
          <td><button className="frame-link" onClick={() => setSelected(row)}>Attempt {row.attempt}</button>{row.suite === 'custom' && <span> · My tests</span>}</td>
          <td><span className="attempt-label">Submitted </span><time dateTime={row.created_at}>{new Date(row.created_at).toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' })}</time></td>
          <td><span className="attempt-label">Revision </span>{row.revision}</td>
          <td className={`run-state--${row.status}`}>{runLabels[row.status]}</td>
          <td><span className="attempt-label">Tests passed </span>{row.passed == null || row.total == null ? '—' : `${row.passed} / ${row.total}`}</td>
          <td><span className="attempt-label">Duration </span>{row.duration_ms == null ? '—' : `${(row.duration_ms / 1000).toFixed(2)} s`}</td>
        </tr>)}
      </tbody></table>
      <div className="history-toolbar"><span>Page {page} · {data.count} {data.count === 1 ? 'attempt' : 'attempts'}</span>
        {data.previous && <button className="button" onClick={() => setPage(data.previous!)}>Previous</button>}
        {data.next && <button className="button" onClick={() => setPage(data.next!)}>Next</button>}
      </div>
    </div>
  )
}
