import { useEffect, useEffectEvent, useRef, useState } from 'react'
import {
  CheckCircle2, ChevronDown, FileCode2, FolderTree, FlaskConical, ListChecks, LoaderCircle, MessageSquareText, Lightbulb, BookOpen, PanelBottom, Play, RotateCcw,
  PanelBottomClose, PanelLeft, PanelLeftClose,
} from 'lucide-react'
import { Panel, PanelGroup, PanelResizeHandle } from 'react-resizable-panels'
import type { ImperativePanelHandle } from 'react-resizable-panels'
import type { Challenge, ProjectFrame } from '../../types/api'
import { useFileTabs } from '../../hooks/useFileTabs'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useDraft } from '../../hooks/useDraft'
import { useExecution } from '../../hooks/useExecution'
import { useRun } from '../../hooks/queries'
import type { EditorCache, Jump } from './SourceEditor'
import { ConflictDialog, ResetDialog } from './DraftDialogs'
import { useNarrowLayout } from '../../hooks/useNarrowLayout'
import { DifficultyBadge } from '../challenges/Badges'
import { Tabs } from '../ui/Tabs'
import { CodePane } from './CodePane'
import { Explorer } from './Explorer'
import { Issue } from './Issue'
import { Results, type ResultTab } from './Results'
import { TestsPanel, type TestFocus } from '../testing/TestsPanel'
import { api } from '../../api/client'
import { HintsPanel, SolutionPanel } from '../learning/LearningPanels'

const issueTab = { id: 'issue', label: <><MessageSquareText size={15} />Issue</> } as const
const filesTab = { id: 'files', label: <><FolderTree size={15} />Files</> } as const
const testsTab = { id: 'tests', label: <><FlaskConical size={15} />Tests</> } as const
const hintTab = { id: 'hints', label: <><Lightbulb size={15} />Hints</> } as const
const solutionTab = { id: 'solution', label: <><BookOpen size={15} />Solution</> } as const
const leftTabs = [issueTab, filesTab, testsTab, hintTab, solutionTab] as const
const mobileTabs = [
  issueTab, filesTab, testsTab,
  { id: 'code', label: <><FileCode2 size={15} />Code</> },
  { id: 'results', label: <><ListChecks size={15} />Results</> },
  hintTab, solutionTab,
] as const

type LeftTab = (typeof leftTabs)[number]['id']
type MobileTab = (typeof mobileTabs)[number]['id']

