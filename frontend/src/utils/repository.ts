import type { RepositoryFile } from '../types/api'

export type RepoNode =
  | { kind: 'directory'; name: string; path: string; children: RepoNode[] }
  | { kind: 'file'; name: string; path: string; file: RepositoryFile }

export function fileName(path: string) {
  return path.split('/').at(-1) ?? path
}

export function repositoryTree(files: readonly RepositoryFile[]): RepoNode[] {
  const roots: RepoNode[] = []
  for (const file of files) {
    const parts = file.path.split('/')
    let children = roots
    for (const [index, name] of parts.entries()) {
      if (index === parts.length - 1) {
        children.push({ kind: 'file', name, path: file.path, file })
        continue
      }
      const path = parts.slice(0, index + 1).join('/')
      let directory = children.find((node) => node.kind === 'directory' && node.path === path)
      if (!directory) {
        directory = { kind: 'directory', name, path, children: [] }
        children.push(directory)
      }
      if (directory.kind === 'directory') children = directory.children
    }
  }
  function sort(nodes: RepoNode[]) {
    nodes.sort((first, second) => first.kind === second.kind ?
      first.name.localeCompare(second.name) : first.kind === 'directory' ? -1 : 1)
    nodes.forEach((node) => { if (node.kind === 'directory') sort(node.children) })
  }
  sort(roots)
  return roots
}
