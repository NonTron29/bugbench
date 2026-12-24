import { Link, useParams } from 'react-router-dom'
import { ApiError } from '../api/client'
import { AppHeader } from '../components/layout/AppShell'
import { Feedback } from '../components/ui/Feedback'
import { WorkspaceLayout } from '../components/workspace/WorkspaceLayout'
import { useChallenge } from '../hooks/queries'

export function Workspace() {
  const { slug = '' } = useParams()
  const query = useChallenge(slug)
  const notFound = query.error instanceof ApiError && query.error.status === 404
  // Initialize a fresh draft from Django on route entry, even if Query has an older cached response.
  const challenge = query.isFetchedAfterMount ? query.data : undefined

  return (
    <div className="workspace-page">
      <AppHeader workspace={slug} />
      {challenge ? <WorkspaceLayout key={`${slug}:${challenge.version}`} challenge={challenge} /> :
        <main id="main" className="workspace-feedback">
          {query.isPending || !query.isFetchedAfterMount ? <Feedback kind="loading" title="Loading workspace" /> :
            notFound ? <Feedback title="Challenge not found" detail="This challenge is unavailable."><Link className="button" to="/">Back to challenges</Link></Feedback> :
              <Feedback kind="error" title="Could not load the workspace" detail="Check that the Django API is running." retry={() => void query.refetch()} />}
        </main>
      }
    </div>
  )
}
