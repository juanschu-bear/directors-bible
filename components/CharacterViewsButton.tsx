'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

type Labels = { quote: string; quoting: string; max: string; confirm: string; cancel: string; started: string; error: string; unknown: string; skipped?: string; none?: string; chars?: string }
type Quote = { id: string; maximumCredits: number; priceKnown?: boolean }

// Quotes all 5 views first, shows the sum, then starts each view after the explicit confirmation.
export function CharacterViewsButton({ input, labels, locale, action = 'character', primary = false }: { input: Record<string, unknown>; labels: Labels; locale: string; action?: string; primary?: boolean }) {
  const router = useRouter()
  const [state, setState] = useState<'idle' | 'busy' | 'quoted' | 'started' | 'error'>('idle')
  const [quotes, setQuotes] = useState<Quote[]>([])
  const [total, setTotal] = useState(0)
  const [skipped, setSkipped] = useState<number[]>([])
  const post = async (body: Record<string, unknown>) => {
    const response = await fetch('/api/production', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    if (!response.ok) throw new Error('request_failed')
    return response.json()
  }
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      {state !== 'busy' && state !== 'quoted' && <button type="button" className={primary ? 'btn primary' : 'btn ghost'} style={primary ? { justifySelf: 'start' } : { fontSize: '.85rem' }} onClick={async () => {
        setState('busy')
        try { const r = await post({ action, ...input }); setQuotes(r.quotes); setTotal(r.maximumCredits); setSkipped((r.skipped ?? []).map((x: { no: number }) => x.no)); setState('quoted'); if ((r.bound ?? 0) > 0) router.refresh() } catch { setState('error') }
      }}>{labels.quote}</button>}
      {state === 'busy' && <p className="note">{labels.quoting}</p>}
      {state === 'quoted' && (
        <div className="lock" style={{ display: 'grid', gap: 10 }}>
          {skipped.length > 0 && labels.skipped && <span style={{ color: 'var(--coral)' }}>{labels.skipped.replace('{x}', skipped.join(', '))}</span>}
          {quotes.length === 0 && labels.none ? <span>{labels.none}</span> : null}
          <span style={quotes.length === 0 && labels.none ? { display: 'none' } : undefined}>{labels.chars && quotes.length > 0 && quotes.every((q) => (q as { voice_source?: string }).voice_source === 'account') ? labels.chars.replace('{n}', String(quotes.length)).replace('{z}', new Intl.NumberFormat(locale).format(quotes.reduce((n, q) => n + ((q as { character_count?: number }).character_count ?? 0), 0))) : quotes.some((q) => q.priceKnown === false) ? labels.unknown : labels.max.replace('{c}', new Intl.NumberFormat(locale).format(total)).replace('{n}', String(quotes.length))}</span>
          <div className="row">
            <button type="button" className="btn primary" disabled={quotes.length === 0} onClick={async () => {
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
