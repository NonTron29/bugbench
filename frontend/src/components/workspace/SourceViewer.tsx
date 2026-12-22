import { ChevronRight, FileCode2, LockKeyhole } from 'lucide-react'
import type { RepositoryFile } from '../../types/api'

// This small lexer is for presentation. The source stays plain text.
const tokens = /(#.*)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|\b(from|import|def|class|return|if|else|for|in|with|as|raise|pass|True|False|None)\b|\b(\d+(?:\.\d+)?)\b/g

function pythonLine(line: string) {
  let end = 0
  const parts = []
  for (const match of line.matchAll(tokens)) {
    const index = match.index
    const tone = match[1] ? 'comment' : match[2] ? 'string' : match[3] ? 'keyword' : 'number'
    parts.push(line.slice(end, index), <span key={index} className={`syntax-${tone}`}>{match[0]}</span>)
    end = index + match[0].length
  }
  return [...parts, line.slice(end)]
}

export function SourceViewer({ file }: { file: RepositoryFile }) {
  const lines = file.text.split(/\r?\n/)
  if (lines.length > 1 && lines.at(-1) === '') lines.pop()
  return (
    <div className="source-view">
      <div className="source-path">
        <div className="path-parts" aria-label={file.path}>
          <FileCode2 size={14} aria-hidden="true" />
          {file.path.split('/').map((part, index) => (
            <span key={index}>{index > 0 && <ChevronRight size={12} aria-hidden="true" />}{part}</span>
          ))}
        </div>
        <span className="source-mode"><LockKeyhole size={13} aria-hidden="true" />{file.editable ? 'Preview only' : 'Read-only file'}</span>
      </div>
      <div className="source-scroll" role="region" aria-label={`Source for ${file.path}`} tabIndex={0}>
        <pre><code>{lines.map((line, index) => (
          <span className="source-line" key={index}>
            <span className="line-number" aria-hidden="true">{index + 1}</span>
            <span className="line-text">{file.path.endsWith('.py') ? pythonLine(line) : line}{'\n'}</span>
          </span>
        ))}</code></pre>
      </div>
      <footer className="source-footer"><span>{file.path.endsWith('.py') ? 'Python' : 'Plain text'}</span><span>{lines.length} {lines.length === 1 ? 'line' : 'lines'}</span></footer>
    </div>
  )
}
