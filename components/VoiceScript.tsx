'use client'

import { useState } from 'react'

export function VoiceScript({ labels }: { labels: { make: string; busy: string; copy: string; copied: string; error: string } }) {
  const [state, setState] = useState<'idle' | 'busy' | 'error'>('idle')
  const [text, setText] = useState('')
  const [copied, setCopied] = useState(false)
  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <button type="button" className="btn ghost" disabled={state === 'busy'} onClick={async () => {
        setState('busy')
        try {
          const response = await fetch('/api/video', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'voice' }) })
          if (!response.ok) throw new Error('request_failed')
          setText((await response.json()).text ?? ''); setState('idle')
        } catch { setState('error') }
      }}>{state === 'busy' ? labels.busy : labels.make}</button>
      {state === 'error' && <span className="note" role="alert" style={{ color: 'var(--coral)' }}>{labels.error}</span>}
      {text && <>
        <div className="promptbox" style={{ whiteSpace: 'pre-wrap', maxHeight: 320, overflow: 'auto' }}>{text}</div>
        <button type="button" className="btn primary" onClick={async () => { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1800) }}>{copied ? labels.copied : labels.copy}</button>
      </>}
    </div>
  )
}
