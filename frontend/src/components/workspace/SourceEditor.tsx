import { useLayoutEffect, useRef } from 'react'
import { ChevronRight, FileCode2, LockKeyhole } from 'lucide-react'
import { basicSetup } from 'codemirror'
import { completeAnyWord } from '@codemirror/autocomplete'
import { indentWithTab } from '@codemirror/commands'
import { python, pythonLanguage } from '@codemirror/lang-python'
import { indentUnit, syntaxHighlighting } from '@codemirror/language'
import { Compartment, EditorState, StateEffect, StateField } from '@codemirror/state'
import { Decoration, EditorView, keymap } from '@codemirror/view'
import { oneDarkHighlightStyle } from '@codemirror/theme-one-dark'
import type { RepositoryFile } from '../../types/api'
import type { Draft } from '../../workspace/draft'

const setTrace = StateEffect.define<number[]>()
const traceLine = StateField.define<number[]>({
  create: () => [],
  update(value, transaction) {
    if (transaction.docChanged) value = [...new Set(value.map((position) => transaction.newDoc.lineAt(transaction.changes.mapPos(position)).from))]
    for (const effect of transaction.effects) {
      if (effect.is(setTrace)) value = effect.value
    }
    return value
  },
  provide: (field) => EditorView.decorations.from(field, (value) => Decoration.set(value.map((position) => Decoration.line({ class: 'cm-trace-line' }).range(position)))),
})

const theme = EditorView.theme({
  '&': { height: '100%', backgroundColor: '#0d1117', fontSize: '14px' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { fontFamily: 'var(--font-mono)', lineHeight: '1.6', overflow: 'auto' },
  '.cm-content': { padding: '12px 0' },
  '.cm-line': { padding: '0 12px' },
  '.cm-gutters': { backgroundColor: '#11161d', borderRight: '1px solid #262e38', color: '#9ba8b8' },
  '.cm-activeLine': { backgroundColor: '#18212b' },
  '.cm-activeLineGutter': { backgroundColor: '#212b37' },
  '.cm-cursor': { borderLeftColor: '#ffb86b' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': { backgroundColor: '#32435a' },
  '.cm-line.cm-trace-line': { backgroundColor: '#463421', boxShadow: 'inset 2px 0 #ffb86b' },
  '.cm-panels': { backgroundColor: '#161b22', color: '#e6edf3' },
}, { dark: true })

export type Jump = { path: string; line: number; endLine?: number }
type FileState = { state: EditorState; scroll: StateEffect<unknown>; permission: Compartment }
export interface EditorCache {
  files: Map<string, FileState>
  generation: number
  handledJump?: Jump
}

function editPermission(readOnly: boolean) {
  return [EditorState.readOnly.of(readOnly), EditorView.editable.of(!readOnly)]
}

interface SourceEditorProps {
  file: RepositoryFile
  draft: Draft
  generation: number
  resetting: boolean
  cache: EditorCache
  jump: Jump | null
}

export function SourceEditor({ file, draft, generation, resetting, cache, jump }: SourceEditorProps) {
  const host = useRef<HTMLDivElement>(null)
  const editor = useRef<EditorView>(null)
  const active = useRef<{ path: string; permission: Compartment }>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  function remember(view: EditorView) {
    if (!active.current) return
    const state = view.state.update({ effects: setTrace.of([]) }).state
    cache.files.set(active.current.path, { state, scroll: view.scrollSnapshot(), permission: active.current.permission })
  }

  useLayoutEffect(() => {
    if (!host.current) return
    const view = new EditorView({ parent: host.current })
    editor.current = view
    return () => {
      remember(view)
      clearTimeout(timer.current)
      view.destroy()
      active.current = null
      editor.current = null
    }
    // The view stays mounted for this pane. Each file gets its own EditorState below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cache])

  useLayoutEffect(() => {
    const view = editor.current
    if (!view) return
    remember(view)
    clearTimeout(timer.current)
    if (cache.generation !== generation) {
      cache.files.clear()
      cache.generation = generation
    }
    const text = draft.snapshot().local[file.path] ?? file.text
    const saved = cache.files.get(file.path)
    const permission = saved?.permission ?? new Compartment()
    const state = saved?.state.doc.toString() === text ? saved.state : EditorState.create({
      doc: text,
      extensions: [
        basicSetup, theme, syntaxHighlighting(oneDarkHighlightStyle), traceLine,
        file.path.endsWith('.py') ? [python(), pythonLanguage.data.of({ autocomplete: completeAnyWord })] : [],
        indentUnit.of('    '), EditorState.tabSize.of(4),
        keymap.of([indentWithTab]),
        permission.of(editPermission(!file.editable)),
        EditorView.contentAttributes.of({
          'aria-label': `Editor for ${file.path}`, 'aria-readonly': String(!file.editable),
          'tabindex': '0', spellcheck: 'false',
        }),
        EditorView.updateListener.of((update) => {
          if (update.docChanged && file.editable) draft.edit(file.path, update.state.doc.toString())
        }),
      ],
    })
    view.setState(state)
    active.current = { path: file.path, permission }
    if (saved?.state === state) view.dispatch({ effects: saved.scroll })
    else view.scrollDOM.scrollTo?.(0, 0)
    // Source changes during editing belong to CodeMirror. A reset bumps generation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cache, draft, file.path, file.editable, generation])

  useLayoutEffect(() => {
    const view = editor.current
    if (view && active.current) {
      view.dispatch({ effects: active.current.permission.reconfigure(editPermission(!file.editable || resetting)) })
    }
  }, [file.path, file.editable, generation, resetting])

  useLayoutEffect(() => {
    const view = editor.current
    if (!view || !jump || jump.path !== file.path || cache.handledJump === jump) return
    cache.handledJump = jump
    const line = view.state.doc.line(Math.max(1, Math.min(jump.line, view.state.doc.lines)))
    const end = Math.max(line.number, Math.min(jump.endLine ?? line.number, view.state.doc.lines))
    const positions = Array.from({ length: end - line.number + 1 }, (_, offset) => view.state.doc.line(line.number + offset).from)
    view.dispatch({
      selection: { anchor: line.from },
      effects: [setTrace.of(positions), EditorView.scrollIntoView(line.from, { y: 'center' })],
    })
    view.focus()
    clearTimeout(timer.current)
    timer.current = setTimeout(() => view.dispatch({ effects: setTrace.of([]) }), 2000)
  }, [jump, file.path, cache])

  return (
    <div className="source-view">
      <div className="source-path">
        <div className="path-parts" aria-label={file.path}>
          <FileCode2 size={14} aria-hidden="true" />
          {file.path.split('/').map((part, index) => (
            <span key={index}>{index > 0 && <ChevronRight size={12} aria-hidden="true" />}{part}</span>
          ))}
        </div>
        <span className="source-mode">{!file.editable && <LockKeyhole size={13} aria-hidden="true" />}{file.editable ? 'Editable file' : 'Read-only file'}</span>
      </div>
      <div className="editor-host" role="region" aria-label={`Source for ${file.path}`} ref={host} />
      <footer className="source-footer"><span>{file.path.endsWith('.py') ? 'Python' : 'Plain text'}</span>{file.path.endsWith('.py') && <span>Spaces: 4</span>}</footer>
    </div>
  )
}
