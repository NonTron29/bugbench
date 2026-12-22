import { useState } from 'react'
import type { RepositoryFile } from '../types/api'

interface FileTabs {
  open: string[]
  active: string | null
}

export function useFileTabs(files: RepositoryFile[]) {
  const [tabs, setTabs] = useState<FileTabs>(() => {
    const initial = (files.find((file) => file.editable) ?? files[0])?.path
    return { open: initial ? [initial] : [], active: initial ?? null }
  })
  const authorized = new Map(files.map((file) => [file.path, file]))
  const open = tabs.open.filter((path) => authorized.has(path))
  const active = tabs.active && open.includes(tabs.active) ? tabs.active : open.at(-1) ?? null
  return {
    open,
    active,
    file: active ? authorized.get(active) : undefined,
    select(path: string) {
      if (!authorized.has(path)) return
      setTabs((current) => ({
        open: current.open.includes(path) ? current.open : [...current.open, path],
        active: path,
      }))
    },
    close(path: string) {
      setTabs((current) => {
        const remaining = current.open.filter((other) => path !== other && authorized.has(other))
        const neighbor = remaining[Math.min(current.open.indexOf(path), remaining.length - 1)] ?? null
        return { open: remaining, active: current.active === path ? neighbor : current.active }
      })
    },
  }
}
