import { ArrowUpRight, Clock3 } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { ChallengeSummary } from '../../types/api'
import { DifficultyBadge, StatusBadge } from './Badges'

export function ChallengeTable({ entries }: { entries: ChallengeSummary[] }) {
  return (
    <div className="table-wrap">
      <table className="catalog-table" aria-label="Challenges">
        <thead><tr><th scope="col">Status</th><th scope="col">Challenge</th><th scope="col">Difficulty</th><th scope="col">Est. time</th><th scope="col">Practice</th><th scope="col" className="table-action">Action</th></tr></thead>
        <tbody>
          {entries.map((entry) => (
            <tr key={entry.slug}>
              <td><StatusBadge status={entry.status} /></td>
              <td>
                <Link to={`/challenges/${entry.slug}`} className="challenge-title">{entry.title}</Link>
                <div className="challenge-concepts">
                  {entry.skill}
                  {entry.framework && <span className="metadata-tag">{entry.framework}</span>}
                  {entry.tags?.filter((tag) => tag !== entry.skill).map((tag) => <span className="metadata-tag" key={tag}>{tag}</span>)}
                </div>
              </td>
              <td><DifficultyBadge difficulty={entry.difficulty} /></td>
              <td><span className="estimate"><Clock3 size={14} />{entry.estimated_minutes} min</span></td>
              <td className="practice-cell"><span>{entry.attempt_count} {entry.attempt_count === 1 ? 'attempt' : 'attempts'}</span>
                <span>{entry.best_passed != null ? `Best ${entry.best_passed} / ${entry.expected_test_count}` : 'No test result'}</span></td>
              <td className="table-action"><Link className="button button--primary" to={`/challenges/${entry.slug}`}>{entry.action}<ArrowUpRight size={15} /></Link></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