export function WorkspaceLayout({ challenge }: { challenge: Challenge }) {
  const files = useFileTabs(challenge.files)
  const { draft, state } = useDraft(challenge)
  const execution = useExecution(challenge, draft)
  const client = useQueryClient()
  const testsQuery = useQuery({
    queryKey: ['test-definitions', challenge.slug, challenge.version],
    queryFn: ({ signal }) => api.tests(challenge.slug, challenge.version, signal),
    staleTime: Infinity,
  })
  const cache = useRef<EditorCache>({ files: new Map(), generation: 0 })
  const [jump, setJump] = useState<Jump | null>(null)
  const [resetOpen, setResetOpen] = useState(false)
  const [conflictOpen, setConflictOpen] = useState(false)
  const [reviewRequest, setReviewRequest] = useState(0)
  const [navigationNote, setNavigationNote] = useState('')
  const shortcut = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl+'
  const narrow = useNarrowLayout()
  const [leftTab, setLeftTab] = useState<LeftTab>('issue')
  const [mobileTab, setMobileTab] = useState<MobileTab>('issue')
  const [resultTab, setResultTab] = useState<ResultTab>('tests')
  const [resultFocus, setResultFocus] = useState<TestFocus | null>(null)
  const [testFocus, setTestFocus] = useState<TestFocus | null>(null)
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
    setResultTab('tests')
    setResultFocus(null)
    if (narrow) setMobileTab('results')
    else {
      resultsPanel.current?.expand()
      if ((resultsPanel.current?.getSize() ?? 0) < 34) resultsPanel.current?.resize(34)
    }
  }

  const onShortcut = useEffectEvent((event: KeyboardEvent) => {
    if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return
    const modalOpen = Boolean(document.querySelector('dialog[open]'))
    if (event.key.toLowerCase() === 's') {
      event.preventDefault()
      if (!modalOpen) void draft.flush()
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      if (!event.repeat && !modalOpen) void execution.start(showResults)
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
  function openFile(path: string) {
    files.select(path)
    if (narrow) {
      focusMobileCode.current = true
      setMobileTab('code')
    }
  }
  const explorer = <Explorer slug={challenge.slug} files={challenge.files} active={files.active} onOpen={openFile} />
  const code = <CodePane tabs={files} draft={draft} state={state} cache={cache.current} jump={jump} />
  const draftFiles = challenge.files.filter((file) => file.editable)
    .map((file) => ({ path: file.path, text: state.local[file.path] ?? file.text }))
  const hints = <HintsPanel challenge={challenge} visible={narrow ? mobileTab === 'hints' : leftTab === 'hints' && !sidebarCollapsed} />
  const customPath = challenge.custom_test_path
  const solution = <SolutionPanel challenge={challenge} draftFiles={draftFiles.filter((file) => file.path !== customPath)} reviewRequest={reviewRequest} />
  const currentRun = execution.query.data
  const definitions = testsQuery.data?.tests
  const showingPersonal = currentRun?.suite === 'custom'
  const officialQuery = useRun(showingPersonal ? challenge.latest_attempt?.id ?? null : null)
  const officialRun = showingPersonal ? officialQuery.data : currentRun
  const earlier = officialRun != null && (officialRun.revision !== state.revision || Object.keys(state.dirty).length > 0)
  const runDisabled = execution.submitting || execution.active || state.resetting || state.status === 'Revision conflict'
  function jumpTo(frame: ProjectFrame & { endLine?: number }) {
    const file = challenge.files.find((candidate) => candidate.path === frame.file)
    if (!file || !Number.isInteger(frame.line) || frame.line < 1) return
    const text = draft.snapshot().local[frame.file] ?? file.text
    const lastLine = text.split('\n').length
    setNavigationNote(frame.line > lastLine ? `Line ${frame.line} is outside the current file. Opened line ${lastLine}.` : '')
    files.select(frame.file)
    setJump({ path: frame.file, line: frame.line, endLine: frame.endLine })
    if (narrow) setMobileTab('code')
  }
  const tests = <>
    {customPath && <section className="personal-tests" aria-label="My tests">
      <h2>My tests</h2>
      <p>Write Django tests in <code>{customPath}</code>. Challenge tests are locked and determine completion.</p>
      <div className="test-source-links">
        <button className="button" onClick={() => openFile(customPath)}>Edit my tests</button>
        <button className="button" disabled={runDisabled} onClick={() => void execution.start(showResults, 'custom')}>
          <Play size={14} aria-hidden="true" />Run my tests
        </button>
      </div>
    </section>}
    <TestsPanel definitions={definitions} error={testsQuery.isError} retry={() => void testsQuery.refetch()}
    run={officialRun?.challenge_version === challenge.version ? officialRun : undefined}
    earlier={earlier} focus={testFocus} onJump={jumpTo} onResult={showingPersonal ? undefined : (id) => {
      showResults()
      setResultFocus({ id })
    }} />
  </>
  const results = <Results key={execution.runId} definitions={definitions} tab={resultTab} setTab={setResultTab}
    focus={resultFocus} onInspect={(id) => {
      if (narrow) setMobileTab('tests')
      else {
        sidebar.current?.expand()
        setLeftTab('tests')
      }
      setTestFocus({ id })
    }} execution={execution} revision={state.revision}
    unsaved={Object.keys(state.dirty).length > 0} files={challenge.files} challenge={challenge} draftFiles={draftFiles} onReview={() => {
      setReviewRequest((value) => value + 1)
      if (narrow) setMobileTab('solution')
      else {
        sidebar.current?.expand()
        setLeftTab('solution')
      }
    }} onJump={jumpTo} />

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
          <button className="button button--primary" disabled={runDisabled}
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
      {resetOpen && <ResetDialog personalTests={Boolean(customPath)} onClose={() => setResetOpen(false)} onConfirm={() => void reset()} />}
      {conflictOpen && <ConflictDialog slug={challenge.slug} draft={draft} state={state} onClose={() => setConflictOpen(false)} />}
      {narrow ? (
        <div className="mobile-workspace">
          <Tabs group="mobile" label="Workspace sections" tabs={mobileTabs} active={mobileTab} onSelect={setMobileTab} />
          {([['issue', issue], ['files', explorer], ['tests', tests], ['code', code], ['results', results], ['hints', hints], ['solution', solution]] as const).map(([id, content]) => (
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
              <div className="sidebar-content" role="tabpanel" id="sidebar-tests" aria-labelledby="sidebar-tests-tab" hidden={leftTab !== 'tests'}>{tests}</div>
              <div className="sidebar-content" role="tabpanel" id="sidebar-hints" aria-labelledby="sidebar-hints-tab" hidden={leftTab !== 'hints'}>{hints}</div>
              <div className="sidebar-content" role="tabpanel" id="sidebar-solution" aria-labelledby="sidebar-solution-tab" hidden={leftTab !== 'solution'}>{solution}</div>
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
