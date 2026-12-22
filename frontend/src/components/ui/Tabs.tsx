import type { KeyboardEvent, ReactNode } from 'react'

export interface Tab<T extends string> {
  id: T
  label: ReactNode
}

export function tabKey(event: KeyboardEvent, index: number, count: number) {
  switch (event.key) {
    case 'ArrowRight': return (index + 1) % count
    case 'ArrowLeft': return (index + count - 1) % count
    case 'Home': return 0
    case 'End': return count - 1
    default: return null
  }
}

interface TabsProps<T extends string> {
  group: string
  label: string
  tabs: readonly Tab<T>[]
  active: T
  onSelect: (tab: T) => void
}

export function Tabs<T extends string>({ group, label, tabs, active, onSelect }: TabsProps<T>) {
  return (
    <div className="section-tabs" role="tablist" aria-label={label}>
      {tabs.map((tab, index) => (
        <button
          key={tab.id}
          id={`${group}-${tab.id}-tab`}
          role="tab"
          aria-selected={active === tab.id}
          aria-controls={`${group}-${tab.id}`}
          tabIndex={active === tab.id ? 0 : -1}
          onClick={() => onSelect(tab.id)}
          onKeyDown={(event) => {
            const next = tabKey(event, index, tabs.length)
            if (next === null) return
            event.preventDefault()
            const id = tabs[next].id
            onSelect(id)
            document.getElementById(`${group}-${id}-tab`)?.focus()
          }}
        >
          {tab.label}
        </button>
      ))}
    </div>
  )
}
