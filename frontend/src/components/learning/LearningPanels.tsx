import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BookOpen, Lightbulb, LockKeyhole } from 'lucide-react'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import Markdown from 'react-markdown'
import { api } from '../../api/client'
import type { Challenge, ReviewFile, SolutionReview } from '../../types/api'
import { Feedback } from '../ui/Feedback'
import { Modal } from '../ui/Modal'
import { Comparison } from './Comparison'
import type { ComparisonPair } from './Comparison'

export function HintsPanel({ challenge, visible }: { challenge: Challenge; visible: boolean }) {
  const client = useQueryClient()
  const key = ['hints', challenge.slug, challenge.version]
  const query = useQuery({
    queryKey: key, queryFn: ({ signal }) => api.hints(challenge.slug, signal), enabled: visible,
  })
  const lock = useRef(false)
  const reveal = useMutation({
    mutationFn: (level: number) => api.revealHint(challenge.slug, level),
    onSuccess: (data) => {
      client.setQueryData(key, data)
      void client.invalidateQueries({ queryKey: ['challenge', challenge.slug] })
      void client.invalidateQueries({ queryKey: ['catalog'] })
    },
    onSettled: () => { lock.current = false },
  })
  if (!query.data) {
    return query.isError
      ? <Feedback kind="error" title="Could not load hints" retry={() => void query.refetch()} />
      : <Feedback kind="loading" title="Loading hints" />
  }
  const { total, hints } = query.data
  return (
    <section className="learning-panel">
      <h2><Lightbulb size={17} /> Hints</h2>
      <p role="status">{hints.length} of {total} hints revealed</p>
      {hints.map((hint) => <section className="hint-card" key={hint.level}>
        <h3>Hint {hint.level} · {hint.title}</h3><p>{hint.text}</p>
      </section>)}
      {reveal.isError && <p role="alert">Could not reveal the hint. Try again.</p>}
      {hints.length < total && <button className="button button--primary" disabled={reveal.isPending} onClick={(event) => {
        if (lock.current || event.detail > 1) return
        lock.current = true
        reveal.mutate(hints.length + 1)
      }}>{reveal.isPending ? 'Revealing…' : `Reveal hint ${hints.length + 1}`}</button>}
    </section>
  )
}

function Reflection({ challenge, question }: { challenge: Challenge; question: string }) {
  const [open, setOpen] = useState(false)
  const answer = useQuery({
    queryKey: ['reflection', challenge.slug, challenge.version],
    queryFn: ({ signal }) => api.reflection(challenge.slug, signal), enabled: open,
  })
  return <section className="reflection">
    <h3>Reflection</h3><p>{question}</p>
    {!open && <button className="button" onClick={() => setOpen(true)}>Show Explanation</button>}
    {open && (answer.isError
      ? <Feedback kind="error" title="Could not load explanation" retry={() => void answer.refetch()} />
      : answer.data ? <p>{answer.data.answer}</p> : <p role="status">Loading explanation…</p>)}
  </section>
}

function StarterComparison({ challenge, draftFiles, solution, onClose }: {
  challenge: Challenge; draftFiles: ReviewFile[]; solution?: SolutionReview; onClose: () => void
}) {
  const starter = useQuery({
    queryKey: ['starter', challenge.slug, challenge.version],
    queryFn: ({ signal }) => api.starter(challenge.slug, signal), staleTime: Infinity,
  })
  if (!starter.data) return <Modal titleId="comparison-loading-title" onClose={onClose}>
    <h2 id="comparison-loading-title">Compare code</h2>
    <Feedback kind={starter.isError ? 'error' : 'loading'} title={starter.isError ? 'Could not load starter files' : 'Loading starter files'}
      retry={starter.isError ? () => void starter.refetch() : undefined} />
    <div className="dialog-actions"><button className="button" onClick={onClose}>Close</button></div>
  </Modal>
  const original = { label: 'Original starter', files: starter.data.files }
  const current = { label: 'Current draft', files: draftFiles }
  const pairs: ComparisonPair[] = [{ id: 'draft', before: original, after: current }]
  if (solution) {
    const reference = { label: 'Reference solution', files: solution.files }
    pairs.push({ id: 'reference', before: original, after: reference }, { id: 'draft-reference', before: current, after: reference })
  }
  return <Comparison pairs={pairs} onClose={onClose} />
}

export function SolutionPanel({ challenge, draftFiles, reviewRequest }: { challenge: Challenge; draftFiles: ReviewFile[]; reviewRequest: number }) {
  const client = useQueryClient()
  const key = ['solution', challenge.slug, challenge.version]
  const [confirm, setConfirm] = useState(false)
  const [compare, setCompare] = useState(false)
  const lock = useRef(false)
  const query = useQuery({ queryKey: key, queryFn: () => api.solution(challenge.slug, false), enabled: false })
  const reveal = useMutation({
    mutationFn: (confirmed: boolean) => api.solution(challenge.slug, confirmed),
    onSuccess: (data) => {
      client.setQueryData(key, data)
      void client.invalidateQueries({ queryKey: ['challenge', challenge.slug] })
      void client.invalidateQueries({ queryKey: ['catalog'] })
    },
    onSettled: () => { lock.current = false },
  })
  function open(confirmed: boolean) {
    if (lock.current) return
    lock.current = true
    setConfirm(false)
    reveal.mutate(confirmed)
  }
  const available = Boolean(challenge.solution_available || challenge.solution_seen || challenge.first_passed_at)
  const openReview = useEffectEvent(() => {
    if (available && !query.data) open(false)
  })
  useEffect(() => { if (reviewRequest) openReview() }, [reviewRequest])
  return (
    <section className="learning-panel">
      <h2><BookOpen size={17} /> Solution</h2>
      {!query.data && <>
        <p>{available ? 'Review the explanation and the tested reference implementation.' : 'The solution is locked until you pass or choose to reveal it.'}</p>
        <button className="button button--primary" disabled={reveal.isPending}
          onClick={() => available ? open(false) : setConfirm(true)}>
          {!available && <LockKeyhole size={14} />}
          {reveal.isPending ? 'Opening…' : available ? 'Open Solution' : 'Reveal Solution'}
        </button>
      </>}
      {reveal.isError && <p role="alert">Could not open the solution. Try again.</p>}
      <button className="button compare-button" onClick={() => setCompare(true)}>{query.data ? 'Compare code' : 'Compare starter and draft'}</button>
      {query.data && <>
        <div className="solution-markdown">
          <Markdown skipHtml components={{ a: ({ node: _node, ...props }) => <a {...props} target="_blank" rel="noreferrer" /> }}>
            {query.data.markdown}
          </Markdown>
        </div>
        <Reflection challenge={challenge} question={query.data.question} />
      </>}
      {confirm && <Modal titleId="reveal-solution-title" onClose={() => setConfirm(false)}>
        <h2 id="reveal-solution-title">Reveal the solution?</h2>
        <p>This shows the explanation and reference implementation. Your draft, attempts, and completion status stay as they are.</p>
        <div className="dialog-actions">
          <button className="button" autoFocus onClick={() => setConfirm(false)}>Cancel</button>
          <button className="button button--primary" onClick={() => open(true)}>Reveal Solution</button>
        </div>
      </Modal>}
      {compare && <StarterComparison challenge={challenge} draftFiles={draftFiles} solution={query.data} onClose={() => setCompare(false)} />}
    </section>
  )
}
