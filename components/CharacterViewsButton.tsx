'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

type Labels = { quote: string; quoting: string; max: string; confirm: string; cancel: string; started: string; error: string; unknown: string }
type Quote = { id: string; maximumCredits: number; priceKnown?: boolean }

// Quotes all 5 views first, shows the sum, then starts each view after the explicit confirmation.
export function CharacterViewsButton({ input, labels, locale }: { input: Record<string, unknown>; labels: Labels; locale: string }) {
  const router = useRouter()
  const [state, setState] = useState<'idle' | 'busy' | 'quoted' | 'started' | 'error'>('idle')
  const [quotes, setQuotes] = useState<Quote[]>([])
  const [total, setTotal] = useState(0)
  const post = async (body: Record<string, unknown>) => {
    const response = await fetch('/api/production', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    if (!response.ok) throw new Error('request_failed')
    return response.json()
  }
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      {state !== 'busy' && state !== 'quoted' && <button type="button" className="btn ghost" style={{ fontSize: '.85rem' }} onClick={async () => {
        setState('busy')
        try { const r = await post({ action: 'character', ...input }); setQuotes(r.quotes); setTotal(r.maximumCredits); setState('quoted') } catch { setState('error') }
      }}>{labels.quote}</button>}
      {state === 'busy' && <p className="note">{labels.quoting}</p>}
      {state === 'quoted' && (
        <div className="lock" style={{ display: 'grid', gap: 10 }}>
          <span>{quotes.some((q) => q.priceKnown === false) ? labels.unknown : labels.max.replace('{c}', new Intl.NumberFormat(locale).format(total))}</span>
          <div className="row">
            <button type="button" className="btn primary" onClick={async () => {
              setState('busy')
              try { for (const q of quotes) await post({ action: 'start', jobId: q.id, confirmedMaximumCredits: q.maximumCredits }); setState('started'); router.refresh() } catch { setState('error') }
            }}>{labels.confirm}</button>
            <button type="button" className="btn ghost" onClick={() => setState('idle')}>{labels.cancel}</button>
          </div>
        </div>
      )}
      {state === 'started' && <p className="note" role="status">{labels.started}</p>}
      {state === 'error' && <p className="note" role="alert" style={{ color: 'var(--coral)' }}>{labels.error}</p>}
    </div>
  )
}
