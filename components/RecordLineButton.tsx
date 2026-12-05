'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

type Labels = { record: string; again: string; quoting: string; cost: string; costBuzzy: string; confirm: string; cancel: string; started: string; error: string }
const post = async (body: Record<string, unknown>) => {
  const r = await fetch('/api/production', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  if (!r.ok) throw new Error('failed')
  return r.json()
}

// Records exactly 1 line. The cost is shown first, the recording starts only after the confirmation.
export function RecordLineButton({ projectId, shotId, again, labels, locale }: { projectId: string; shotId: string; again: boolean; labels: Labels; locale: string }) {
  const router = useRouter()
  const [state, setState] = useState<'idle' | 'busy' | 'quoted' | 'started' | 'error'>('idle')
  const [job, setJob] = useState<{ id: string; maximumCredits: number; character_count?: number | null; voice_source?: string | null } | null>(null)
  const n = (x: number) => new Intl.NumberFormat(locale).format(x)
  if (state === 'started') return <span className="note" role="status" style={{ color: 'var(--teal)' }}>✓ {labels.started}</span>
  if (state === 'quoted' && job) return (
    <span style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
      <span className="note">{job.voice_source === 'account' ? labels.cost.replace('{z}', n(job.character_count ?? 0)) : labels.costBuzzy.replace('{c}', n(job.maximumCredits))}</span>
      <button type="button" className="btn primary" onClick={async () => { setState('busy'); try { await post({ action: 'start', jobId: job.id, confirmedMaximumCredits: job.maximumCredits }); setState('started'); router.refresh() } catch { setState('error') } }}>{labels.confirm}</button>
      <button type="button" className="btn ghost" onClick={() => setState('idle')}>{labels.cancel}</button>
    </span>
  )
  return (
    <span style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
      <button type="button" className={again ? 'btn ghost' : 'btn primary'} disabled={state === 'busy'} onClick={async () => { setState('busy'); try { setJob(await post({ action: 'quoteVoiceLine', projectId, shotId, model: 'eleven_v4' })); setState('quoted') } catch { setState('error') } }}>{state === 'busy' ? labels.quoting : again ? labels.again : labels.record}</button>
      {state === 'error' && <span className="note" role="alert" style={{ color: 'var(--coral)' }}>{labels.error}</span>}
    </span>
  )
}
