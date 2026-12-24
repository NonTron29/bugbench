import { CircleDot } from 'lucide-react'
import type { Challenge } from '../../types/api'

function InlineCode({ text }: { text: string }) {
  return text.split(/(\/api\/[\w/-]+|\b[\w/]+\.py\b)/g).map((part, index) =>
    index % 2 ? <code key={index}>{part}</code> : part)
}

export function Issue({ challenge }: { challenge: Challenge }) {
  return (
    <article className="issue">
      <span className="issue-label"><CircleDot size={14} aria-hidden="true" /> Bug report</span>
      <h2>{challenge.title}</h2>
      <p>{challenge.report}</p>
      {challenge.actual_behavior && <section><h3>Actual behavior</h3><p>{challenge.actual_behavior}</p></section>}
      <section>
        <h3>Expected behavior</h3>
        <p><InlineCode text={challenge.expected_behavior} /></p>
      </section>
      <section>
        <h3>Steps to reproduce</h3>
        <ol>{challenge.reproduction_steps.map((step, index) => <li key={index}><InlineCode text={step} /></li>)}</ol>
      </section>
      {challenge.acceptance_criteria?.length ? <section><h3>Acceptance criteria</h3><ul>{challenge.acceptance_criteria.map((text) => <li key={text}>{text}</li>)}</ul></section> : null}
      {challenge.learning_objectives?.length ? <section><h3>Learning objectives</h3><ul>{challenge.learning_objectives.map((text) => <li key={text}>{text}</li>)}</ul></section> : null}
      {challenge.skill && <section><h3>Concept</h3><p className="concept-label">{challenge.skill}</p></section>}
    </article>
  )
}
