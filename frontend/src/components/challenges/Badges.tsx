import { Circle, CircleCheck, CircleDot } from 'lucide-react'
import type { ChallengeStatus } from '../../types/api'

export const challengeStatus = {
  not_started: { label: 'Not started', Icon: Circle },
  in_progress: { label: 'In progress', Icon: CircleDot },
  solved: { label: 'Solved', Icon: CircleCheck },
} satisfies Record<ChallengeStatus, { label: string; Icon: typeof Circle }>

export function StatusBadge({ status }: { status: ChallengeStatus }) {
  const { label, Icon } = challengeStatus[status]
  return <span className={`challenge-status challenge-status--${status}`}><Icon size={15} />{label}</span>
}

export function DifficultyBadge({ difficulty }: { difficulty: string }) {
  const tone = ({ easy: 'easy', medium: 'medium', hard: 'hard' } as Record<string, string>)[difficulty.toLowerCase()]
  return <span className={`difficulty difficulty--${tone ?? 'default'}`}><span />{difficulty}</span>
}
