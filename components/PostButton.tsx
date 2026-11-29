'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

// Sends one JSON POST to an API route of the platform and re-reads the page.
export function PostButton({ url, body, label, busyLabel, errorLabel, className = 'btn ghost' }: { url: string; body?: Record<string, unknown>; label: string; busyLabel: string; errorLabel: string; className?: string }) {
  const router = useRouter()
  const [state, setState] = useState<'idle' | 'busy' | 'error'>('idle')
  return (
    <span style={{ display: 'inline-grid', gap: 6 }}>
      <button type="button" className={className} disabled={state === 'busy'} onClick={async () => {
        setState('busy')
        try {
          const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) })
          if (!response.ok) throw new Error('request_failed')
          setState('idle'); router.refresh()
        } catch { setState('error') }
      }}>{state === 'busy' ? busyLabel : label}</button>
      {state === 'error' && <span className="note" role="alert" style={{ color: 'var(--coral)' }}>{errorLabel}</span>}
    </span>
  )
}
