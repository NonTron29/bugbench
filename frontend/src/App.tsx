import { Link, Route, Routes } from 'react-router-dom'
import { AppHeader } from './components/layout/AppShell'
import { Feedback } from './components/ui/Feedback'
import { ChallengeLibrary } from './pages/ChallengeLibrary'
import { Workspace } from './pages/Workspace'

export function App() {
  return (
    <>
      <a className="skip-link" href="#main">Skip to content</a>
      <Routes>
        <Route path="/" element={<ChallengeLibrary />} />
        <Route path="/challenges/:slug" element={<Workspace />} />
        <Route path="*" element={<><AppHeader /><main id="main" className="library"><Feedback title="Page not found"><Link className="button" to="/">Back to challenges</Link></Feedback></main></>} />
      </Routes>
    </>
  )
}
