import { useState } from 'react'
import { Copy } from 'lucide-react'

export function CopyText({ text, label }: { text: string; label: string }) {
  const [feedback, setFeedback] = useState('')
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setFeedback('Copied')
    } catch {
      setFeedback('Copy unavailable. Select and copy the text.')
    }
  }
  return <div className="copy-text"><button className="button button--quiet" onClick={() => void copy()}><Copy size={13} />{label}</button>
    <span role="status">{feedback}</span></div>
}
