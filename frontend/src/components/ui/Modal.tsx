import { useLayoutEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'

export function Modal({ titleId, className = '', onClose, children }: {
  titleId: string; className?: string; onClose: () => void; children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close?.()
  }, [])
  return createPortal(
    <dialog ref={ref} className={`workspace-dialog ${className}`} aria-labelledby={titleId} onCancel={(event) => {
      event.preventDefault()
      event.currentTarget.close()
      onClose()
    }}>{children}</dialog>,
    document.body,
  )
}
