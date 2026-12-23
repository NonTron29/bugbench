import { useEffect, useEffectEvent, useRef, useState } from 'react'
import {
  CheckCircle2, ChevronDown, FileCode2, FolderTree, ListChecks, LoaderCircle, MessageSquareText, PanelBottom, Play, RotateCcw,
  PanelBottomClose, PanelLeft, PanelLeftClose,
} from 'lucide-react'
import { Panel, PanelGroup, PanelResizeHandle } from 'react-resizable-panels'
import type { ImperativePanelHandle } from 'react-resizable-panels'
import type { Challenge } from '../../types/api'
import { useFileTabs } from '../../hooks/useFileTabs'
import { useQueryClient } from '@tanstack/react-query'
import { useDraft } from '../../hooks/useDraft'
import { useExecution } from '../../hooks/useExecution'
import type { EditorCache, Jump } from './SourceEditor'
import { ConflictDialog, ResetDialog } from './DraftDialogs'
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
  const { draft, state } = useDraft(challenge)
  const execution = useExecution(challenge, draft)
  const client = useQueryClient()
  const cache = useRef<EditorCache>({ files: new Map(), generation: 0 })
  const [jump, setJump] = useState<Jump | null>(null)
  const [resetOpen, setResetOpen] = useState(false)
  const [conflictOpen, setConflictOpen] = useState(false)
  const [navigationNote, setNavigationNote] = useState('')
  const shortcut = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl+'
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

  function showResults() {
    if (narrow) setMobileTab('results')
    else {
      resultsPanel.current?.expand()
      if ((resultsPanel.current?.getSize() ?? 0) < 34) resultsPanel.current?.resize(34)
    }
  }

  const onShortcut = useEffectEvent((event: KeyboardEvent) => {
    if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return
    if (event.key.toLowerCase() === 's') {
      event.preventDefault()
      if (!resetOpen && !conflictOpen) void draft.flush()
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      if (!event.repeat && !resetOpen && !conflictOpen) void execution.start(showResults)
    }
  })
  useEffect(() => {
    const handle = (event: KeyboardEvent) => onShortcut(event)
    window.addEventListener('keydown', handle, true)
    return () => window.removeEventListener('keydown', handle, true)
  }, [])

  async function reset() {
    setResetOpen(false)
    if (await draft.reset()) {
      setJump(null)
      setNavigationNote('')
      void client.invalidateQueries({ queryKey: ['challenge', challenge.slug] })
      void client.invalidateQueries({ queryKey: ['catalog'] })
    }
  }

  const issue = <Issue challenge={challenge} />
  const explorer = <Explorer slug={challenge.slug} files={challenge.files} active={files.active} onOpen={(path) => {
    files.select(path)
    if (narrow) {
      focusMobileCode.current = true
      setMobileTab('code')
    }
  }} />
  const code = <CodePane tabs={files} draft={draft} state={state} cache={cache.current} jump={jump} />
  const currentRun = execution.query.data
  const results = <Results key={execution.runId} execution={execution} revision={state.revision}
    unsaved={Object.keys(state.dirty).length > 0} files={challenge.files} onJump={(frame) => {
      const file = challenge.files.find((candidate) => candidate.path === frame.file)
      if (!file) return
      const text = draft.snapshot().local[frame.file] ?? file.text
      const lastLine = text.split('\n').length
      setNavigationNote(frame.line > lastLine ? `Line ${frame.line} is outside the current file. Opened line ${lastLine}.` : '')
      files.select(frame.file)
      setJump({ path: frame.file, line: frame.line })
      if (narrow) setMobileTab('code')
    }} />

  return (
    <main id="main" className="workspace">
      <span className="sr-only" role="status">
        {currentRun && (execution.active
          ? currentRun.status === 'queued' ? 'Test run queued.' : 'Tests are running.'
          : `Test run ${currentRun.status === 'timed_out' ? 'timed out' : currentRun.status === 'error' ? 'ended with an execution error' : currentRun.status}.`)}
      </span>
      <header className="workspace-toolbar">
        <div className="workspace-title"><h1>{challenge.title}</h1><DifficultyBadge difficulty={challenge.difficulty} />{challenge.framework && <span className="metadata-tag">{challenge.framework}</span>}{challenge.first_passed_at && <span className="solved-label"><CheckCircle2 size={13} />Solved</span>}</div>
        <div className="draft-meta">
          <span className={`save-status ${state.status === 'Save failed' || state.status === 'Revision conflict' ? 'save-status--alert' : ''}`} role="status">{state.resetting ? 'Resetting…' : state.status}</span>
          <span className="revision-label">Rev {state.revision}</span>
        </div>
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
        <div className="run-controls">
          <button className="button" disabled={state.resetting || execution.submitting} onClick={() => setResetOpen(true)}><RotateCcw size={14} />Reset</button>
          <button className="button button--primary" disabled={execution.submitting || execution.active || state.resetting || state.status === 'Revision conflict'}
            onClick={() => void execution.start(showResults)} title={`Run Tests (${shortcut}Enter)`} aria-keyshortcuts="Control+Enter Meta+Enter">
            {execution.active || execution.submitting ? <LoaderCircle className="run-spinner" size={15} /> : <Play size={14} />}
            {execution.submitting ? 'Preparing…' : execution.active ? 'Running…' : 'Run Tests'}
            {!execution.submitting && !execution.active && <kbd>{shortcut}↵</kbd>}
          </button>
        </div>
      </header>
      {(state.error || state.status === 'Revision conflict' || execution.error || navigationNote) && (
        <div className="workspace-notice" role="status">
          <span>{state.error ?? (state.status === 'Revision conflict' ? 'A newer saved draft is available. Your text is still in this tab.' : execution.error ?? navigationNote)}</span>
          {state.status === 'Revision conflict' && <button className="button" onClick={() => setConflictOpen(true)}>Compare drafts</button>}
          {state.status === 'Save failed' && Object.keys(state.dirty).length > 0 && <button className="button" onClick={() => void draft.flush()}>Retry save</button>}
        </div>
      )}
      {resetOpen && <ResetDialog onClose={() => setResetOpen(false)} onConfirm={() => void reset()} />}
      {conflictOpen && <ConflictDialog slug={challenge.slug} draft={draft} state={state} onClose={() => setConflictOpen(false)} />}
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
              <Panel id="code" order={1} defaultSize={78} minSize={30}>{code}</Panel>
              <PanelResizeHandle id="results-resize" aria-label="Resize results" className="resize-handle resize-handle--horizontal" />
              <Panel id="results" order={2} ref={resultsPanel} collapsible defaultSize={22} minSize={15} maxSize={64}
                onCollapse={() => setResultsCollapsed(true)} onExpand={() => setResultsCollapsed(false)}>
                <div className="results-pane" inert={resultsCollapsed}>
                  <header className="results-heading">
                    <h2 className="sr-only">Test results</h2>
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
