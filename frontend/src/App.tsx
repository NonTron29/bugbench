import { lazy, Suspense } from 'react'
import { Link, Route, Routes } from 'react-router-dom'
import { AppHeader } from './components/layout/AppShell'
import { Feedback } from './components/ui/Feedback'
import { ChallengeLibrary } from './pages/ChallengeLibrary'
const Workspace = lazy(() => import('./pages/Workspace').then(({ Workspace }) => ({ default: Workspace })))

export function App() {
  return (
    <>
      <a className="skip-link" href="#main">Skip to content</a>
      <Routes>
        <Route path="/" element={<ChallengeLibrary />} />
        <Route path="/challenges/:slug" element={<Suspense fallback={<Feedback kind="loading" title="Loading workspace" />}><Workspace /></Suspense>} />
        <Route path="*" element={<><AppHeader /><main id="main" className="library"><Feedback title="Page not found"><Link className="button" to="/">Back to challenges</Link></Feedback></main></>} />
      </Routes>
    </>
  )
}
