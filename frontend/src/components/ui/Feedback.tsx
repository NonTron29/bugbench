import { AlertCircle, Inbox, LoaderCircle, RotateCw } from 'lucide-react'
import type { ReactNode } from 'react'

interface FeedbackProps {
  title: string
  detail?: string
  kind?: 'empty' | 'error' | 'loading'
  retry?: () => void
  children?: ReactNode
}

export function Feedback({ title, detail, kind = 'empty', retry, children }: FeedbackProps) {
  const Icon = kind === 'error' ? AlertCircle : kind === 'loading' ? LoaderCircle : Inbox
  return (
    <div className={`feedback feedback--${kind}`} role={kind === 'error' ? 'alert' : 'status'}>
      <Icon size={20} aria-hidden="true" />
      <strong>{title}</strong>
      {detail && <p>{detail}</p>}
      {retry && <button className="button" onClick={retry}><RotateCw size={14} /> Retry</button>}
      {children}
    </div>
  )
}
