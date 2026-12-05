'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Progress } from './Progress'

type Labels = { fix?: string; fixHint?: string; quote: string; quoting: string; max: string; confirm: string; cancel: string; started: string; error: string; unknown: string; runTitle?: string; runText?: string }

// Two steps on purpose: first the cost, then the explicit start (spec: nothing paid starts without a click).
export function GenerateButton({ input, attempts, labels, locale, quiet = false }: { input: Record<string, unknown>; attempts: number; labels: Labels; locale: string; quiet?: boolean }) {
  const router = useRouter()
  const [state, setState] = useState<'idle' | 'busy' | 'quoted' | 'started' | 'error'>('idle')
  const [quote, setQuote] = useState<{ id: string; maximumCredits: number; priceKnown: boolean } | null>(null)
  // What Juan wants different in the next attempt. It goes to the model as the last and strongest line.
  const [fix, setFix] = useState('')

  async function post(body: Record<string, unknown>) {
    const response = await fetch('/api/production', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    if (!response.ok) throw new Error('request_failed')
    return response.json()
  }
  async function getQuote() {
    setState('busy')
    try {
      const extra = fix.trim()
      const job = await post({ action: 'quote', ...input, ...(extra && typeof input.prompt === 'string' ? { prompt: `${input.prompt}\nMost important correction for this attempt: ${extra}` } : {}), maxAttempts: attempts })
      setQuote({ id: job.id, maximumCredits: job.maximumCredits, priceKnown: job.priceKnown !== false })
      setState('quoted')
    } catch { setState('error') }
  }
  async function start() {
    if (!quote) return
    setState('busy')
    try {
      await post({ action: 'start', jobId: quote.id, confirmedMaximumCredits: quote.maximumCredits })
      setState('started')
      router.refresh()
      // Keep reading the page until the server shows the running job itself.
      const id = setInterval(() => router.refresh(), 6000)
      setTimeout(() => clearInterval(id), 180000)
    } catch { setState('error') }
  }

  return (
    <div style={{ display: 'grid', gap: 8 }}>
      {labels.fix && (state === 'idle' || state === 'error') && (
        <label style={{ display: 'grid', gap: 4 }}><span className="note">{labels.fix}</span><textarea className="input" rows={2} value={fix} onChange={(e) => setFix(e.target.value)} placeholder={labels.fixHint} style={{ minWidth: 'min(100%, 22rem)', resize: 'vertical' }}></textarea></label>
      )}
      {(state === 'idle' || state === 'error') && <button type="button" className={quiet ? 'btn ghost' : 'btn primary'} style={{ justifySelf: 'start' }} onClick={getQuote}>{labels.quote}</button>}
      {state === 'busy' && <p className="note">{labels.quoting}</p>}
      {state === 'quoted' && quote && (
        <div className="lock" style={{ display: 'grid', gap: 10 }}>
          <span>{!quote.priceKnown ? labels.unknown : labels.max.replace('{c}', new Intl.NumberFormat(locale).format(quote.maximumCredits)).replace('{n}', String(attempts))}</span>
          <div className="row"><button type="button" className="btn primary" onClick={start}>{labels.confirm}</button><button type="button" className="btn ghost" onClick={() => setState('idle')}>{labels.cancel}</button></div>
        </div>
      )}
      {state === 'started' && (labels.runTitle ? <Progress title={labels.runTitle} text={labels.runText ?? labels.started} /> : <p className="note" role="status">{labels.started}</p>)}
      {state === 'error' && <p className="note" role="alert" style={{ color: 'var(--coral)' }}>{labels.error}</p>}
    </div>
  )
}
