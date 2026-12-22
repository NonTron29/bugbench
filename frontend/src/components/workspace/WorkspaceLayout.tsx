import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowLeft, ChevronDown, FileCode2, FolderTree, ListChecks, MessageSquareText, PanelBottom,
  PanelBottomClose, PanelLeft, PanelLeftClose,
} from 'lucide-react'
import { Panel, PanelGroup, PanelResizeHandle } from 'react-resizable-panels'
import type { ImperativePanelHandle } from 'react-resizable-panels'
import type { Challenge } from '../../types/api'
import { useFileTabs } from '../../hooks/useFileTabs'
import { useNarrowLayout } from '../../hooks/useNarrowLayout'
import { DifficultyBadge } from '../challenges/Badges'
import { Tabs } from '../ui/Tabs'
import { CodePane } from './CodePane'
import { Explorer } from './Explorer'
import { Issue } from './Issue'
import { Results } from './Results'

const issueTab = { id: 'issue', label: <><MessageSquareText size={15} />Issue</> } as const
const filesTab = { id: 'files', label: <><FolderTree size={15} />Files</> } as const
const leftTabs = [issueTab, filesTab] as const
const mobileTabs = [
  issueTab, filesTab,
  { id: 'code', label: <><FileCode2 size={15} />Code</> },
  { id: 'results', label: <><ListChecks size={15} />Results</> },
] as const

type LeftTab = (typeof leftTabs)[number]['id']
type MobileTab = (typeof mobileTabs)[number]['id']

export function WorkspaceLayout({ challenge }: { challenge: Challenge }) {
  const files = useFileTabs(challenge.files)
  const narrow = useNarrowLayout()
  const [leftTab, setLeftTab] = useState<LeftTab>('issue')
  const [mobileTab, setMobileTab] = useState<MobileTab>('issue')
  const sidebar = useRef<ImperativePanelHandle>(null)
  const resultsPanel = useRef<ImperativePanelHandle>(null)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [resultsCollapsed, setResultsCollapsed] = useState(false)
  const focusMobileCode = useRef(false)

  useEffect(() => {
    if (mobileTab === 'code' && focusMobileCode.current) {
      focusMobileCode.current = false
      document.getElementById('mobile-code-tab')?.focus()
    }
  }, [mobileTab])

  function toggle(panel: ImperativePanelHandle | null) {
    if (panel?.isCollapsed()) panel.expand()
    else panel?.collapse()
  }

  const issue = <Issue challenge={challenge} />
  const explorer = <Explorer slug={challenge.slug} files={challenge.files} active={files.active} onOpen={(path) => {
    files.select(path)
    if (narrow) {
      focusMobileCode.current = true
      setMobileTab('code')
    }
  }} />
  const code = <CodePane tabs={files} />
  const results = <Results runId={challenge.latest_run_id} revision={challenge.revision} />

  return (
    <main id="main" className="workspace">
      <header className="workspace-toolbar">
        <Link to="/" className="button button--quiet back-link" aria-label="Back to challenges"><ArrowLeft size={17} /><span>Challenges</span></Link>
        <span className="toolbar-divider" />
        <div className="workspace-title"><h1>{challenge.title}</h1><DifficultyBadge difficulty={challenge.difficulty} />{challenge.framework && <span className="metadata-tag">{challenge.framework}</span>}</div>
        {!narrow && (
          <div className="toolbar-controls">
            <button className="icon-button" aria-label={sidebarCollapsed ? 'Show sidebar' : 'Hide sidebar'} aria-expanded={!sidebarCollapsed} onClick={() => toggle(sidebar.current)} title={sidebarCollapsed ? 'Show sidebar' : 'Hide sidebar'}>
              {sidebarCollapsed ? <PanelLeft size={17} /> : <PanelLeftClose size={17} />}
            </button>
            <button className="icon-button" aria-label={resultsCollapsed ? 'Show results' : 'Hide results'} aria-expanded={!resultsCollapsed} onClick={() => toggle(resultsPanel.current)} title={resultsCollapsed ? 'Show results' : 'Hide results'}>
              {resultsCollapsed ? <PanelBottom size={17} /> : <PanelBottomClose size={17} />}
            </button>
          </div>
        )}
      </header>
      {narrow ? (
        <div className="mobile-workspace">
          <Tabs group="mobile" label="Workspace sections" tabs={mobileTabs} active={mobileTab} onSelect={setMobileTab} />
          {([['issue', issue], ['files', explorer], ['code', code], ['results', results]] as const).map(([id, content]) => (
            <div key={id} className="mobile-slot" role="tabpanel" id={`mobile-${id}`} aria-labelledby={`mobile-${id}-tab`} hidden={mobileTab !== id}>
              {content}
            </div>
          ))}
        </div>
      ) : (
        <PanelGroup autoSaveId="bugbench.workspace.columns.v1" direction="horizontal" className="workspace-panels">
          <Panel id="sidebar" order={1} ref={sidebar} collapsible defaultSize={27} minSize={21} maxSize={48}
            onCollapse={() => setSidebarCollapsed(true)} onExpand={() => setSidebarCollapsed(false)} className="work-sidebar">
            <div className="sidebar-shell" inert={sidebarCollapsed}>
              <Tabs group="sidebar" label="Sidebar sections" tabs={leftTabs} active={leftTab} onSelect={setLeftTab} />
              <div className="sidebar-content" role="tabpanel" id="sidebar-issue" aria-labelledby="sidebar-issue-tab" hidden={leftTab !== 'issue'}>{issue}</div>
              <div className="sidebar-content" role="tabpanel" id="sidebar-files" aria-labelledby="sidebar-files-tab" hidden={leftTab !== 'files'}>{explorer}</div>
            </div>
          </Panel>
          <PanelResizeHandle id="sidebar-resize" aria-label="Resize sidebar" className="resize-handle resize-handle--vertical" />
          <Panel id="workspace-main" order={2} minSize={50} defaultSize={73}>
            <PanelGroup autoSaveId="bugbench.workspace.rows.v1" direction="vertical">
              <Panel id="code" order={1} defaultSize={68} minSize={30}>{code}</Panel>
              <PanelResizeHandle id="results-resize" aria-label="Resize results" className="resize-handle resize-handle--horizontal" />
              <Panel id="results" order={2} ref={resultsPanel} collapsible defaultSize={32} minSize={18} maxSize={64}
                onCollapse={() => setResultsCollapsed(true)} onExpand={() => setResultsCollapsed(false)}>
                <div className="results-pane" inert={resultsCollapsed}>
                  <header className="results-heading">
                    <h2><ListChecks size={16} aria-hidden="true" />Test results</h2>
                    <button className="icon-button" onClick={() => resultsPanel.current?.collapse()} aria-label="Collapse results" title="Collapse results"><ChevronDown size={16} /></button>
                  </header>
                  <div className="results-scroll">{results}</div>
                </div>
              </Panel>
            </PanelGroup>
          </Panel>
        </PanelGroup>
      )}
    </main>
  )
}
