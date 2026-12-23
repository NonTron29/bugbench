import { FileCode2, X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { fileName } from '../../utils/repository'
import type { useFileTabs } from '../../hooks/useFileTabs'
import { Feedback } from '../ui/Feedback'
import { tabKey } from '../ui/Tabs'
import { SourceEditor } from './SourceEditor'
import type { EditorCache, Jump } from './SourceEditor'
import type { Draft, DraftSnapshot } from '../../workspace/draft'

interface CodePaneProps {
  tabs: ReturnType<typeof useFileTabs>
  draft: Draft
  state: DraftSnapshot
  cache: EditorCache
  jump: Jump | null
}

export function CodePane({ tabs, draft, state, cache, jump }: CodePaneProps) {
  const tabButtons = useRef(new Map<string, HTMLButtonElement>())
  const focusAfterClose = useRef(false)
  const area = useRef<HTMLDivElement>(null)
  const strip = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const active = tabs.active ? tabButtons.current.get(tabs.active)?.parentElement : null
    const container = strip.current
    if (!active || !container?.clientWidth) return
    const current = active.getBoundingClientRect()
    const visible = container.getBoundingClientRect()
    if (current.right > visible.right) container.scrollLeft += current.right - visible.right
    else if (current.left < visible.left) container.scrollLeft += current.left - visible.left
  }, [tabs.active])

  useEffect(() => {
    if (!focusAfterClose.current) return
    focusAfterClose.current = false
    if (tabs.active) tabButtons.current.get(tabs.active)?.focus()
    else area.current?.focus()
  }, [tabs.open.length, tabs.active])

  return (
    <div className="code-pane" ref={area} tabIndex={-1}>
      <div className="file-tabs" ref={strip} role="tablist" aria-label="Open files">
        {tabs.open.map((path, index) => (
          <div key={path} className={`file-tab ${tabs.active === path ? 'file-tab--active' : ''}`}>
            <button
              ref={(button) => { if (button) tabButtons.current.set(path, button); else tabButtons.current.delete(path) }}
              id={`source-tab-${index}`}
              role="tab"
              title={path}
              aria-label={path}
              aria-description={Object.hasOwn(state.dirty, path) ? 'Unsaved changes' : undefined}
              aria-selected={tabs.active === path}
              aria-controls={tabs.active === path ? 'source-file' : undefined}
              tabIndex={tabs.active === path ? 0 : -1}
              onClick={() => tabs.select(path)}
              onKeyDown={(event) => {
                const next = tabKey(event, index, tabs.open.length)
                if (next === null) return
                event.preventDefault()
                const target = tabs.open[next]
                tabs.select(target)
                tabButtons.current.get(target)?.focus()
              }}
            ><FileCode2 size={15} className="file-icon" />{fileName(path)}
              {Object.hasOwn(state.dirty, path) && <span className="dirty-dot" title="Unsaved changes" aria-hidden="true" />}
            </button>
            <button className="tab-close" aria-label={`Close ${path}`} onClick={() => {
              focusAfterClose.current = true
              tabs.close(path)
            }}><X size={14} /></button>
          </div>
        ))}
      </div>
      {tabs.file ? (
        <div role="tabpanel" id="source-file" aria-labelledby={`source-tab-${tabs.open.indexOf(tabs.file.path)}`} className="source-panel">
          <SourceEditor file={tabs.file} draft={draft} generation={state.generation} resetting={state.resetting} cache={cache} jump={jump} />
        </div>
      ) : <Feedback title="No file open" detail="Select a file in the explorer to view its source." />}
    </div>
  )
}
