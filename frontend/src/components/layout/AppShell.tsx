import { Bug, ChevronRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useCatalog } from '../../hooks/queries'

export function AppHeader({ workspace }: { workspace?: string }) {
  const { data } = useCatalog()
  return (
    <header className="app-header">
      <nav aria-label="Main navigation" className="app-nav">
        <Link to="/" className="brand" aria-label="Bugbench home">
          <span className="brand-mark"><Bug size={19} strokeWidth={2.15} /></span>
          <span>Bugbench</span>
        </Link>
        <span className="nav-divider" aria-hidden="true" />
        <Link to="/" className="nav-link" aria-current={!workspace ? 'page' : undefined}>Challenges</Link>
        {workspace && (
          <span className="nav-crumb" aria-current="page" title={workspace}>
            <ChevronRight size={13} aria-hidden="true" /><span>{workspace}</span>
          </span>
        )}
      </nav>
      {data && (
        <div className="header-progress">
          <progress value={data.solved} max={Math.max(1, data.total)} aria-label="Challenge progress" />
          <span><strong>{data.solved}</strong> of {data.total} solved</span>
        </div>
      )}
    </header>
  )
}
