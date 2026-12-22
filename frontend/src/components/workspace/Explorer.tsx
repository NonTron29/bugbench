import { useMemo, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { ChevronDown, ChevronRight, FileCode2, FileText, Folder, FolderOpen, LockKeyhole, PencilLine } from 'lucide-react'
import type { RepositoryFile } from '../../types/api'
import { repositoryTree } from '../../utils/repository'
import type { RepoNode } from '../../utils/repository'
import { Feedback } from '../ui/Feedback'

interface ExplorerRow {
  node: RepoNode
  depth: number
  parent?: string
}

function visibleRows(nodes: RepoNode[], open: Set<string>, depth = 1, parent?: string): ExplorerRow[] {
  return nodes.flatMap((node) => [
    { node, depth, parent },
    ...(node.kind === 'directory' && open.has(node.path) ? visibleRows(node.children, open, depth + 1, node.path) : []),
  ])
}

interface ExplorerProps {
  slug: string
  files: RepositoryFile[]
  active: string | null
  onOpen: (path: string) => void
}

export function Explorer({ slug, files, active, onOpen }: ExplorerProps) {
  const tree = useMemo(() => repositoryTree(files), [files])
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set())
  const [focused, setFocused] = useState<string>()
  const buttons = useRef(new Map<string, HTMLButtonElement>())
  const rows = visibleRows(tree, expanded)
  const tabStop = rows.some(({ node }) => node.path === focused) ? focused : rows[0]?.node.path

  function toggle(path: string) {
    setExpanded((current) => {
      const next = new Set(current)
      if (next.has(path)) next.delete(path)
      else next.add(path)
      return next
    })
  }

  function move(event: KeyboardEvent, index: number, row: ExplorerRow) {
    const { node, parent } = row
    let next: string | undefined
    switch (event.key) {
      case 'ArrowDown': next = rows[index + 1]?.node.path; break
      case 'ArrowUp': next = rows[index - 1]?.node.path; break
      case 'Home': next = rows[0]?.node.path; break
      case 'End': next = rows.at(-1)?.node.path; break
      case 'ArrowRight':
        if (node.kind === 'directory') {
          if (expanded.has(node.path)) next = node.children[0]?.path
          else toggle(node.path)
        }
        break
      case 'ArrowLeft':
        if (node.kind === 'directory' && expanded.has(node.path)) toggle(node.path)
        else next = parent
        break
      default: return
    }
    event.preventDefault()
    if (next) buttons.current.get(next)?.focus()
  }

  return (
    <div className="explorer">
      <div className="repository-heading"><Folder size={14} aria-hidden="true" /><span>{slug}</span><span className="file-count">{files.length} files</span></div>
      {rows.length === 0 && <Feedback title="No files available" />}
      <div role="tree" aria-label="Repository files">
        {rows.map((row, index) => {
          const { node, depth } = row
          const directory = node.kind === 'directory'
          const open = directory && expanded.has(node.path)
          const FileIcon = node.name.endsWith('.py') ? FileCode2 : FileText
          return (
            <button
              key={node.path}
              ref={(button) => { if (button) buttons.current.set(node.path, button); else buttons.current.delete(node.path) }}
              role="treeitem"
              type="button"
              title={node.path}
              aria-label={node.path}
              aria-level={depth}
              aria-expanded={directory ? open : undefined}
              aria-selected={directory ? undefined : active === node.path}
              tabIndex={tabStop === node.path ? 0 : -1}
              className={`tree-row ${active === node.path ? 'tree-row--active' : ''}`}
              style={{ paddingInlineStart: 12 + (depth - 1) * 16 }}
              onFocus={() => setFocused(node.path)}
              onKeyDown={(event) => move(event, index, row)}
              onClick={() => directory ? toggle(node.path) : onOpen(node.path)}
            >
              {directory ? open ? <ChevronDown size={14} /> : <ChevronRight size={14} /> : <span className="tree-spacer" />}
              {directory ? open ? <FolderOpen size={16} className="folder-icon" /> : <Folder size={16} className="folder-icon" /> : <FileIcon size={16} className="file-icon" />}
              <span className="tree-name">{node.name}</span>
              {!directory && (node.file.editable ?
                <PencilLine size={13} className="tree-editable" aria-label="Editable file" /> :
                <LockKeyhole size={13} className="tree-lock" aria-label="Read-only file" />)}
            </button>
          )
        })}
      </div>
    </div>
  )
}
